/**
 * Onboarding a new brokerage, step by step, as its owner. Resumable: every
 * step reads what is on record and the next step is the first one not done
 * (onboardingProgress in core).
 *
 *   organisation  licence number, licensing authority, mainland or free zone
 *   sector        real estate brokerage (the only built pack for brokerages)
 *   officer       name the compliance officer and upload the supervisor's
 *                 written approval of that officer (ae.real_estate
 *                 compliance_officer rule: ER-087, ER-093, DG-083)
 *   team          invite people, or skip
 *   plan          choose a plan; prices are not set, so nothing is charged
 *   done          record that onboarding is complete
 *
 * Until the platform has checked the approval upload, the organisation can
 * work and nobody can decide (requireApprovedOfficer in _ctx.ts).
 */
import {
  OfficerApprovalWaitingError,
  builtSectorPacks,
  getSectorPack,
  OFFICER_APPROVAL_EVENT,
  onboardingProgress,
  onboardingStepOpen,
  SECTOR_PACK_IDS,
  sha256Hex,
  type OnboardingStep,
  type SectorPackId,
} from '@identlayer/core'
import { z } from 'zod'
import { savedName } from './_names'
import { sourceView, type SourceView } from './_console'
import { emit, notPermitted, organisation, organisationHasOfficer, parse, reconcileOwnerLinksIfFirstOfficer, requireUser, storeCaller, UseCaseError, type Ctx, type UserActor } from './_ctx'
import { settleInvitedOfficer } from './_undo'
import { recordUnclaimedDocument } from './_storedDocument'
import { createDeal } from './createDeal'
import { addParty } from './addParty'
import { officerApprovalForOrg, type OfficerApprovalView } from './officerApproval'
import { UPLOAD_MAX_BYTES, UPLOAD_TYPES, type UploadContentType } from './uploadPartyDocument'
import { AccountExistsError } from '../gateways/types'
import { WORDS } from './_words'

/** Onboarding is the owner's work: they sign up, and they answer for the organisation's setup. */
function requireOwner(ctx: Ctx): UserActor {
  const user = requireUser(ctx)
  if (user.orgType !== 'brokerage' || user.orgId !== ctx.orgId || user.role !== 'owner') throw notPermitted()
  return user
}

/** The only sector a brokerage can choose today. The others are shown as coming and cannot be chosen. */
export const BROKERAGE_SECTOR: SectorPackId = 'ae.real_estate'

export interface OnboardingView {
  organisation: {
    name: string
    tradeLicenceNumber: string | null
    licensingAuthority: string | null
    jurisdictionKind: 'mainland' | 'commercial_free_zone' | null
    sectorPackId: string | null
    plan: string | null
  }
  progress: ReturnType<typeof onboardingProgress>
  sectors: { id: SectorPackId; selectable: boolean; version: string; colour: string }[]
  officer: OfficerApprovalView & {
    /** The officer named so far, by display name, when it is known here. */
    officerName: string | null
    /** The pack's rule behind the step, with its sources, shown to the owner. */
    rule: { text: string; note: string; sources: SourceView[] } | null
  }
  invitationsSent: number
  /** True in local mode: the officer gets an account on this computer and a sample deal can be added. */
  localMode: boolean
  sampleDealId: string | null
}

async function facts(ctx: Ctx, user: UserActor) {
  const org = await organisation(ctx)
  const events = await ctx.store.events.list(storeCaller(ctx), ctx.orgId)
  const approval = await officerApprovalForOrg(ctx)
  return {
    org,
    events,
    approval,
    progress: onboardingProgress({
      organisationDetails: org.tradeLicenceNumber !== null && org.licensingAuthority !== null && org.jurisdictionKind !== null,
      sectorChosen: org.sectorPackIds.length > 0,
      officerSubmitted: approval.status !== 'none',
      teamDone: events.some((event) => event.kind === 'onboarding.team_done' || event.kind === 'member.invited'),
      planChosen: org.plan !== null,
      completed: events.some((event) => event.kind === 'onboarding.completed'),
    }),
    user,
  }
}

