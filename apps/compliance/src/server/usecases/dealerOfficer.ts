/**
 * The dealer's compliance screens (M12): the queue, a sale under review with
 * its dealer report draft, a customer under review with identity, ownership,
 * risk and red flags, and the risk assessment itself.
 *
 * For the dealer's officer, deputy and owner only (requireOfficerView). The
 * decisions themselves go through the shared use-cases (recordDecision,
 * flagSuspicion, markReportReady, markReportFiled), each of which starts with
 * requireNamedOfficer.
 */
import {
  assessRisk,
  cddCompleteness,
  dealerObservations,
  dealerRedFlags,
  isDealerRedFlag,
  type RatingReassessment,
  type DealerFileContext,
  type EventRecord,
  type PartyLinkRoleStored,
  type PartyRow,
  type RiskRating,
  type StoredRiskFactor,
  latestOf,
} from '@identlayer/core'
import { z } from 'zod'
import { emit, notFound, parse, requireOfficer, storeCaller, today, UseCaseError, type Ctx } from './_ctx'
import { actorView, mayDecide, mayPrepare, newestFirst, reportDeadline, requireOfficerView, sourceView, storedSourceView, type ActorView, type DeadlineView, type SourceView } from './_console'
import { dealerMatchRows, dealerSpine, isSale, requireDealerOrg, saleFacts, saleStatus, type DealerMatchRow, type SaleFacts, type SpineEntry } from './_dealer'
import { identityFailed, identityPassed, matchesFor, partyGraph, paymentInput, proceedFacts, sanctionsDecision, waitingMatches as waitingMatchesOf } from './_facts'
import { riskEvidenceFinder, type RiskEvidenceView } from './_riskEvidence'
import { countryListStampFor, countryChangesOnRecord, ratingCountryNotes, ratingReassessment, recordStaleBeforeReassessing, riskCountries, type CountryListView } from './_countries'

export type DealerIdentityState = 'passed' | 'failed' | 'pending' | 'not_started'
type PartyKind = 'individual' | 'company' | 'legal_arrangement'

const ratingOf = (value: string | null | undefined): RiskRating | null => (value === 'low' || value === 'medium' || value === 'high' ? value : null)

async function identityState(ctx: Ctx, partyId: string): Promise<DealerIdentityState> {
  const rows = await ctx.store.verifications.list(ctx.orgId, { partyId })
  if (identityPassed(rows)) return 'passed'
  if (identityFailed(rows)) return 'failed'
  return rows.length > 0 ? 'pending' : 'not_started'
}

async function latestAssessment(ctx: Ctx, partyId: string) {
  return latestOf((await ctx.store.riskAssessments.list(ctx.orgId, { subjectId: partyId })).filter((row) => row.subjectType === 'party')) ?? null
}

async function latestDecision(ctx: Ctx, subjectType: 'deal' | 'party', subjectId: string) {
  return newestFirst(await ctx.store.decisions.list(ctx.orgId, { subjectType, subjectId }))[0] ?? null
}

export interface DecisionView {
  decision: string
  reason: string
  officer: ActorView
  at: string
}

async function decisionsOf(ctx: Ctx, subjectType: 'deal' | 'party', subjectId: string): Promise<DecisionView[]> {
  return newestFirst(await ctx.store.decisions.list(ctx.orgId, { subjectType, subjectId })).map((row) => ({
    decision: row.decision,
    reason: row.reason,
    officer: actorView(row.officerUserId),
    at: row.createdAt,
  }))
}

export type { DealerMatchRow, SpineEntry } from './_dealer'

/**
 * Whether the organisation in hand works in the dealer workspace (requireDealerOrg
 * without the refusal). The console's layout reads it to lead a dealer officer
 * back to the dealer pages instead of the brokerage workspace (review of the
 * matches pass). Says nothing a member of the organisation does not already see.
 */
export async function inDealerWorkspace(ctx: Ctx): Promise<boolean> {
  return requireDealerOrg(ctx).then(
    () => true,
    () => false,
  )
}

/* Queue ------------------------------------------------------------------------ */

export interface DealerReportItem {
  reportId: string
  type: string
  status: 'draft' | 'ready' | 'filed'
  sale: SaleFacts | null
  customerName: string | null
  deadline: DeadlineView
  createdAt: string
}

