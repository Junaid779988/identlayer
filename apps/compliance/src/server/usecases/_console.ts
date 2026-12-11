/**
 * Small helpers shared by the console's read use-cases. Everything here is
 * for officers: the callers check `requireOfficerView` first.
 */
import { businessDaysBetween, DEMO_LIST_ID, dubaiDateOfInstant, newestFirstOf, type DealRow, type ReportRow, type RuleSource, type SectorPack } from '@identlayer/core'
import { demoDisplayName } from '../personas'
import { notFound, notPermitted, requireNamedOfficer, requireOfficer, requireUser, seesOfficerOnly, UseCaseError, type Ctx, type UserActor } from './_ctx'

/**
 * An officer, deputy or owner of the organisation in hand, or a managed
 * officer assigned to it. Reading only: deciding needs requireNamedOfficer.
 * The assignment is checked here, not left to the store, because an
 * unassigned person otherwise got empty lists back where they should be
 * refused.
 */
export async function requireOfficerView(ctx: Ctx): Promise<UserActor> {
  const user = requireUser(ctx)
  if (!seesOfficerOnly(ctx)) throw notPermitted()
  await requireAssignedHere(ctx, user)
  return user
}

/** An officer or deputy who may prepare officer work for the organisation in hand (assigned, if from the managed service). */
export async function requireOfficerHere(ctx: Ctx): Promise<UserActor> {
  const user = requireOfficer(ctx)
  await requireAssignedHere(ctx, user)
  return user
}

/** The person belongs to the organisation in hand, or is a managed officer with an assignment to it. */
async function requireAssignedHere(ctx: Ctx, user: UserActor): Promise<void> {
  if (user.orgId === ctx.orgId) return
  if (user.orgType !== 'managed_service') throw notPermitted()
  const assignments = await ctx.store.managedAssignments.list(user.orgId, { clientOrgId: ctx.orgId, userId: user.userId })
  /* The same answer as for any record the person may not see. */
  if (assignments.length === 0) throw notFound()
}

/**
 * A source as a screen shows it. A row of the regulatory map has a document,
 * a section, a page and a link. An unconfirmed rule has only the number of
 * its open question, and is shown as "not confirmed".
 */
export type SourceView =
  | { kind: 'confirmed'; requirementId: string; document: string; section: string; page: number; url: string; quote: string }
  | { kind: 'not_confirmed'; openQuestion: number; note: string }

export function sourceView(source: RuleSource): SourceView {
  if (source.kind === 'unconfirmed') return { kind: 'not_confirmed', openQuestion: source.openQuestion, note: source.note }
  return { kind: 'confirmed', requirementId: source.requirementId, document: source.document, section: source.section, page: source.page, url: source.url, quote: source.quote }
}

/** Reads a stored source (a risk factor keeps its source as plain data). Null when the stored value is not one. */
export function storedSourceView(value: unknown): SourceView | null {
  if (typeof value !== 'object' || value === null) return null
  const source = value as Partial<Record<string, unknown>>
  if (source['kind'] === 'unconfirmed' && typeof source['openQuestion'] === 'number') {
    return { kind: 'not_confirmed', openQuestion: source['openQuestion'], note: typeof source['note'] === 'string' ? source['note'] : '' }
  }
  if (source['kind'] === 'guidance' && typeof source['requirementId'] === 'string') return sourceView(value as RuleSource)
  return null
}

/**
 * Which list a screening or a match belongs to, for showing in words.
 *  - `pack`: a list the sector pack names. `name` is the pack's own name for it.
 *  - `demo`: the made-up list shipped for the demo.
 *  - `simulated`: the simulator's made-up provider list.
 *  - `provider`: matches a provider returned that belong to no list the pack names.
 *  - `unknown`: an id nothing recognises. Shown as such, never guessed.
 */
export type ListLabel =
  | { kind: 'pack'; id: string; name: string }
  | { kind: 'demo' }
  | { kind: 'simulated' }
  | { kind: 'provider'; provider: string }
  | { kind: 'unknown' }

const PROVIDER_PREFIX = 'provider:'
const SIMULATED_LIST = 'simulated-provider-list'

export function listLabel(pack: SectorPack, listId: string | null): ListLabel {
  if (listId === null) return { kind: 'unknown' }
  if (listId === DEMO_LIST_ID) return { kind: 'demo' }
  if (listId === SIMULATED_LIST) return { kind: 'simulated' }
  if (listId.startsWith(PROVIDER_PREFIX)) {
    const provider = listId.slice(PROVIDER_PREFIX.length)
    return provider === 'simulator' ? { kind: 'simulated' } : { kind: 'provider', provider }
  }
  for (const checks of Object.values(pack.requiredChecks)) {
    for (const check of checks) {
      if (check.spec.kind !== 'sanctions_screening') continue
      const found = check.spec.requiredLists.find((list) => list.id === listId)
      if (found) return { kind: 'pack', id: found.id, name: found.name }
    }
  }
  return { kind: 'unknown' }
}

