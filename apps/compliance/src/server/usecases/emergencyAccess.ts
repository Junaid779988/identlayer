/**
 * Emergency access for platform staff (brief, section 5): "Platform admins
 * cannot read officer-only content except through a time-limited emergency
 * access flow. The flow requires a written reason and writes to the audit
 * log."
 *
 *  - requestEmergencyAccess: a platform owner or admin takes a grant for one
 *    organisation, with a written reason and a number of hours (at most 24,
 *    our own ceiling, open question 106). Nobody else approves it: the brief
 *    asks for none (open question 107). The grant is written by the system
 *    port on the bare store, which checks the person, the reason and the
 *    limit, stamps the start and writes the officer-only
 *    `emergency_access.granted` event to the organisation's own chain.
 *  - emergencyRecordForPlatform: the holder reads that organisation's record
 *    through ctx.emergencyReader, read only, every read logged. When the grant
 *    has ended, or is someone else's, the answer is not_found.
 *  - emergencyAccessForPlatform: the platform team's own list of grants.
 *  - emergencyAccessForOfficer: the organisation's officers and owner see
 *    every grant on their record, its reason, and each read under it (open
 *    question 108: whether they should also be told at the time).
 *
 * No tipping off: a grant and the reads under it are officer-only. Nothing
 * here returns anything to an agent, viewer, admin, developer or link holder.
 */
import {
  EMERGENCY_ACCESS_MAX_HOURS,
  EMERGENCY_REASON_MAX_LENGTH,
  EMERGENCY_REASON_MIN_LENGTH,
  emergencyGrantEnd,
  emergencyGrantStatus,
  emergencyRequestProblems,
  isEmergencyRead,
  liveEmergencyGrant,
  type EmergencyGrantStatus,
} from '@identlayer/core'
import { z } from 'zod'
import { demoDisplayName } from '../personas'
import { emit, notFound, parse, seesOfficerOnly, storeCaller, UseCaseError, type Ctx } from './_ctx'
import { requirePlatformStaff } from './platformAdmin'

export const requestEmergencyAccessInput = z.object({
  orgId: z.string().min(1).max(120),
  /** Why, in writing. Kept with the grant, where the organisation's officers and owner read it. */
  reason: z.string().trim().min(EMERGENCY_REASON_MIN_LENGTH).max(EMERGENCY_REASON_MAX_LENGTH),
  hours: z.coerce.number().int().min(1).max(EMERGENCY_ACCESS_MAX_HOURS),
})
export type RequestEmergencyAccessInput = z.input<typeof requestEmergencyAccessInput>

/** The hours a person may choose. Our own steps under the ceiling. */
export const EMERGENCY_HOUR_CHOICES = [1, 4, 8, EMERGENCY_ACCESS_MAX_HOURS] as const

/**
 * Take emergency access to one organisation. Refused (`conflict`) while the
 * same person already holds a live grant for it: a grant is never extended,
 * and a second one would only blur the record. The check here answers early;
 * the store enforces it (one live grant per person per organisation, an
 * exclusion constraint in supabase mode), so two requests at the same moment
 * give one grant and one `conflict`. Written to the organisation's
 * chain (officer-only) and to the platform's own record.
 */
export async function requestEmergencyAccess(ctx: Ctx, input: RequestEmergencyAccessInput) {
  const user = requirePlatformStaff(ctx)
  const data = parse(requestEmergencyAccessInput, input)
  const problems = emergencyRequestProblems({ reason: data.reason, hours: data.hours })
  if (problems.length > 0) throw new UseCaseError('invalid_input', 'The reason or the time is not accepted', problems.map((problem) => (problem === 'hours' ? 'hours' : 'reason')))
  if (data.orgId === ctx.orgId) throw notFound()
  const live = liveEmergencyGrant(
    (await ctx.system.emergencyGrants()).filter((grant) => grant.orgId === data.orgId),
    user.userId,
    data.orgId,
    ctx.now,
  )
  if (live !== null) throw new UseCaseError('conflict', 'You already hold emergency access to this organisation')
  /*
   * The grant (with the organisation's own officer-only event) and the
   * platform's record of it are one write: in supabase mode one transaction,
   * so a grant the platform's chain does not show is never left open. In
   * local mode a grant cannot be taken back (append-only).
   */
  const outcome = await ctx.system.atomically(async () => {
    const granted = await ctx.system.grantEmergencyAccess({ orgId: data.orgId, platformUserId: user.userId, reason: data.reason, expiresAt: emergencyGrantEnd(ctx.now, data.hours) })
    if (granted.result === 'not_found') throw notFound()
    if (granted.result === 'refused') throw new UseCaseError('not_permitted', 'Not permitted')
    /* Another request of the same person won the race: the store keeps one live grant per person per organisation. */
    if (granted.result === 'held') throw new UseCaseError('conflict', 'You already hold emergency access to this organisation')
    await emit(ctx, {
      subjectType: 'organisation',
      subjectId: data.orgId,
      kind: 'platform.emergency_access.granted',
      summary: 'Emergency access taken by the platform team',
      payload: { orgId: data.orgId, emergencyAccessId: granted.grant.id, expiresAt: granted.grant.expiresAt },
    })
    return granted
  })
  return { grantId: outcome.grant.id, expiresAt: outcome.grant.expiresAt, next: `/admin/emergency/${encodeURIComponent(outcome.grant.id)}` }
}