export interface DealerQueue {
  reports: DealerReportItem[]
  /** Sales with no decision yet, or on hold. */
  salesWaiting: { sale: SaleFacts; customerName: string | null; methods: string[]; hasOpenReport: boolean }[]
  /**
   * Customers with no decision yet, or on hold, and customers whose newest
   * rating needs a new assessment because of the high-risk country list
   * (`reassessment`, core countryListReassessment), decided or not: the
   * officer assesses again, nothing is re-rated meanwhile (country limits
   * review, 11 December 2026).
   */
  customersWaiting: { customerId: string; name: string; kind: PartyKind; identity: DealerIdentityState; rating: RiskRating | null; matchesWaiting: number; reassessment: RatingReassessment | null }[]
  counts: { reportsOpen: number; salesWaiting: number; customersWaiting: number; decidedThisWeek: number }
}

/** What waits for the dealer's officer: report drafts first, then sales and customers without a decision. */
export async function dealerQueue(ctx: Ctx): Promise<DealerQueue> {
  await requireOfficerView(ctx)
  const pack = await requireDealerOrg(ctx)
  const asOf = today(ctx)
  const sales = (await ctx.store.deals.list(ctx.orgId)).filter(isSale)
  const byId = new Map(sales.map((deal) => [deal.id, deal]))
  const dealParties = await ctx.store.dealParties.list(ctx.orgId)
  const parties = await ctx.store.parties.list(ctx.orgId)
  const nameOfSale = (dealId: string): string | null => {
    const onDeal = dealParties.find((row) => row.dealId === dealId)
    return parties.find((party) => party.id === onDeal?.partyId)?.displayName ?? null
  }

  const reports = (await ctx.store.reports.list(storeCaller(ctx), ctx.orgId)).filter((report) => report.status !== 'filed' && (report.dealId === null || byId.has(report.dealId)))
  const reportItems: DealerReportItem[] = newestFirst(reports).map((report) => {
    const deal = report.dealId === null ? undefined : byId.get(report.dealId)
    return {
      reportId: report.id,
      type: report.type,
      status: report.status,
      sale: deal ? saleFacts(deal) : null,
      customerName: deal ? nameOfSale(deal.id) : null,
      deadline: reportDeadline(report, pack, asOf),
      createdAt: report.createdAt,
    }
  })

  const salesWaiting: DealerQueue['salesWaiting'] = []
  for (const deal of newestFirst(sales)) {
    const latest = await latestDecision(ctx, 'deal', deal.id)
    if (latest !== null && latest.decision !== 'hold') continue
    const payments = await ctx.store.payments.list(ctx.orgId, { dealId: deal.id })
    salesWaiting.push({
      sale: saleFacts(deal),
      customerName: nameOfSale(deal.id),
      methods: [...new Set(payments.map((payment) => payment.method))],
      hasOpenReport: reports.some((report) => report.dealId === deal.id),
    })
  }

  const customerIds = new Set(dealParties.filter((row) => byId.has(row.dealId)).map((row) => row.partyId))
  const waitingMatches = await waitingMatchesOf(ctx, await matchesFor(ctx, [...customerIds]))
  const customersWaiting: DealerQueue['customersWaiting'] = []
  const countriesAt = await countryChangesOnRecord(ctx)
  for (const party of newestFirst(parties.filter((row) => customerIds.has(row.id)))) {
    const latest = await latestDecision(ctx, 'party', party.id)
    const assessment = await latestAssessment(ctx, party.id)
    const reassessment = assessment === null ? null : ratingReassessment(pack, assessment, countriesAt)
    if (latest !== null && latest.decision !== 'hold' && reassessment === null) continue
    customersWaiting.push({
      customerId: party.id,
      name: party.displayName,
      kind: party.kind,
      identity: await identityState(ctx, party.id),
      rating: ratingOf(assessment?.rating),
      matchesWaiting: waitingMatches.filter((item) => item.partyId === party.id).length,
      reassessment,
    })
  }

  /* Stale pass: reading writes nothing. The officer-only stale event is the daily ratings job's, or the officer's new assessment's (recordStaleRatings). */
  const weekAgo = new Date(ctx.now.getTime() - 7 * 86_400_000).toISOString()
  const decided = (await ctx.store.decisions.list(ctx.orgId)).filter((row) => row.createdAt >= weekAgo && row.decision !== 'hold')
  return {
    reports: reportItems,
    salesWaiting,
    customersWaiting,
    counts: { reportsOpen: reportItems.length, salesWaiting: salesWaiting.length, customersWaiting: customersWaiting.length, decidedThisWeek: decided.length },
  }
}