/** Everything the onboarding screens show, for the owner. */
export async function onboardingForOwner(ctx: Ctx): Promise<OnboardingView> {
  const user = requireOwner(ctx)
  const { org, events, approval, progress } = await facts(ctx, user)
  const pack = getSectorPack(BROKERAGE_SECTOR)
  const rule = pack.complianceOfficer
  const officerName = approval.officerUserId === null ? null : await displayName(ctx, approval.officerUserId)
  const sample = [...events].reverse().find((event) => event.kind === 'onboarding.sample_deal_added')
  return {
    organisation: {
      name: org.name,
      tradeLicenceNumber: org.tradeLicenceNumber,
      licensingAuthority: org.licensingAuthority,
      jurisdictionKind: org.jurisdictionKind,
      sectorPackId: org.sectorPackIds[0] ?? null,
      plan: org.plan,
    },
    progress,
    sectors: SECTOR_PACK_IDS.map((id) => {
      const item = getSectorPack(id)
      return { id, selectable: id === BROKERAGE_SECTOR && builtSectorPacks().some((built) => built.id === id), version: item.version, colour: item.colourToken }
    }),
    officer: {
      ...approval,
      officerName,
      rule: rule === null ? null : { text: rule.text, note: rule.note, sources: [rule.source, ...(rule.supportingSources ?? [])].map(sourceView) },
    },
    invitationsSent: events.filter((event) => event.kind === 'member.invited').length,
    localMode: ctx.gateways.accounts.mode === 'local',
    sampleDealId: sample?.subjectId ?? null,
  }
}

/** Where the owner should be: the first step not done. Null when the person is not this organisation's owner. */
export async function onboardingNextStep(ctx: Ctx): Promise<OnboardingStep | null> {
  try {
    const user = requireOwner(ctx)
    const { progress } = await facts(ctx, user)
    return progress.completed ? null : progress.next
  } catch {
    return null
  }
}

async function displayName(ctx: Ctx, userId: string): Promise<string | null> {
  if (ctx.gateways.accounts.mode === 'not_configured') return null
  try {
    const name = (await ctx.gateways.accounts.get(userId))?.displayName ?? ''
    return name.length > 0 ? name : null
  } catch {
    /* A name is only shown; without it the step still reads as done. */
    return null
  }
}

async function requireStepOpen(ctx: Ctx, user: UserActor, step: OnboardingStep) {
  const state = await facts(ctx, user)
  if (!onboardingStepOpen(state.progress, step)) throw new UseCaseError('blocked', WORDS.onboarding.earlierStepsFirst, [WORDS.onboarding.earlierStepsFirstDetail])
  return state
}

/* Organisation ------------------------------------------------------------ */

export const saveOrganisationDetailsInput = z.object({
  name: savedName(2, 160),
  tradeLicenceNumber: z.string().trim().min(1).max(60),
  licensingAuthority: z.string().trim().min(2).max(120),
  jurisdictionKind: z.enum(['mainland', 'commercial_free_zone']),
})
export type SaveOrganisationDetailsInput = z.input<typeof saveOrganisationDetailsInput>

export async function saveOrganisationDetails(ctx: Ctx, input: SaveOrganisationDetailsInput) {
  requireOwner(ctx)
  const data = parse(saveOrganisationDetailsInput, input)
  /* The details and their event are one write. */
  await ctx.system.atomically(async () => {
    await ctx.store.organisations.update(ctx.orgId, {
      name: data.name,
      tradeLicenceNumber: data.tradeLicenceNumber,
      licensingAuthority: data.licensingAuthority,
      jurisdictionKind: data.jurisdictionKind,
    })
    await emit(ctx, { subjectType: 'organisation', subjectId: ctx.orgId, kind: 'onboarding.organisation_saved', summary: 'Organisation details saved', payload: data })
  })
  return { saved: true as const }
}

/* Sector ------------------------------------------------------------------ */

export const chooseSectorInput = z.object({ sectorPackId: z.string().min(1) })
export type ChooseSectorInput = z.input<typeof chooseSectorInput>

export async function chooseSector(ctx: Ctx, input: ChooseSectorInput) {
  const user = requireOwner(ctx)
  const data = parse(chooseSectorInput, input)
  await requireStepOpen(ctx, user, 'sector')
  if (data.sectorPackId !== BROKERAGE_SECTOR) throw new UseCaseError('invalid_input', WORDS.onboarding.sectorNotAvailable, ['sectorPackId'])
  /* The sector and its event are one write. */
  await ctx.system.atomically(async () => {
    await ctx.store.organisations.update(ctx.orgId, { sectorPackIds: [BROKERAGE_SECTOR] })
    await emit(ctx, { subjectType: 'organisation', subjectId: ctx.orgId, kind: 'onboarding.sector_chosen', summary: 'Sector chosen: real estate brokerage', payload: { sectorPackId: BROKERAGE_SECTOR } })
  })
  return { saved: true as const }
}

/* Officer ----------------------------------------------------------------- */

const contentTypes = Object.keys(UPLOAD_TYPES) as [UploadContentType, ...UploadContentType[]]

