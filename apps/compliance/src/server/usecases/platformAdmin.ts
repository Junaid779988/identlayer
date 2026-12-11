/**
 * The platform team's views (/admin). Platform staff are not members of the
 * organisations they look after, so every read goes through a narrow system
 * port operation that returns names, states and counts only: never a party,
 * a deal, a decision, a match, a risk rating, a report or an officer-only
 * event (brief, section 5).
 *
 * The one document the platform reads is the supervisor's approval of a
 * brokerage's compliance officer, to check that the upload is what it says.
 * That check is about the document. It is never a compliance decision on a
 * party.
 */
import {
  awaitingPlatformCheck,
  builtSectorPacks,
  costFor,
  demoListSnapshot,
  getSectorPack,
  isBelowMinEntryRatio,
  listSourcedRules,
  MIN_ENTRY_RATIO,
  monthPeriod,
  OFFICER_APPROVAL_RETURN_REASONS,
  SECTOR_PACK_IDS,
  sha256Hex,
  type OrganisationEmergencyState,
} from '@identlayer/core'
import { z } from 'zod'
import { PROVIDER_COSTS } from '../../config/costs'
import { demoDisplayName } from '../personas'
import type { PlatformOrganisation } from '../system-account'
import { emit, notFound, notPermitted, organisationHasOfficer, parse, reconcileOwnerLinksIfFirstOfficer, requireUser, storeCaller, UseCaseError, type Ctx, type UserActor } from './_ctx'
import { plansWithAmounts } from './billingAccount'
import { officerDocumentPrefix } from './onboarding'

export function requirePlatformStaff(ctx: Ctx): UserActor {
  const user = requireUser(ctx)
  if (user.orgType !== 'platform' || (user.role !== 'owner' && user.role !== 'admin')) throw notPermitted()
  return user
}

/* Organisations ----------------------------------------------------------- */

export async function platformOrganisations(ctx: Ctx): Promise<PlatformOrganisation[]> {
  requirePlatformStaff(ctx)
  return ctx.system.platformOrganisations()
}

export const platformOrganisationInput = z.object({ orgId: z.string().min(1).max(120) })

/** One organisation: setup, plan, approval and emergency state, member counts by role, and its platform history. */
export async function platformOrganisation(ctx: Ctx, input: z.input<typeof platformOrganisationInput>) {
  requirePlatformStaff(ctx)
  const data = parse(platformOrganisationInput, input)
  const found = await ctx.system.platformOrganisation(data.orgId)
  if (found === null) throw notFound()
  const period = monthPeriod(ctx.now)
  const usage = (await ctx.system.usageByOrganisation(period)).find((row) => row.orgId === data.orgId) ?? null
  return { ...found, usage: usage === null ? null : { period, verifications: usage.verifications, screenings: usage.screenings } }
}

/* Officer approvals --------------------------------------------------------- */

/** The officer's name: from the accounts gateway (a local account, or Supabase Auth in supabase mode), else a demo persona's. */
async function officerDisplayName(ctx: Ctx, userId: string): Promise<string | null> {
  let name = ''
  if (ctx.gateways.accounts.mode !== 'not_configured') {
    try {
      name = (await ctx.gateways.accounts.get(userId))?.displayName ?? ''
    } catch {
      /* A name is only shown; the check reads the same without it. */
      name = ''
    }
  }
  return name.length > 0 ? name : demoDisplayName(userId)
}

