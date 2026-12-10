/**
 * What every use-case receives, and the small helpers they share.
 *
 * A use-case is a plain async function `(ctx, input)`. It validates its input
 * with zod, checks who is asking, calls the engine in @identlayer/core for
 * every rule, writes through the scoped store in `ctx.store`, and appends
 * events. It never imports React or Next, so it runs the same in a page, a
 * server action, a job, the seed and a unit test.
 */
import {
  dubaiDate,
  getSectorPack,
  hashCanonical,
  officerApprovalState,
  officerMayDecide,
  roleMayDecide,
  type Caller,
  type EventRecord,
  type OfficerApprovalState,
  type OrganisationRow,
  type SectorPack,
  type SectorPackId,
  type Store,
} from '@identlayer/core'
import type { z } from 'zod'
import type { Gateways } from '../gateways/types'
import type { SystemPort } from '../system'

/** A signed-in person. The fields are the core `Caller`, confirmed by the store on every call. */
export interface UserActor extends Caller {
  kind: 'user'
}

/** Someone holding a party link. They can act for that one party and the owners they add under it. */
export interface LinkActor {
  kind: 'link'
  orgId: string
  linkId: string
  partyId: string
  dealId: string | null
}

/** A job or a webhook acting inside one organisation. It can never decide and never sees reports. */
export interface SystemActor {
  kind: 'system'
  orgId: string
  /** For example `webhook:sumsub`. Written to events as `system:<name>`. */
  name: string
}

export type Actor = UserActor | LinkActor | SystemActor

export interface Ctx {
  /** Already scoped to the actor (src/server/context.ts). Never the bare store. */
  store: Store
  caller: Actor
  /** The organisation being worked on. A managed officer sets a client here. */
  orgId: string
  /** The time of the request. Use-cases never read the clock themselves. */
  now: Date
  gateways: Gateways
  /** The few things that need more than the actor's own rights, each one narrow. */
  system: SystemPort
  /** Where party links point, for example `https://app.example`. No trailing slash. */
  baseUrl: string
  /** Source of random bytes for link tokens. Injected by the seed and tests only. */
  random?: (size: number) => Uint8Array
  /**
   * Platform staff only: the store one organisation is read through under the
   * person's own live emergency access grant (scopeStoreToEmergencyAccess in
   * core). Read only, every read logged, empty without a live grant. Set by
   * buildUserCtx; absent for everyone else.
   */
  emergencyReader?: (orgId: string) => Store
  /**
   * The deferred owner link reconcile, for the moment an organisation's first
   * officer is named (gaps pass, 10 December 2026; jobs/run.ts,
   * reconcileOwnerLinksForFirstOfficer). Set by context.ts on the server's
   * own store, and by tests; absent elsewhere, when nothing runs.
   */
  ownerLinksOnFirstOfficer?: OwnerLinksOnFirstOfficer
}

/** See Ctx.ownerLinksOnFirstOfficer. */
export interface OwnerLinksOnFirstOfficer {
  /** The organisation's officers and deputies, its named desk officer included. */
  officerCount(orgId: string): Promise<number>
  /** Record, officer-only, each owner link the provider holds and the record does not. Never links. */
  reconcile(orgId: string): Promise<{ recorded: number; unreadable: number }>
}

/**
 * Run the deferred owner link reconcile when `hadOfficer` says the
 * organisation had no officer before this write. Called after the write that
 * named the officer has committed. A failure is logged by name only and left
 * for the daily job: it never undoes the naming.
 */
export async function reconcileOwnerLinksIfFirstOfficer(ctx: Ctx, orgId: string, hadOfficer: boolean): Promise<void> {
  if (hadOfficer || ctx.ownerLinksOnFirstOfficer === undefined) return
  try {
    await ctx.ownerLinksOnFirstOfficer.reconcile(orgId)
  } catch (error) {
    console.warn('[owner-links] the record could not be brought into line when the first officer was named:', error instanceof Error ? error.name : 'unknown')
  }
}

/** Whether the organisation has an officer now. True when no hook is set, so nothing runs. */
export async function organisationHasOfficer(ctx: Ctx, orgId: string): Promise<boolean> {
  return ctx.ownerLinksOnFirstOfficer === undefined ? true : (await ctx.ownerLinksOnFirstOfficer.officerCount(orgId)) > 0
}

export type UseCaseErrorCode =
  | 'invalid_input'
  | 'not_permitted'
  | 'not_found'
  | 'blocked'
  | 'conflict'
  | 'not_configured'

/**
 * The one error use-cases throw on purpose. `code` is stable and safe to show
 * through a message key. `not_found` is also what a person gets for a record
 * they may not see, so the answer never says whether it exists.
 */
export class UseCaseError extends Error {
  readonly code: UseCaseErrorCode
  /** Field errors for `invalid_input`, blockers for `blocked`. Never personal data. */
  readonly details: readonly string[]
  constructor(code: UseCaseErrorCode, message: string, details: readonly string[] = []) {
    super(message)
    this.name = 'UseCaseError'
    this.code = code
    this.details = details
  }
}