export const submitOfficerApprovalInput = z.object({
  officer: z.discriminatedUnion('kind', [
    z.object({ kind: z.literal('new'), name: z.string().trim().min(2).max(120), email: z.email().max(254) }),
    /** The officer named in an earlier upload, sending a new document for them. */
    z.object({ kind: z.literal('current') }),
  ]),
  /** The supervisor's reference on the approval letter, when it has one. */
  supervisorReference: z.string().trim().max(80).optional(),
  contentType: z.enum(contentTypes),
  bytes: z.custom<Uint8Array>((value) => value instanceof Uint8Array, WORDS.shared.bytes),
})
export type SubmitOfficerApprovalInput = z.input<typeof submitOfficerApprovalInput>

/** Where the officer approval document lives. Nothing a person typed is part of it. */
export function officerDocumentPrefix(orgId: string): string {
  return `uploads/${orgId}/officer/`
}

/**
 * Name the compliance officer and upload the supervisor's written approval
 * of them. The upload waits for the platform's check; until it passes, no
 * one in the organisation can record a decision.
 *
 * A new officer gets a membership as `officer`, written through the store
 * (in supabase mode, the store bound to the owner, under row-level security).
 * The person comes from the accounts gateway: in local mode an account on
 * this computer so the demo can sign in as them; in supabase mode an
 * invitation from Supabase Auth. Either way an email that already has an
 * account is refused and nothing is written. Without either, naming a new
 * person is `not_configured`.
 */