/** The platform team's grants, newest first, with the organisations a grant can be taken for. */
export async function emergencyAccessForPlatform(ctx: Ctx) {
  const user = requirePlatformStaff(ctx)
  const orgs = (await ctx.system.platformOrganisations()).filter((org) => org.type !== 'platform')
  const grants = (await ctx.system.emergencyGrants()).map((grant) => ({
    id: grant.id,
    orgId: grant.orgId,
    orgName: grant.orgName,
    holderName: demoDisplayName(grant.platformUserId),
    mine: grant.platformUserId === user.userId,
    reason: grant.reason,
    grantedAt: grant.grantedAt,
    expiresAt: grant.expiresAt,
    status: emergencyGrantStatus(grant, ctx.now),
  }))
  return {
    maxHours: EMERGENCY_ACCESS_MAX_HOURS,
    hourChoices: [...EMERGENCY_HOUR_CHOICES],
    organisations: orgs.map((org) => ({ id: org.id, name: org.name })),
    grants,
  }
}

/** How many of the newest events the record page shows. Our own setting, to keep the page readable; the total is shown beside them. */
export const EMERGENCY_RECORD_EVENTS = 50

export const emergencyRecordInput = z.object({ grantId: z.string().min(1).max(200) })

/**
 * One organisation's record, read under the person's own live grant: its
 * reports (type, state, dates), its filings and its whole event chain,
 * officer-only events included, with counts of parties and deals. Read only:
 * the reader refuses every write. Every read is written to the organisation's
 * access log. A grant that has ended, has not started, or is someone else's
 * answers not_found, the same as one that does not exist.
 */
export async function emergencyRecordForPlatform(ctx: Ctx, input: z.input<typeof emergencyRecordInput>) {
  const user = requirePlatformStaff(ctx)
  const data = parse(emergencyRecordInput, input)
  const grant = (await ctx.system.emergencyGrants()).find((row) => row.id === data.grantId)
  if (grant === undefined || grant.platformUserId !== user.userId || emergencyGrantStatus(grant, ctx.now) !== 'live') throw notFound()
  if (ctx.emergencyReader === undefined) throw notFound()
  const reader = ctx.emergencyReader(grant.orgId)
  const caller = storeCaller(ctx)
  const organisation = await reader.organisations.get(grant.orgId)
  /* The reader answers nothing once the grant has ended, even within this request. */
  if (organisation === null) throw notFound()
  const reports = await reader.reports.list(caller, grant.orgId)
  const filings = await reader.reportFilings.list(caller, grant.orgId)
  const events = await reader.events.list(caller, grant.orgId)
  const parties = await reader.parties.list(grant.orgId)
  const deals = await reader.deals.list(grant.orgId)
  return {
    grant: { id: grant.id, reason: grant.reason, grantedAt: grant.grantedAt, expiresAt: grant.expiresAt },
    organisation: { id: organisation.id, name: organisation.name, type: organisation.type },
    counts: { parties: parties.length, deals: deals.length },
    reports: [...reports]
      .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
      .map((report) => ({ id: report.id, type: report.type, status: report.status, dueAt: report.dueAt, createdAt: report.createdAt, filedAt: report.filedAt })),
    filings: filings.length,
    eventsTotal: events.length,
    events: [...events]
      .sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0))
      .slice(0, EMERGENCY_RECORD_EVENTS)
      .map((event) => ({ at: event.at, kind: event.kind, summary: event.summary, subjectType: event.subjectType, officerOnly: event.officerOnly })),
  }
}

export interface EmergencyAccessLine {
  id: string
  holderName: string | null
  reason: string
  grantedAt: string
  expiresAt: string
  status: EmergencyGrantStatus
  reads: Array<{ at: string; subjectType: string; subjectId: string | null }>
}

/**
 * For the organisation's officers, deputy officers and owner (and a managed
 * officer working for it): every emergency access grant on its record, newest
 * first, with its reason, its time limit and each read under it. Anyone else
 * gets not_permitted, and their store hides grants and those reads anyway.
 */
export async function emergencyAccessForOfficer(ctx: Ctx): Promise<EmergencyAccessLine[]> {
  if (!seesOfficerOnly(ctx)) throw new UseCaseError('not_permitted', 'Not permitted')
  const grants = await ctx.store.emergencyAccess.list(ctx.orgId)
  const reads = (await ctx.store.accessLog.list(ctx.orgId)).filter(isEmergencyRead)
  return grants
    .map((grant) => ({
      id: grant.id,
      holderName: demoDisplayName(grant.platformUserId),
      reason: grant.reason,
      grantedAt: grant.grantedAt,
      expiresAt: grant.expiresAt,
      status: emergencyGrantStatus(grant, ctx.now),
      reads: reads
        .filter((read) => read.emergencyAccessId === grant.id)
        .map((read) => ({ at: read.at, subjectType: read.subjectType ?? 'record', subjectId: read.subjectId ?? null }))
        .sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0)),
    }))
    .sort((a, b) => (a.grantedAt < b.grantedAt ? 1 : -1))
}