/* One sale ---------------------------------------------------------------------- */

export interface DealerReportView {
  reportId: string
  type: string
  status: 'draft' | 'ready' | 'filed'
  deadline: DeadlineView
  triggers: { triggerId: string; explanation: string; source: SourceView | null }[]
  gaps: { text: string; openQuestion: number | null }[]
  goamlReference: string | null
  filedAt: string | null
}

export interface DealerSaleForOfficer {
  sale: SaleFacts & { status: 'with_compliance' | 'cleared' | 'declined' }
  customers: { customerId: string; name: string; kind: PartyKind; identity: DealerIdentityState; rating: RiskRating | null }[]
  payments: { paymentId: string; method: string; amountAed: number; paidOn: string | null; thirdPartyPayer: boolean; recordedAt: string }[]
  reports: DealerReportView[]
  /** What stands in the way of "proceed", in the engine's words. Officer-only. */
  blockers: { text: string; source: SourceView }[]
  decisions: DecisionView[]
  spine: SpineEntry[]
  mayDecide: boolean
}

export const dealerSaleForOfficerInput = z.object({ saleId: z.string().min(1).max(200) })
export type DealerSaleForOfficerInput = z.input<typeof dealerSaleForOfficerInput>

export async function dealerSaleForOfficer(ctx: Ctx, input: DealerSaleForOfficerInput): Promise<DealerSaleForOfficer> {
  await requireOfficerView(ctx)
  const pack = await requireDealerOrg(ctx)
  const data = parse(dealerSaleForOfficerInput, input)
  const deal = await ctx.store.deals.get(ctx.orgId, data.saleId)
  if (deal === null || !isSale(deal)) throw notFound()
  const asOf = today(ctx)

  const customers: DealerSaleForOfficer['customers'] = []
  for (const onDeal of await ctx.store.dealParties.list(ctx.orgId, { dealId: deal.id })) {
    const party = await ctx.store.parties.get(ctx.orgId, onDeal.partyId)
    if (party === null) continue
    customers.push({ customerId: party.id, name: party.displayName, kind: party.kind, identity: await identityState(ctx, party.id), rating: ratingOf((await latestAssessment(ctx, party.id))?.rating) })
  }
  const paymentRows = await ctx.store.payments.list(ctx.orgId, { dealId: deal.id })
  const reports = newestFirst(await ctx.store.reports.list(storeCaller(ctx), ctx.orgId, { dealId: deal.id })).map((report): DealerReportView => {
    const triggers = Array.isArray(report.payload['triggers']) ? (report.payload['triggers'] as Record<string, unknown>[]) : []
    const gaps = Array.isArray(report.payload['gaps']) ? (report.payload['gaps'] as Record<string, unknown>[]) : []
    return {
      reportId: report.id,
      type: report.type,
      status: report.status,
      deadline: reportDeadline(report, pack, asOf),
      triggers: triggers.map((trigger) => ({
        triggerId: String(trigger['triggerId'] ?? ''),
        explanation: String(trigger['explanation'] ?? ''),
        source: storedSourceView(trigger['source']),
      })),
      gaps: gaps.map((gap) => ({ text: String(gap['text'] ?? ''), openQuestion: typeof gap['openQuestion'] === 'number' ? gap['openQuestion'] : null })),
      goamlReference: report.goamlReference,
      filedAt: report.filedAt,
    }
  })
  const facts = await proceedFacts(ctx, { subjectType: 'deal', deal }, pack)
  const subjects = new Set<string>([deal.id, ...paymentRows.map((row) => row.id), ...reports.map((row) => row.reportId)])
  return {
    sale: { ...saleFacts(deal), status: await saleStatus(ctx, deal) },
    customers,
    payments: paymentRows
      .sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1))
      .map((row) => ({ paymentId: row.id, method: row.method, amountAed: row.amountAed, paidOn: row.paidOn, thirdPartyPayer: row.thirdPartyPayer, recordedAt: row.createdAt })),
    reports,
    blockers: facts.options.blockers.map((blocker) => ({ text: blocker.text, source: sourceView(blocker.source) })),
    decisions: await decisionsOf(ctx, 'deal', deal.id),
    spine: await dealerSpine(ctx, subjects),
    mayDecide: await mayDecide(ctx),
  }
}

/* Customers ---------------------------------------------------------------------- */