export async function submitOfficerApproval(ctx: Ctx, input: SubmitOfficerApprovalInput) {
  const user = requireOwner(ctx)
  const data = parse(submitOfficerApprovalInput, input)
  const state = await requireStepOpen(ctx, user, 'officer')
  const { bytes } = data
  if (bytes.byteLength === 0) throw new UseCaseError('invalid_input', WORDS.onboarding.fileEmpty, ['bytes'])
  if (bytes.byteLength > UPLOAD_MAX_BYTES) throw new UseCaseError('invalid_input', WORDS.onboarding.fileTooLarge, ['bytes'])
  const type = UPLOAD_TYPES[data.contentType]
  if (!type.magic.some((magic) => magic.every((byte, index) => bytes[index] === byte))) {
    throw new UseCaseError('invalid_input', WORDS.onboarding.fileTypeMismatch, ['contentType'])
  }
  if (state.approval.status === 'submitted') throw new UseCaseError('conflict', WORDS.onboarding.approvalWaiting)

  /* Refusals that need nothing stored or sent come first. */
  if (data.officer.kind === 'current' && state.approval.officerUserId === null) throw new UseCaseError('invalid_input', WORDS.onboarding.nameOfficerFirst, ['officer'])
  const taken = () => new UseCaseError('conflict', WORDS.onboarding.emailTaken, ['email'])
  if (data.officer.kind === 'new') {
    if (ctx.gateways.accounts.mode === 'not_configured') throw new UseCaseError('not_configured', WORDS.onboarding.inviteNeedsSignUp)
    if ((await ctx.gateways.accounts.findByEmail(data.officer.email)) !== null) throw taken()
  }

  /*
   * The document's path is its hash, known before anything is written. The
   * document is stored inside the same write as the rows, after the check
   * under the lock (store pass, 11 December 2026): for the current officer
   * once the store has accepted the row, so a refused row stores nothing;
   * for a new officer before the person is invited, so a document that
   * cannot be stored invites nobody (review of the officer invite). A failed
   * or differing store takes the rows and events back. Before, the document
   * was stored first, outside the lock, so an upload the check refused
   * afterwards left a stored file no row names, and nothing can remove a
   * stored file (question 126).
   *
   * Storage is not part of the transaction, so a document stored inside it
   * stays when the rest of the write, its commit, or (for a new officer) the
   * invitation or the second write fails. Since the shares pass (11 December
   * 2026) that is never silent: once anything after the store fails,
   * recordUnclaimedDocument (./_storedDocument.ts) reads the record and, when
   * no approval names the path, appends an officer-only
   * officer_approval.document_unclaimed event naming it by hash.
   */
  const sha256 = sha256Hex(bytes)
  const path = `${officerDocumentPrefix(ctx.orgId)}${sha256}.${type.extension}`
  let stored = false
  const storeDocument = async () => {
    const put = await ctx.gateways.storage.put({ path, bytes, contentType: data.contentType })
    stored = true
    if (put.path !== path || put.sha256 !== sha256 || put.size !== bytes.byteLength) throw new UseCaseError('conflict', WORDS.onboarding.storedDiffers)
  }
  /* After a failure: put a stored document no approval names on the record, then rethrow. */
  const unclaimed = async (error: unknown): Promise<never> => {
    if (stored) await recordUnclaimedDocument(ctx, { path, sha256, size: bytes.byteLength })
    throw error
  }

  /*
   * The check, under the organisation's decider lock, before any write, as
   * recordDeskOfficerApproval (store pass). The reads above are an early
   * answer only: before, they were the only check, read outside the lock,
   * so on Postgres an upload or acceptance committed between them and the
   * insert was not seen (the unique key officer_approval_one_waiting still
   * refused a second waiting upload). Now the lock comes first
   * (app.lock_deciders, the lock every officer approval row takes) and the
   * state is read again after it. Returns the officer the latest approval
   * names, read under the lock.
   */
  const checkUnderLock = async (): Promise<string | null> => {
    await ctx.system.lockDeciders(ctx.orgId)
    const current = await officerApprovalForOrg(ctx)
    if (current.status === 'submitted') throw new UseCaseError('conflict', WORDS.onboarding.approvalWaiting)
    return current.officerUserId
  }

  const approvalRow = (userId: string) => ({
    userId,
    kind: 'officer' as const,
    outsourced: false,
    moetApprovalReference: data.supervisorReference && data.supervisorReference.length > 0 ? data.supervisorReference : null,
    documentPath: path,
    approvedAt: null,
  })
  const submitted = (rowId: string) =>
    emit(ctx, {
      subjectType: 'officer_approval',
      subjectId: rowId,
      kind: OFFICER_APPROVAL_EVENT.submitted,
      summary: 'Officer approval document uploaded for the platform check',
      payload: { path, sha256, size: bytes.byteLength },
    })

  if (data.officer.kind === 'current') {
    const row = await ctx.system
      .atomically(async () => {
        const officerUserId = await checkUnderLock()
        if (officerUserId === null) throw new UseCaseError('invalid_input', WORDS.onboarding.nameOfficerFirst, ['officer'])
        const appended = await ctx.store.officerApprovals.append(ctx.orgId, approvalRow(officerUserId))
        await submitted(appended.id)
        await storeDocument()
        return appended
      })
      .catch(unclaimed)
      .catch(waitingConflict)
    return { submissionId: row.id }
  }

  /* Whether this names the organisation's first officer: then the deferred owner link reconcile runs once it is written. */
  const hadOfficer = await organisationHasOfficer(ctx, ctx.orgId)
  /*
   * The document first, after the check under the lock, in its own short
   * write: it needs nothing from the officer, and a failure here must not
   * leave an invited person behind (an officer of the organisation with no
   * approval, whose email is then taken). The person is invited outside any
   * write, as before: the invitation is not part of the database's
   * transaction, and holding the decider lock across it would hold every
   * decider write of the organisation.
   */
  await ctx.system
    .atomically(async () => {
      await checkUnderLock()
      await storeDocument()
    })
    .catch(unclaimed)
  /* Local mode: an account on this computer. Supabase mode: Supabase Auth invites them by email; the link lands on /auth/callback. */
  const account = await ctx.gateways.accounts
    .create({ orgId: ctx.orgId, displayName: data.officer.name, email: data.officer.email, redirectTo: `${ctx.baseUrl}/auth/callback` })
    .catch((error: unknown) => {
      if (error instanceof AccountExistsError) throw taken()
      throw error
    })
    .catch(unclaimed)
  /*
   * The check again under the lock, then the membership, the approval naming
   * them and both events, as one write: in supabase mode one database
   * transaction, so a failure anywhere leaves none of them. An upload or
   * acceptance written between the two checks is seen here and refused,
   * leaving the stored document behind, now on the record as an unclaimed
   * document (shares pass). Then, whatever
   * failed, settleInvitedOfficer looks at the record: a person with no
   * approval here is not left as an officer, and their account goes back out
   * of the accounts gateway (in supabase mode Supabase Auth's deleteUser),
   * tried again and recorded for the platform team if it still fails. The
   * original failure is what the owner sees.
   */
  try {
    const row = await ctx.system.atomically(async () => {
      await checkUnderLock()
      const membership = await ctx.store.memberships.insert(ctx.orgId, { userId: account.userId, role: 'officer', mfaRequired: true })
      const appended = await ctx.store.officerApprovals.append(ctx.orgId, approvalRow(account.userId))
      await emit(ctx, { subjectType: 'membership', subjectId: membership.id, kind: 'membership.added', summary: 'Member added', payload: { role: 'officer' } })
      await submitted(appended.id)
      return appended
    })
    /*
     * Committed: the organisation has its first officer, so links a companyStructureChanged webhook
     * deferred (deferred_no_officer) are recorded now, officer-only (gaps pass, jobs/run.ts).
     */
    await reconcileOwnerLinksIfFirstOfficer(ctx, ctx.orgId, hadOfficer)
    return { submissionId: row.id }
  } catch (error) {
    await settleInvitedOfficer(ctx, account.userId)
    return unclaimed(error).catch(waitingConflict)
  }
}