/** Uploads waiting for the platform's check first, then those returned, then the approved ones. */
export async function approvalsForPlatform(ctx: Ctx) {
  requirePlatformStaff(ctx)
  const orgs = await ctx.system.platformOrganisations()
  const rank = { submitted: 0, returned: 1, approved: 2, none: 3 } as const
  const items = []
  for (const org of orgs) {
    if (org.type !== 'brokerage' || org.approval.status === 'none') continue
    /* The check is "is this the supervisor's approval of the person named", so the name is part of it. A member of the brokerage, never a party. */
    const officerName = org.approval.officerUserId === null ? null : await officerDisplayName(ctx, org.approval.officerUserId)
    /*
     * Leftovers pass: what accepting the upload changes. It may name an
     * outsourced officer (a managed desk's, `outsourced`), and it may replace
     * an officer already approved; while it waits nobody decides (question 283).
     */
    /* Review of the leftovers pass: only while the upload waits. A returned upload has been checked, so "until this upload is checked" no longer holds. */
    const replaces = org.approvalReplaces === null || !awaitingPlatformCheck(org.approval) ? null : { officerName: await officerDisplayName(ctx, org.approvalReplaces.officerUserId), approvedAt: org.approvalReplaces.approvedAt }
    items.push({ orgId: org.id, orgName: org.name, approval: org.approval, officerName, outsourced: org.approval.outsourced, replaces, waiting: awaitingPlatformCheck(org.approval) })
  }
  return items
    .sort((a, b) => rank[a.approval.status] - rank[b.approval.status] || ((a.approval.submittedAt ?? '') < (b.approval.submittedAt ?? '') ? -1 : 1))
}

export const reviewOfficerApprovalInput = z.discriminatedUnion('outcome', [
  z.object({ orgId: z.string().min(1).max(120), submissionId: z.string().min(1).max(200), outcome: z.literal('approved') }),
  z.object({ orgId: z.string().min(1).max(120), submissionId: z.string().min(1).max(200), outcome: z.literal('returned'), reason: z.enum(OFFICER_APPROVAL_RETURN_REASONS) }),
])
export type ReviewOfficerApprovalInput = z.input<typeof reviewOfficerApprovalInput>

/**
 * Accept the uploaded approval, or return it with a reason. Only the latest
 * upload, and only while it waits, can be checked. The organisation's record
 * gets the outcome, and the platform's own record gets who checked it.
 */
export async function reviewOfficerApproval(ctx: Ctx, input: ReviewOfficerApprovalInput) {
  const user = requirePlatformStaff(ctx)
  const data = parse(reviewOfficerApprovalInput, input)
  /*
   * Since the officers pass (11 December 2026) nobody counts as the
   * organisation's officer until an approval is accepted (core decidersOf),
   * so the acceptance, not the naming, is what gives a brokerage its first
   * officer: the deferred owner link reconcile runs once it commits.
   */
  const hadOfficer = data.outcome !== 'approved' || (await organisationHasOfficer(ctx, data.orgId))
  /* The organisation's record of the check and the platform's own are one write. */
  await ctx.system.atomically(async () => {
    const result = await ctx.system.recordOfficerApprovalCheck({
      orgId: data.orgId,
      submissionId: data.submissionId,
      outcome: data.outcome,
      reason: data.outcome === 'returned' ? data.reason : null,
      actorUserId: user.userId,
      at: ctx.now,
    })
    if (result === 'not_found') throw notFound()
    if (result === 'conflict') throw new UseCaseError('conflict', 'This upload has already been checked, or a newer one replaced it')
    await emit(ctx, {
      subjectType: 'organisation',
      subjectId: data.orgId,
      kind: data.outcome === 'approved' ? 'platform.officer_approval_accepted' : 'platform.officer_approval_returned',
      summary: data.outcome === 'approved' ? 'Officer approval document accepted' : 'Officer approval document returned',
      payload: data,
    })
  })
  if (data.outcome === 'approved') await reconcileOwnerLinksIfFirstOfficer(ctx, data.orgId, hadOfficer)
  return { outcome: data.outcome }
}

export const officerApprovalDocumentInput = z.object({ orgId: z.string().min(1).max(120), submissionId: z.string().min(1).max(200) })

const DOCUMENT_TYPES = { pdf: 'application/pdf', jpg: 'image/jpeg', png: 'image/png' } as const

/**
 * The uploaded approval, for the platform's check. The path must be one
 * onboarding wrote for this organisation, and the bytes must still hash to
 * the name they were stored under, or nothing is returned. Each read is on
 * the platform's record.
 */
