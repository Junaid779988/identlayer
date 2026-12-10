import { comparePaymentMethods, partyChecklist, type ChecklistPartKey, type ChecklistPartState, type DealRow, type DecisionRowKind, type EventRecord, type OfficerChoice, type PaymentMethod, type RiskRating, type UnexpectedMethod } from '@identlayer/core'
import { z } from 'zod'
import { notFound, packFor, parse, storeCaller, type Ctx } from './_ctx'
import { actorView, dealRef, mayDecide, newestFirst, requireOfficerView, sourceView, type ActorView, type DealRef, type SourceView } from './_console'
import { proceedFacts } from './_facts'

/**
 * What the engine makes of a deal, as a recommendation. It never decides:
 *  - `may_proceed`: nothing stands in the way and the rating is not high.
 *  - `may_proceed_after_enhanced_checks`: nothing stands in the way, the rating is high and enhanced checks are on record.
 *  - `blocked`: something stands in the way that the officer can still lift.
 *  - `blocked_for_good`: something stands in the way that nothing recorded here can lift.
 */
export type Recommendation = 'may_proceed' | 'may_proceed_after_enhanced_checks' | 'blocked' | 'blocked_for_good'

export interface DecisionCase {
  deal: DealRef & { type: 'sale' | 'purchase'; priceAed: number | null; status: string; createdAt: string }
  parties: { partyId: string; name: string; side: 'buyer' | 'seller'; status: string }[]
  /** True when every party has submitted, so the deal is ready for a decision. */
  ready: boolean
  onHold: boolean
  rating: RiskRating
  blockers: number
  recommendation: Recommendation
}

export interface RecordedDecision {
  id: string
  subjectType: 'deal' | 'party'
  deal: DealRef | null
  partyName: string | null
  decision: DecisionRowKind
  reason: string
  officer: ActorView
  at: string
}

function recommend(rating: RiskRating, blockers: readonly { absolute: boolean }[]): Recommendation {
  if (blockers.some((blocker) => blocker.absolute)) return 'blocked_for_good'
  if (blockers.length > 0) return 'blocked'
  return rating === 'high' ? 'may_proceed_after_enhanced_checks' : 'may_proceed'
}

async function caseFor(ctx: Ctx, deal: DealRow): Promise<DecisionCase> {
  const pack = await packFor(ctx)
  const onDeal = await ctx.store.dealParties.list(ctx.orgId, { dealId: deal.id })
  const parties: DecisionCase['parties'] = []
  for (const row of onDeal) {
    const party = await ctx.store.parties.get(ctx.orgId, row.partyId)
    if (party) parties.push({ partyId: party.id, name: party.displayName, side: row.side, status: party.status })
  }
  const facts = await proceedFacts(ctx, { subjectType: 'deal', deal }, pack)
  return {
    deal: { ...dealRef(deal), type: deal.type, priceAed: deal.priceAed, status: deal.status, createdAt: deal.createdAt },
    parties,
    ready: parties.length > 0 && parties.every((party) => party.status === 'submitted'),
    onHold: deal.status === 'on_hold',
    rating: facts.rating,
    blockers: facts.options.blockers.length,
    recommendation: recommend(facts.rating, facts.options.blockers),
  }
}

/**
 * Deals that have no final decision yet (ready ones first), and the decisions
 * already on record, newest first. For officers only.
 */
export async function decisionsForOfficer(ctx: Ctx): Promise<{ waiting: DecisionCase[]; recorded: RecordedDecision[] }> {
  await requireOfficerView(ctx)
  const deals = await ctx.store.deals.list(ctx.orgId)
  const waiting: DecisionCase[] = []
  for (const deal of deals) {
    if (deal.status !== 'open' && deal.status !== 'on_hold') continue
    waiting.push(await caseFor(ctx, deal))
  }
  waiting.sort((a, b) => Number(b.ready) - Number(a.ready) || (a.deal.createdAt < b.deal.createdAt ? -1 : 1))

  const parties = await ctx.store.parties.list(ctx.orgId)
  const recorded: RecordedDecision[] = newestFirst(await ctx.store.decisions.list(ctx.orgId)).map((row) => {
    const deal = row.subjectType === 'deal' ? deals.find((item) => item.id === row.subjectId) : undefined
    return {
      id: row.id,
      subjectType: row.subjectType,
      deal: deal ? dealRef(deal) : null,
      partyName: row.subjectType === 'party' ? (parties.find((party) => party.id === row.subjectId)?.displayName ?? null) : null,
      decision: row.decision,
      reason: row.reason,
      officer: actorView(row.officerUserId),
      at: row.createdAt,
    }
  })
  return { waiting, recorded }
}

export const dealForDecisionInput = z.object({ dealId: z.string().min(1) })
export type DealForDecisionInput = z.input<typeof dealForDecisionInput>