/**
 * Another upload passed the "already waiting" check at the same moment and was
 * written first: the store (in supabase mode the unique key
 * officer_approval_one_waiting) refused this one. The owner gets the same
 * answer as when the check itself refuses.
 */
function waitingConflict(error: unknown): never {
  if (error instanceof OfficerApprovalWaitingError) throw new UseCaseError('conflict', WORDS.onboarding.approvalWaiting)
  throw error
}

/* Team -------------------------------------------------------------------- */

/** Move on from the team step. Invitations themselves go through inviteMember. */
export async function finishTeamStep(ctx: Ctx) {
  const user = requireOwner(ctx)
  await requireStepOpen(ctx, user, 'team')
  await emit(ctx, { subjectType: 'organisation', subjectId: ctx.orgId, kind: 'onboarding.team_done', summary: 'Team step finished' })
  return { saved: true as const }
}

/* Plan -------------------------------------------------------------------- */

export const choosePlanInput = z.object({ planId: z.string().min(1) })
export type ChoosePlanInput = z.input<typeof choosePlanInput>

/** Choose a brokerage plan. Prices are not set, so this records the choice and charges nothing. */
export async function choosePlan(ctx: Ctx, input: ChoosePlanInput) {
  const user = requireOwner(ctx)
  const data = parse(choosePlanInput, input)
  await requireStepOpen(ctx, user, 'plan')
  const plan = ctx.gateways.billing.plans().find((item) => item.id === data.planId)
  if (plan === undefined || plan.nameKey === 'developer') throw new UseCaseError('invalid_input', WORDS.onboarding.choosePlan, ['planId'])
  /* Through the server: no signed-in person writes the plan billing will charge for (supabase mode). */
  /* The plan and its event are one write. */
  await ctx.system.atomically(async () => {
    await ctx.system.recordPlanChoice({ orgId: ctx.orgId, planId: plan.id })
    await emit(ctx, { subjectType: 'organisation', subjectId: ctx.orgId, kind: 'plan.chosen', summary: `Plan chosen: ${plan.id}`, payload: { planId: plan.id } })
  })
  return { saved: true as const }
}

/* Done -------------------------------------------------------------------- */

export async function completeOnboarding(ctx: Ctx) {
  const user = requireOwner(ctx)
  const { progress } = await facts(ctx, user)
  if (progress.next !== 'done') throw new UseCaseError('blocked', WORDS.onboarding.stepsNotFinished, [WORDS.onboarding.finishEveryStep])
  if (progress.completed) return { completed: true as const }
  await emit(ctx, { subjectType: 'organisation', subjectId: ctx.orgId, kind: 'onboarding.completed', summary: 'Onboarding completed' })
  return { completed: true as const }
}

/**
 * Local mode only: add a sample deal with a made-up buyer, so a new
 * organisation can see the console and the workspace with something in them.
 * Every name contains "Demo" and every reference starts with DEMO-.
 */
export async function addSampleDeal(ctx: Ctx) {
  const user = requireOwner(ctx)
  if (ctx.gateways.accounts.mode !== 'local') throw new UseCaseError('not_configured', WORDS.onboarding.sampleDealsLocal)
  const { org, events } = await facts(ctx, user)
  if (org.sectorPackIds.length === 0) throw new UseCaseError('blocked', WORDS.onboarding.sectorFirst, [WORDS.onboarding.sectorFirstDetail])
  const existing = events.find((event) => event.kind === 'onboarding.sample_deal_added')
  if (existing) return { dealId: existing.subjectId }
  const { deal } = await createDeal(ctx, {
    type: 'sale',
    emirate: 'Dubai',
    community: 'Demo Sample Gardens',
    unit: '101',
    permitOrTitleReference: 'DEMO-SAMPLE-0001',
    tenure: 'freehold',
    priceAed: 1_250_000,
  })
  await addParty(ctx, { dealId: deal.id, side: 'buyer', kind: 'individual', displayName: 'Demo Sample Buyer', residenceCountry: 'AE', nationalityCountry: 'AE' })
  await emit(ctx, { subjectType: 'deal', subjectId: deal.id, kind: 'onboarding.sample_deal_added', summary: 'Sample deal added' })
  return { dealId: deal.id }
}