export interface DealerCustomerRow {
  customerId: string
  name: string
  kind: PartyKind
  identity: DealerIdentityState
  rating: RiskRating | null
  decision: string | null
  sales: number
}

/** Every customer of the dealer, newest first, with where their checks stand. */
export async function dealerCustomersForOfficer(ctx: Ctx): Promise<DealerCustomerRow[]> {
  await requireOfficerView(ctx)
  await requireDealerOrg(ctx)
  const sales = new Set((await ctx.store.deals.list(ctx.orgId)).filter(isSale).map((deal) => deal.id))
  const dealParties = (await ctx.store.dealParties.list(ctx.orgId)).filter((row) => sales.has(row.dealId))
  const rows: DealerCustomerRow[] = []
  for (const party of newestFirst(await ctx.store.parties.list(ctx.orgId))) {
    const onSales = dealParties.filter((row) => row.partyId === party.id)
    if (onSales.length === 0) continue
    rows.push({
      customerId: party.id,
      name: party.displayName,
      kind: party.kind,
      identity: await identityState(ctx, party.id),
      rating: ratingOf((await latestAssessment(ctx, party.id))?.rating),
      decision: (await latestDecision(ctx, 'party', party.id))?.decision ?? null,
      sales: onSales.length,
    })
  }
  return rows
}

export interface RiskView {
  rating: RiskRating
  score: number
  at: string
  /** `evidence`: the one record the factor rests on (core riskEvidenceOf, found by _riskEvidence); null links to the factor row. */
  reasons: { factorId: string; reason: string; weight: number; source: SourceView | null; evidence: RiskEvidenceView | null }[]
  /** What the officer recorded on the assessment, read back from its evidence references. */
  recordedFlags: string[]
  recordedObservations: string[]
  /** The country list beside a country reason, and a rating the list has moved past (country limits pass; on a supplier file too since the ratings pass). */
  countryList: CountryListView | null
  reassessment: RatingReassessment | null
}

export function withCountryNotes(view: RiskView | null, notes: Pick<RiskView, 'countryList' | 'reassessment'>): RiskView | null {
  return view === null ? null : { ...view, ...notes }
}

export function dealerRiskView(row: { rating: string; score: number; createdAt: string; factors: StoredRiskFactor[] }, evidence: readonly (RiskEvidenceView | null)[] = []): RiskView | null {
  const rating = ratingOf(row.rating)
  if (rating === null) return null
  const refs = row.factors.flatMap((factor) => (Array.isArray(factor['evidenceRefs']) ? (factor['evidenceRefs'] as unknown[]).filter((ref): ref is string => typeof ref === 'string') : []))
  return {
    rating,
    score: row.score,
    at: row.createdAt,
    reasons: row.factors.map((factor, index) => ({ factorId: String(factor['factorId'] ?? ''), reason: factor.reason, weight: factor.weight, source: storedSourceView(factor['source']), evidence: evidence[index] ?? null })),
    recordedFlags: [...new Set(refs.filter((ref) => ref.startsWith('red_flag:')).map((ref) => ref.slice('red_flag:'.length)))],
    recordedObservations: [...new Set(refs.filter((ref) => ref.startsWith('observation:')).map((ref) => ref.slice('observation:'.length)))],
    countryList: null,
    reassessment: null,
  }
}

/** The pack's risk inputs for one kind of file, with their sources, for the assessment form. */
export function dealerRiskOptions(context: DealerFileContext) {
  return {
    observations: dealerObservations(context).map((item) => ({ code: item.code, factorId: item.factorId, reason: item.reason, source: sourceView(item.source) })),
    redFlags: dealerRedFlags(context).map((group) => ({ group: group.group, flags: group.flags.map((flag) => ({ id: flag.id, text: flag.text, source: sourceView(flag.source) })) })),
  }
}

export interface DealerCustomerForOfficer {
  customer: { customerId: string; name: string; kind: PartyKind; residenceCountry: string | null; nationalityCountry: string | null; createdAt: string }
  identity: DealerIdentityState
  owners: { partyId: string; name: string; kind: PartyKind; role: PartyLinkRoleStored; percent: number | null; identity: DealerIdentityState; beneficiaryClass: string | null }[]
  /** A trust customer's beneficiaries recorded as a group (ER-058; trusts on every surface pass); null for anyone else or when none is recorded. */
  beneficiaryClass: string | null
  missing: { text: string; source: SourceView }[]
  toAssess: { text: string; source: SourceView }[]
  matches: DealerMatchRow[]
  risk: RiskView | null
  riskOptions: ReturnType<typeof dealerRiskOptions>
  sales: (SaleFacts & { status: 'with_compliance' | 'cleared' | 'declined' })[]
  decisions: DecisionView[]
  spine: SpineEntry[]
  mayDecide: boolean
  mayPrepare: boolean
}