export async function officerApprovalDocumentForPlatform(ctx: Ctx, input: z.input<typeof officerApprovalDocumentInput>) {
  requirePlatformStaff(ctx)
  const data = parse(officerApprovalDocumentInput, input)
  const state = await ctx.system.officerApproval(data.orgId)
  if (state === null || state.submissionId !== data.submissionId || state.documentPath === null) throw notFound()
  const prefix = officerDocumentPrefix(data.orgId)
  const match = /^([0-9a-f]{64})\.(pdf|jpg|png)$/.exec(state.documentPath.startsWith(prefix) ? state.documentPath.slice(prefix.length) : '')
  if (match === null) throw notFound()
  const bytes = await ctx.gateways.storage.get(state.documentPath)
  if (bytes === null) throw notFound()
  if (sha256Hex(bytes) !== match[1]) throw new UseCaseError('conflict', 'The stored document no longer matches its hash')
  await emit(ctx, { subjectType: 'organisation', subjectId: data.orgId, kind: 'platform.officer_approval_viewed', summary: 'Officer approval document opened for the platform check', payload: data })
  return { bytes, contentType: DOCUMENT_TYPES[match[2] as keyof typeof DOCUMENT_TYPES] }
}

/* Plans and usage --------------------------------------------------------- */

/**
 * The plans, with the amounts Stripe holds for their prices when billing is
 * connected (config only where Stripe gives none), and how many organisations
 * are on each. Null means not set.
 */
export async function plansForPlatform(ctx: Ctx) {
  requirePlatformStaff(ctx)
  const orgs = await ctx.system.platformOrganisations()
  return (await plansWithAmounts(ctx.gateways.billing)).map((plan) => ({ plan, organisations: orgs.filter((org) => org.plan === plan.id).length, fromStripe: ctx.gateways.billing.mode === 'stripe' }))
}

/**
 * This month's verifications and screenings per brokerage, with what they
 * cost us at the Sumsub unit costs in src/config/costs.ts. A cost is null
 * while its unit cost is not set: no figure is made up.
 */
export async function usageForPlatform(ctx: Ctx) {
  requirePlatformStaff(ctx)
  const period = monthPeriod(ctx.now)
  const rows = (await ctx.system.usageByOrganisation(period)).map((row) => {
    const verificationCost = costFor(row.verifications, PROVIDER_COSTS.sumsubVerificationAed)
    const screeningCost = costFor(row.screenings, PROVIDER_COSTS.sumsubScreeningAed)
    return { ...row, verificationCost, screeningCost, totalCost: verificationCost === null || screeningCost === null ? null : verificationCost + screeningCost }
  })
  return {
    period,
    unitCosts: { verification: PROVIDER_COSTS.sumsubVerificationAed, screening: PROVIDER_COSTS.sumsubScreeningAed },
    rows,
    totals: { verifications: rows.reduce((sum, row) => sum + row.verifications, 0), screenings: rows.reduce((sum, row) => sum + row.screenings, 0) },
  }
}

/* Sector packs and lists ---------------------------------------------------- */

/** Every pack: version, status, how many rules it has, how many are not confirmed, and its known gaps. */
export async function packsForPlatform(ctx: Ctx) {
  requirePlatformStaff(ctx)
  const orgs = await ctx.system.platformOrganisations()
  const built = new Set(builtSectorPacks().map((pack) => pack.id))
  return SECTOR_PACK_IDS.map((id) => {
    const pack = getSectorPack(id)
    const rules = listSourcedRules(pack).filter((rule) => rule.ruleType !== 'supporting' && !rule.ruleType.endsWith('_supporting'))
    const unconfirmed = rules.filter((rule) => rule.source.kind === 'unconfirmed')
    return {
      id,
      status: built.has(id) ? ('built' as const) : ('not_built' as const),
      version: pack.version,
      effectiveDate: pack.effectiveDate,
      colour: pack.colourToken,
      rules: rules.length,
      unconfirmedRules: unconfirmed.map((rule) => ({ id: rule.id, openQuestion: rule.source.kind === 'unconfirmed' ? rule.source.openQuestion : null })),
      gaps: pack.gaps.map((gap) => ({ openQuestion: gap.openQuestion, text: gap.text })),
      organisations: orgs.filter((org) => org.sectorPackIds.includes(id)).length,
    }
  })
}