export function parse<S extends z.ZodType>(schema: S, input: unknown): z.infer<S> {
  const result = schema.safeParse(input)
  if (!result.success) {
    throw new UseCaseError(
      'invalid_input',
      'The input is not valid',
      result.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`),
    )
  }
  return result.data
}

export function notFound(): UseCaseError {
  return new UseCaseError('not_found', 'Not found')
}

export function notPermitted(): UseCaseError {
  return new UseCaseError('not_permitted', 'Not permitted')
}

/** The signed-in person, or a refusal. */
export function requireUser(ctx: Ctx): UserActor {
  if (ctx.caller.kind !== 'user') throw notPermitted()
  return ctx.caller
}

/** A signed-in person who may write: everyone but a viewer. */
export function requireWriter(ctx: Ctx): UserActor {
  const user = requireUser(ctx)
  if (user.role === 'viewer') throw notPermitted()
  if (user.orgType === 'developer' || user.orgType === 'platform') throw notPermitted()
  return user
}

/** An officer or deputy officer. The store checks the same thing again against its own membership rows. */
export function requireOfficer(ctx: Ctx): UserActor {
  const user = requireUser(ctx)
  if (!roleMayDecide(user.role)) throw notPermitted()
  if (user.orgType !== 'brokerage' && user.orgType !== 'managed_service') throw notPermitted()
  return user
}

/**
 * The officer who may decide for the organisation in hand: an officer or
 * deputy of that brokerage, or a managed officer the client names as its
 * officer. A managed officer who is only assigned may read and prepare, and
 * may not decide (brief, section 5). Use this in every use-case that records
 * a human decision.
 */
export async function requireNamedOfficer(ctx: Ctx): Promise<UserActor> {
  const user = requireOfficer(ctx)
  if (user.orgId === ctx.orgId) {
    if (user.orgType !== 'brokerage') throw notPermitted()
  } else {
    if (user.orgType !== 'managed_service') throw notPermitted()
    const assignments = await ctx.store.managedAssignments.list(user.orgId, { clientOrgId: ctx.orgId, userId: user.userId })
    if (!assignments.some((row) => row.namedAsOfficer)) throw notPermitted()
  }
  const approval = await requireApprovedOfficer(ctx)
  /* The approval names one person. An officer (or managed officer) it does not name, for example one replaced by a newer approved upload, is not the named officer. Deputies are not separately approved yet (open question 58). */
  if (user.role === 'officer' && approval.officerUserId !== user.userId) throw notPermitted()
  return user
}

/** The refusal an officer reads when the organisation's officer approval is not on record and checked. Plain words, no codes. */
export const OFFICER_NOT_APPROVED =
  "Decisions open once your compliance officer's approval is on record. The sector pack requires the supervisor to approve the officer before the appointment. The owner uploads the supervisor's written approval in onboarding, and it is checked within the platform."

/**
 * The organisation in hand has a compliance officer whose approval by the
 * supervisor is on record and checked (sector pack rule
 * `<pack>.compliance_officer`: ER-087, ER-093, DG-083 for real estate). Until
 * then people can work, and nobody can decide. `blocked`, not
 * `not_permitted`: the person is the right one, the organisation is not ready.
 */
export async function requireApprovedOfficer(ctx: Ctx): Promise<OfficerApprovalState> {
  const state = officerApprovalState(await ctx.store.officerApprovals.list(ctx.orgId))
  if (!officerMayDecide(state)) throw new UseCaseError('blocked', 'The compliance officer is not approved yet', [OFFICER_NOT_APPROVED])
  return state
}

/** True when the actor may see officer-only material of the organisation in hand. */
export function seesOfficerOnly(ctx: Ctx): boolean {
  const actor = ctx.caller
  if (actor.kind !== 'user') return false
  if (actor.orgType === 'brokerage') return actor.orgId === ctx.orgId && ['officer', 'deputy_officer', 'owner'].includes(actor.role)
  if (actor.orgType === 'managed_service') return roleMayDecide(actor.role)
  return false
}

/**
 * The caller argument the report and decision collections ask for. The scoped
 * store ignores it and uses the caller it was bound to. For a link or system
 * actor it is a caller no store will confirm, so they get nothing.
 */
export function storeCaller(ctx: Ctx): Caller {
  const actor = ctx.caller
  if (actor.kind === 'user') return { userId: actor.userId, orgId: actor.orgId, role: actor.role, orgType: actor.orgType }
  return { userId: actorId(ctx), orgId: ctx.orgId, role: 'viewer', orgType: 'platform' }
}

/** The actor as written to `events.actor`. Never a name. */
export function actorId(ctx: Ctx): string {
  const actor = ctx.caller
  if (actor.kind === 'user') return actor.userId
  if (actor.kind === 'link') return `link:${actor.linkId}`
  return `system:${actor.name}`
}

export async function organisation(ctx: Ctx): Promise<OrganisationRow> {
  const org = await ctx.store.organisations.get(ctx.orgId)
  if (org === null) throw notFound()
  return org
}

/** The organisation's sector pack. Rules, deadlines and gaps all come from here. */
export async function packFor(ctx: Ctx): Promise<SectorPack> {
  const org = await organisation(ctx)
  const id = org.sectorPackIds[0]
  if (id === undefined) throw new UseCaseError('not_configured', 'This organisation has no sector pack')
  const pack = getSectorPack(id as SectorPackId)
  if (pack === undefined || pack.status !== 'built') throw new UseCaseError('not_configured', 'This sector pack is not built')
  return pack
}

export interface EmitInput {
  subjectType: string
  subjectId: string
  /** A stable code such as `payment.recorded`. */
  kind: string
  /** What happened, never who it happened to. No names, numbers or report words. */
  summary: string
  /** Hashed into the event. Stored elsewhere if it is needed again. */
  payload?: unknown
  officerOnly?: boolean
}

/** Append one event for the organisation in hand. */
export async function emit(ctx: Ctx, input: EmitInput): Promise<EventRecord> {
  return ctx.store.events.append(ctx.orgId, {
    subjectType: input.subjectType,
    subjectId: input.subjectId,
    kind: input.kind,
    actor: actorId(ctx),
    summary: input.summary,
    payloadHash: hashCanonical(input.payload ?? {}),
    at: ctx.now.toISOString(),
    officerOnly: input.officerOnly ?? false,
  })
}

/**
 * Today as an ISO calendar date in Dubai, the form the engine takes. Every
 * business date (deadline starts, "as of", periods, reviews) is a Dubai date;
 * stored instants stay UTC (core `dubaiDate`, platform/dubai-date.ts, which
 * cites the IANA zone Asia/Dubai: UTC+4, no daylight saving).
 */
export function today(ctx: Ctx): string {
  return dubaiDate(ctx.now)
}

/**
 * The deal, when the actor may see it. An agent sees only their own deals, a
 * link holder only the deal on their link. Everyone else in the organisation
 * sees all of them. A refusal is the same `not_found` as a missing deal.
 */
export async function dealFor(ctx: Ctx, dealId: string) {
  const deal = await ctx.store.deals.get(ctx.orgId, dealId)
  if (deal === null) throw notFound()
  const actor = ctx.caller
  if (actor.kind === 'user' && actor.role === 'agent' && deal.agentUserId !== actor.userId) throw notFound()
  if (actor.kind === 'link' && actor.dealId !== deal.id) throw notFound()
  return deal
}

/**
 * The party, when the actor may see it. An agent must have the party, or the
 * company it sits under, on one of their own deals. A link holder must hold
 * the link for the party or for a company above it.
 */
export async function partyFor(ctx: Ctx, partyId: string) {
  const party = await ctx.store.parties.get(ctx.orgId, partyId)
  if (party === null) throw notFound()
  const actor = ctx.caller
  if (actor.kind === 'link') {
    if (!(await isSameOrBelow(ctx, actor.partyId, partyId))) throw notFound()
  } else if (actor.kind === 'user' && actor.role === 'agent') {
    const roots = await rootsOf(ctx, partyId)
    const deals = await ctx.store.deals.list(ctx.orgId, { agentUserId: actor.userId })
    const own = new Set(deals.map((deal) => deal.id))
    const onDeals = await ctx.store.dealParties.list(ctx.orgId)
    if (!onDeals.some((row) => own.has(row.dealId) && roots.has(row.partyId))) throw notFound()
  }
  return party
}

/** True when `partyId` is `ancestorId` or is recorded somewhere beneath it. */
export async function isSameOrBelow(ctx: Ctx, ancestorId: string, partyId: string): Promise<boolean> {
  if (ancestorId === partyId) return true
  const links = await ctx.store.partyLinks.list(ctx.orgId)
  const seen = new Set<string>([ancestorId])
  const queue = [ancestorId]
  while (queue.length > 0) {
    const current = queue.shift() as string
    for (const link of links) {
      if (link.parentPartyId !== current || seen.has(link.childPartyId)) continue
      if (link.childPartyId === partyId) return true
      seen.add(link.childPartyId)
      queue.push(link.childPartyId)
    }
  }
  return false
}

/** The party and every party above it in the ownership records. */
export async function rootsOf(ctx: Ctx, partyId: string): Promise<Set<string>> {
  const links = await ctx.store.partyLinks.list(ctx.orgId)
  const seen = new Set<string>([partyId])
  const queue = [partyId]
  while (queue.length > 0) {
    const current = queue.shift() as string
    for (const link of links) {
      if (link.childPartyId !== current || seen.has(link.parentPartyId)) continue
      seen.add(link.parentPartyId)
      queue.push(link.parentPartyId)
    }
  }
  return seen
}