/** A trust's class of beneficiaries, where one is recorded (trusts on every surface pass). */
function classOf(party: PartyRow): string | null {
  return party.kind === 'legal_arrangement' ? (party.beneficiaryClass ?? null) : null
}

export const dealerCustomerForOfficerInput = z.object({ customerId: z.string().min(1).max(200) })
export type DealerCustomerForOfficerInput = z.input<typeof dealerCustomerForOfficerInput>

export async function dealerCustomerForOfficer(ctx: Ctx, input: DealerCustomerForOfficerInput): Promise<DealerCustomerForOfficer> {
  await requireOfficerView(ctx)
  const pack = await requireDealerOrg(ctx)
  const data = parse(dealerCustomerForOfficerInput, input)
  const party = await ctx.store.parties.get(ctx.orgId, data.customerId)
  if (party === null) throw notFound()
  const onSales = await ctx.store.dealParties.list(ctx.orgId, { partyId: party.id })
  const sales = []
  for (const onDeal of onSales) {
    const deal = await ctx.store.deals.get(ctx.orgId, onDeal.dealId)
    if (deal !== null && isSale(deal)) sales.push({ ...saleFacts(deal), status: await saleStatus(ctx, deal) })
  }
  if (sales.length === 0) throw notFound()

  const graph = await partyGraph(ctx, party.id)
  const cdd = cddCompleteness(graph, pack)
  const links = await ctx.store.partyLinks.list(ctx.orgId, { parentPartyId: party.id })
  const owners: DealerCustomerForOfficer['owners'] = []
  for (const link of links) {
    const owner = await ctx.store.parties.get(ctx.orgId, link.childPartyId)
    if (owner === null) continue
    owners.push({ partyId: owner.id, name: owner.displayName, kind: owner.kind, role: link.role, percent: link.ownershipPercent, identity: await identityState(ctx, owner.id), beneficiaryClass: classOf(owner) })
  }
  const matches = await matchesFor(ctx, graph.parties.map((node) => node.id))
  const latest = await latestAssessment(ctx, party.id)
  return {
    customer: { customerId: party.id, name: party.displayName, kind: party.kind, residenceCountry: party.residenceCountry, nationalityCountry: party.nationalityCountry, createdAt: party.createdAt },
    identity: await identityState(ctx, party.id),
    owners,
    beneficiaryClass: classOf(party),
    missing: cdd.missing.map((item) => ({ text: item.text, source: sourceView(item.source) })),
    toAssess: cdd.toAssess.map((item) => ({ text: item.text, source: sourceView(item.source) })),
    matches: await dealerMatchRows(ctx, matches),
    risk: latest === null ? null : withCountryNotes(dealerRiskView(latest, await Promise.all(latest.factors.map(riskEvidenceFinder(ctx)))), ratingCountryNotes(pack, latest, latest.factors, await countryChangesOnRecord(ctx))),
    riskOptions: dealerRiskOptions('customer'),
    sales: newestFirst(sales),
    decisions: await decisionsOf(ctx, 'party', party.id),
    spine: await dealerSpine(ctx, new Set([party.id, ...owners.map((owner) => owner.partyId)])),
    mayDecide: await mayDecide(ctx),
    mayPrepare: mayPrepare(ctx),
  }
}

/* Assessing risk ------------------------------------------------------------------ */

export const assessDealerRiskInput = z.object({
  partyId: z.string().min(1).max(200),
  /** A customer of the dealer or a supplier of gold: it decides which factors and flags apply. */
  context: z.enum(['customer', 'supplier']),
  /** Observation codes the pack's risk factors read (dealerObservations). */
  observations: z.array(z.string().min(1).max(80)).max(40).default([]),
  /** Red flag ids of the pack (dealerRedFlags). */
  redFlags: z.array(z.string().min(1).max(80)).max(80).default([]),
  pep: z.enum(['foreign', 'domestic', 'former', 'international_organisation', 'family_or_close_associate', 'unspecified']).nullable().default(null),
  onboardingChannel: z.enum(['face_to_face', 'non_face_to_face']).nullable().default(null),
})
export type AssessDealerRiskInput = z.input<typeof assessDealerRiskInput>