/**
 * The list snapshots our own screening uses: when each was fetched, how many
 * entries it has, its version hash, and the state of the 80 percent rule (a
 * download with fewer than 80 percent of the previous entries is refused).
 * The gateway keeps the snapshot in use only, so with no earlier download on
 * record there is nothing to compare against, and the page says so.
 */
export async function listsForPlatform(ctx: Ctx) {
  requirePlatformStaff(ctx)
  const snapshots = await ctx.gateways.lists.snapshots()
  return {
    minEntryRatio: MIN_ENTRY_RATIO,
    lists: snapshots.map((snapshot) => {
      const previous: number | null = null
      return {
        listId: snapshot.listId,
        demo: snapshot.listId === demoListSnapshot().listId,
        sourceUrl: snapshot.sourceUrl,
        fetchedAt: snapshot.fetchedAt,
        entries: snapshot.entries.length,
        versionHash: snapshot.versionHash,
        previousEntries: previous,
        ruleState: previous === null ? ('no_previous' as const) : isBelowMinEntryRatio(previous, snapshot.entries.length) ? ('refused' as const) : ('passed' as const),
      }
    }),
  }
}

/* Emergency ----------------------------------------------------------------- */

/** Organisations with their emergency state, and the platform's log of every emergency action, newest first. */
export async function emergencyForPlatform(ctx: Ctx) {
  requirePlatformStaff(ctx)
  const orgs = (await ctx.system.platformOrganisations()).filter((org) => org.type !== 'platform')
  const events = await ctx.store.events.list(storeCaller(ctx), ctx.orgId)
  const names = new Map(orgs.map((org) => [org.id, org.name]))
  const log = events
    .filter((event) => event.kind.startsWith('platform.emergency.'))
    .map((event) => ({
      id: `${event.subjectId}:${event.at}:${event.kind}`,
      orgName: names.get(event.subjectId) ?? null,
      state: event.kind.slice('platform.emergency.'.length) as OrganisationEmergencyState,
      reason: event.summary,
      actorName: demoDisplayName(event.actor),
      at: event.at,
    }))
    .sort((a, b) => (a.at < b.at ? 1 : -1))
  return { organisations: orgs.map((org) => ({ id: org.id, name: org.name, type: org.type, state: org.emergency })), log }
}

export const setEmergencyStateInput = z.object({
  orgId: z.string().min(1).max(120),
  state: z.enum(['active', 'read_only', 'suspended']),
  /** Why, in writing. Kept on the platform's record. */
  reason: z.string().trim().min(10).max(500),
})
export type SetEmergencyStateInput = z.input<typeof setEmergencyStateInput>

/**
 * Suspend an organisation (nobody in it can open its pages or act), set it to
 * read only (people can read, nobody can change anything), or reinstate it.
 * The organisation's record gets an event, and the platform's record gets the
 * written reason and who acted.
 */
export async function setOrganisationEmergencyState(ctx: Ctx, input: SetEmergencyStateInput) {
  const user = requirePlatformStaff(ctx)
  const data = parse(setEmergencyStateInput, input)
  if (data.orgId === ctx.orgId) throw new UseCaseError('invalid_input', 'The platform cannot suspend itself', ['orgId'])
  /* The organisation's event and the platform's record of it are one write. */
  await ctx.system.atomically(async () => {
    const result = await ctx.system.setEmergencyState({ orgId: data.orgId, state: data.state, actorUserId: user.userId, at: ctx.now, reasonHash: sha256Hex(new TextEncoder().encode(data.reason)) })
    if (result === 'not_found') throw notFound()
    if (result === 'unchanged') throw new UseCaseError('conflict', 'The organisation is already in this state')
    await emit(ctx, { subjectType: 'organisation', subjectId: data.orgId, kind: `platform.emergency.${data.state}`, summary: data.reason, payload: { state: data.state } })
  })
  return { state: data.state }
}