export interface DealForDecision extends DecisionCase {
  blockerList: { ruleId: string; kind: string; text: string; absolute: boolean; source: SourceView }[]
  /** The decisions the engine leaves open to the officer now. A hold is always open as well. */
  mayChoose: OfficerChoice[]
  partyDetail: {
    partyId: string
    name: string
    side: 'buyer' | 'seller'
    status: string
    rating: RiskRating | null
    missing: number
    enhancedChecks: number
    /** The progress ring's four parts, from the pack's required checks and what is missing (core partyChecklist). */
    checklist: Record<ChecklistPartKey, ChecklistPartState>
    /** The latest assessment's heaviest reasons, at most three, for the risk meter. Each is shown in full on the party page. */
    riskReasons: { factorId: string; reason: string }[]
  }[]
  payments: { count: number; totalAed: number; cashAed: number }
  /**
   * Expected payment methods against the methods recorded, where the pack
   * has a rule that asks for the comparison (the real estate pack: RE-076).
   * Null where it has none. Officer material: it is never in an agent's view.
   */
  paymentMethods: {
    state: 'no_expectation' | 'no_payments' | 'as_expected' | 'changed'
    expected: PaymentMethod[]
    unexpected: UnexpectedMethod[]
    /** Every method was expected, so the comparison excludes none and can never read as changed (core expectsEveryMethod, open question 184). */
    excludesNone: boolean
    rule: { id: string; text: string; source: SourceView }
  } | null
  history: RecordedDecision[]
  events: { id: string; at: string; actor: ActorView; summary: string; hash: string }[]
  canDecide: boolean
}

/**
 * One deal as the officer decides on it: the engine's recommendation, every
 * blocker in the pack's words with its source, the decisions open now, and
 * what was decided before. The software recommends. The officer decides
 * (recordDecision).
 */
export async function dealForDecision(ctx: Ctx, input: DealForDecisionInput): Promise<DealForDecision> {
  await requireOfficerView(ctx)
  const data = parse(dealForDecisionInput, input)
  const deal = await ctx.store.deals.get(ctx.orgId, data.dealId)
  if (deal === null) throw notFound()
  const pack = await packFor(ctx)
  const base = await caseFor(ctx, deal)
  const facts = await proceedFacts(ctx, { subjectType: 'deal', deal }, pack)
  const dealChecks = (await ctx.store.enhancedChecks.list(ctx.orgId, { subjectId: deal.id })).length

  const partyDetail: DealForDecision['partyDetail'] = []
  for (const party of base.parties) {
    const latest = newestFirst(await ctx.store.riskAssessments.list(ctx.orgId, { subjectId: party.partyId }))[0]
    const rating = latest?.rating
    const missing = facts.cdd.find((item) => item.partyId === party.partyId)?.missing ?? []
    const row = await ctx.store.parties.get(ctx.orgId, party.partyId)
    partyDetail.push({
      ...party,
      rating: rating === 'low' || rating === 'medium' || rating === 'high' ? rating : null,
      missing: missing.length,
      checklist: partyChecklist(pack.requiredChecks[row?.kind ?? 'individual'], missing),
      riskReasons: [...(latest?.factors ?? [])]
        .sort((a, b) => b.weight - a.weight)
        .slice(0, 3)
        .map((factor) => ({ factorId: String(factor['factorId'] ?? ''), reason: factor.reason })),
      enhancedChecks: (await ctx.store.enhancedChecks.list(ctx.orgId, { subjectId: party.partyId })).length + dealChecks,
    })
  }
  const payments = await ctx.store.payments.list(ctx.orgId, { dealId: deal.id })
  const decisions = newestFirst(await ctx.store.decisions.list(ctx.orgId, { subjectType: 'deal', subjectId: deal.id }))
  const events = (await ctx.store.events.list(storeCaller(ctx), ctx.orgId, { subjectId: deal.id })) as EventRecord[]

  return {
    ...base,
    blockerList: facts.options.blockers.map((blocker) => ({ ruleId: blocker.ruleId, kind: blocker.kind, text: blocker.text, absolute: blocker.absolute, source: sourceView(blocker.source) })),
    mayChoose: facts.options.officerMayChoose,
    partyDetail,
    payments: {
      count: payments.length,
      totalAed: payments.reduce((sum, row) => sum + row.amountAed, 0),
      cashAed: payments.filter((row) => row.method === 'cash').reduce((sum, row) => sum + row.amountAed, 0),
    },
    paymentMethods: paymentMethodsView(comparePaymentMethods(pack, deal.expectedPaymentMethods, payments)),
    history: decisions.map((row) => ({ id: row.id, subjectType: row.subjectType, deal: dealRef(deal), partyName: null, decision: row.decision, reason: row.reason, officer: actorView(row.officerUserId), at: row.createdAt })),
    events: events.map((event) => ({ id: event.hash, at: event.at, actor: actorView(event.actor), summary: event.summary, hash: event.hash })),
    canDecide: await mayDecide(ctx),
  }
}

function paymentMethodsView(result: ReturnType<typeof comparePaymentMethods>): DealForDecision['paymentMethods'] {
  if (result.state === 'no_rule') return null
  return {
    state: result.state,
    expected: result.state === 'no_expectation' ? [] : result.expected,
    unexpected: result.state === 'changed' ? result.unexpected : [],
    excludesNone: result.state === 'no_payments' || result.state === 'as_expected' ? result.excludesNone : false,
    rule: { id: result.rule.id, text: result.rule.text, source: sourceView(result.rule.source) },
  }
}