/**
 * Score a customer or a supplier with the engine and the ae.dpms pack, and
 * store the assessment with every factor, its weight, its reason and its
 * source. A rating is a recommendation to the officer, not a decision.
 *
 * Unlike the real estate flow, the rating is not copied onto the party row:
 * sales staff read party rows, and in the dealer workspace they are never
 * told a rating. The full assessment stays in risk assessments, which
 * nobody outside compliance can read.
 */
export async function assessDealerRisk(ctx: Ctx, input: AssessDealerRiskInput) {
  requireOfficer(ctx)
  const pack = await requireDealerOrg(ctx)
  const data = parse(assessDealerRiskInput, input)
  const party = await ctx.store.parties.get(ctx.orgId, data.partyId)
  if (party === null) throw notFound()
  const allowed = new Map(dealerObservations(data.context, pack).map((item) => [item.code as string, item.code]))
  const unknown = [...data.observations.filter((code) => !allowed.has(code)), ...data.redFlags.filter((id) => !isDealerRedFlag(id, data.context, pack))]
  if (unknown.length > 0) throw new UseCaseError('invalid_input', 'These are not facts the pack reads for this file', unknown)

  const graph = await partyGraph(ctx, party.id)
  const root = graph.parties.find((node) => node.id === party.id)
  if (root && data.pep !== null) root.pep = { category: data.pep }
  if (root && data.onboardingChannel !== null) root.onboardingChannel = data.onboardingChannel
  const onDeals = await ctx.store.dealParties.list(ctx.orgId, { partyId: party.id })
  const payments = []
  for (const onDeal of onDeals) payments.push(...(await ctx.store.payments.list(ctx.orgId, { dealId: onDeal.dealId })).map(paymentInput))
  const sanctionsDecisions = (await matchesFor(ctx, graph.parties.map((node) => node.id))).map(sanctionsDecision)
  const reports = await ctx.store.reports.list(storeCaller(ctx), ctx.orgId, { partyId: party.id })
  const suspicion = reports.filter((report) => report.type === 'STR' || report.type === 'SAR')

  const assessment = assessRisk(
    {
      subjectType: 'party',
      subjectId: party.id,
      parties: [graph],
      payments,
      observations: data.observations.flatMap((code) => { const known = allowed.get(code); return known === undefined ? [] : [{ code: known, evidenceRefs: [] }] }),
      redFlags: data.redFlags.map((flagId) => ({ flagId, evidenceRefs: [] })),
      sanctionsDecisions,
      ...(suspicion.length > 0 ? { suspicionReported: { evidenceRefs: suspicion.map((report) => `report:${report.id}`) } } : {}),
      /* The one list every assessment and the reports read (_countries.ts; country pass). */
      ...riskCountries(pack),
    },
    pack,
  )
  const factors: StoredRiskFactor[] = assessment.reasons.map((reason) => ({
    factorId: reason.factorId,
    weight: reason.weight,
    reason: reason.reason,
    evidenceEventId: null,
    evidenceRefs: reason.evidenceRefs,
    visibility: reason.visibility,
    source: reason.source,
  }))
  /* The assessment and its event are one write, with the stale event before them. */
  const { row } = await ctx.system.atomically(async () => {
    /* Stale pass: the rating this replaces, if it went stale, goes on the officer-only record first, in this same write (shares leftovers pass; recordStaleBeforeReassessing; the daily ratings job writes the rest). */
    await recordStaleBeforeReassessing(ctx, pack, party.id)
    const row = await ctx.store.riskAssessments.append(ctx.orgId, {
      subjectType: 'party',
      subjectId: party.id,
      score: assessment.score,
      rating: assessment.rating,
      factors,
      engineVersion: assessment.engineVersion,
      packVersion: assessment.packVersion,
      /* The list this rating read, so a later list asks for a new assessment (country limits pass). */
      countryList: countryListStampFor(pack),
    })
    await emit(ctx, {
      subjectType: 'party',
      subjectId: party.id,
      kind: 'risk.assessed',
      summary: `Risk assessed: ${assessment.rating}`,
      payload: { riskAssessmentId: row.id, score: assessment.score, rating: assessment.rating, factorIds: factors.map((factor) => factor.factorId), context: data.context },
      officerOnly: true,
    })
    return { row }
  })
  return { riskAssessmentId: row.id, rating: assessment.rating, score: assessment.score }
}