/**
 * How soon something must be dealt with, as the sector pack states it.
 *  - `due`: the pack gives a day count. `confirmed` is false when that count rests on an unconfirmed rule.
 *  - `without_delay`: the source says "without delay" and gives no number of days.
 *  - `not_confirmed`: a deadline is expected but no source read gives one. Shown as "Deadline not confirmed".
 *  - `none`: no deadline rule applies.
 */
export type DeadlineView =
  | { kind: 'due'; dueOn: string; businessDaysRemaining: number; confirmed: boolean }
  | { kind: 'without_delay' }
  | { kind: 'not_confirmed'; openQuestion: number | null }
  | { kind: 'none' }

/** A report's deadline, from what the engine copied onto the draft out of the pack. Never a date of our own. */
export function reportDeadline(report: ReportRow, pack: SectorPack, asOf: string): DeadlineView {
  if (report.status === 'filed') return { kind: 'none' }
  if (report.payload['withoutDelay'] === true) return { kind: 'without_delay' }
  if (report.dueAt !== null) {
    const dueOn = dubaiDateOfInstant(report.dueAt)
    return {
      kind: 'due',
      dueOn,
      businessDaysRemaining: dueOn < asOf ? -businessDaysBetween(dueOn, asOf) : businessDaysBetween(asOf, dueOn),
      confirmed: report.payload['deadlineConfirmed'] === true,
    }
  }
  /* The gap about the deadline itself comes first; a gap about the report type in general is the fallback. */
  const forRule = pack.gaps.filter((item) => item.affects.includes(report.triggerRuleId ?? ''))
  const gap = forRule.find((item) => /deadline/i.test(item.text)) ?? forRule[0] ?? pack.gaps.find((item) => item.affects.includes(report.type))
  return { kind: 'not_confirmed', openQuestion: gap?.openQuestion ?? null }
}

/**
 * The open question about how soon a possible match must be called
 * (docs/OPEN_QUESTIONS.md, question 64). No source read gives a period for
 * the call itself; the five business days for a partial match report start at
 * the suspension, after the call.
 */
export const MATCH_CALL_QUESTION = 64

/** Who an id on a record names. A person's name where one is known, otherwise what kind of actor it is. */
export type ActorView = { kind: 'person'; name: string } | { kind: 'person_unnamed' } | { kind: 'link' } | { kind: 'system' }

export function actorView(actor: string): ActorView {
  if (actor.startsWith('link:')) return { kind: 'link' }
  if (actor.startsWith('system:')) return { kind: 'system' }
  const name = demoDisplayName(actor)
  return name === null ? { kind: 'person_unnamed' } : { kind: 'person', name }
}

export interface DealRef {
  dealId: string
  community: string | null
  unit: string | null
}

export function dealRef(deal: Pick<DealRow, 'id' | 'community' | 'unit'>): DealRef {
  return { dealId: deal.id, community: deal.community, unit: deal.unit }
}

/** Newest first, ties as the store appended them (core newestFirstOf, ratings pass): `newestFirst(rows)[0]` is core `latestOf(rows)`. */
const newestFirst = <T extends { createdAt: string }>(rows: readonly T[]): T[] => newestFirstOf(rows)
export { newestFirst }

/** The customer a party sits under (itself, or the company it is an owner of), and the deals that customer is on. */
export async function partyPlaces(ctx: Ctx): Promise<{ rootOf: (partyId: string) => string; dealsOf: (partyId: string) => DealRow[]; dealOf: (partyId: string) => DealRow | null; deals: DealRow[] }> {
  const deals = await ctx.store.deals.list(ctx.orgId)
  const byId = new Map(deals.map((deal) => [deal.id, deal]))
  const dealParties = await ctx.store.dealParties.list(ctx.orgId)
  const partyLinks = await ctx.store.partyLinks.list(ctx.orgId)
  const rootOf = (partyId: string): string => {
    let current = partyId
    const seen = new Set<string>()
    for (;;) {
      seen.add(current)
      const parent = partyLinks.find((link) => link.childPartyId === current && !seen.has(link.parentPartyId))
      if (!parent) return current
      current = parent.parentPartyId
    }
  }
  const dealsOf = (partyId: string): DealRow[] => {
    const root = rootOf(partyId)
    return dealParties.filter((row) => row.partyId === root).flatMap((row) => byId.get(row.dealId) ?? [])
  }
  const dealOf = (partyId: string): DealRow | null => {
    const found = dealsOf(partyId)
    return found.find((deal) => deal.status === 'open' || deal.status === 'on_hold') ?? found[0] ?? null
  }
  return { rootOf, dealsOf, dealOf, deals }
}

/** True when the person may record a decision for the organisation in hand. Never throws. */
export async function mayDecide(ctx: Ctx): Promise<boolean> {
  try {
    await requireNamedOfficer(ctx)
    return true
  } catch (error) {
    /* The right person in an organisation whose officer approval is not checked yet: show the form, and the refusal says why. */
    return error instanceof UseCaseError && error.code === 'blocked'
  }
}

/** True when the person may prepare officer work (assess risk, record an enhanced check). */
export function mayPrepare(ctx: Ctx): boolean {
  try {
    requireOfficer(ctx)
    return true
  } catch {
    return false
  }
}
