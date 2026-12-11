/**
 * Turns stored rows into the plain inputs the engine takes. No rule lives
 * here: this file only gathers facts. What the engine makes of them is in
 * @identlayer/core.
 */
import {
  matchCallStanding,
  dubaiDateOfInstant,
  canProceed,
  cddCompleteness,
  type CandidateMatch,
  type CddCompleteness,
  type DealFile,
  type DealRow,
  type MatchCallStanding,
  type MatchDecisionRow,
  type PartyGraph,
  type PartyLink,
  type PartyNode,
  type PaymentInput,
  type PaymentRow,
  type ProceedOptions,
  type ReportHold,
  type RiskRating,
  type SanctionsMatchDecision,
  type SectorPack,
  type VerificationRow,
  latestOf,
} from '@identlayer/core'
import { storeCaller, today, type Ctx } from './_ctx'

export function identityPassed(verifications: readonly VerificationRow[]): boolean {
  return verifications.some((row) => row.status === 'completed' && row.reviewAnswer === 'GREEN')
}

export function identityFailed(verifications: readonly VerificationRow[]): boolean {
  if (identityPassed(verifications)) return false
  return verifications.some((row) => row.status === 'completed' && row.reviewAnswer === 'RED')
}

/** The party and everyone recorded beneath it, as the engine's graph. */
export async function partyGraph(ctx: Ctx, rootId: string): Promise<PartyGraph> {
  const allLinks = await ctx.store.partyLinks.list(ctx.orgId)
  const ids = new Set<string>([rootId])
  const queue = [rootId]
  const links: PartyLink[] = []
  while (queue.length > 0) {
    const current = queue.shift() as string
    for (const link of allLinks) {
      if (link.parentPartyId !== current) continue
      links.push({
        id: link.id,
        entityId: link.parentPartyId,
        holderId: link.childPartyId,
        role: link.role,
        ...(link.ownershipPercent !== null ? { ownershipPercent: link.ownershipPercent } : {}),
        ...(link.controlBasis !== null ? { controlBasis: link.controlBasis } : {}),
        isNominee: link.isNominee,
      })
      if (!ids.has(link.childPartyId)) {
        ids.add(link.childPartyId)
        queue.push(link.childPartyId)
      }
    }
  }
  const parties: PartyNode[] = []
  for (const id of ids) {
    const row = await ctx.store.parties.get(ctx.orgId, id)
    if (row === null) continue
    const verifications = await ctx.store.verifications.list(ctx.orgId, { partyId: id })
    const screenings = await ctx.store.screenings.list(ctx.orgId, { partyId: id })
    const funds = await ctx.store.sourceOfFunds.list(ctx.orgId, { partyId: id })
    const assessments = await ctx.store.riskAssessments.list(ctx.orgId, { subjectId: id })
    const latest = latestOf(assessments)
    parties.push({
      id,
      kind: row.kind,
      displayName: row.displayName,
      identityVerified: identityPassed(verifications),
      screening: { listsCovered: [...new Set(screenings.map((screening) => screening.listId))] },
      sourceOfFunds: { verified: funds.some((item) => item.kind === 'funds' && item.verifiedAt !== null) },
      sourceOfWealth: { verified: funds.some((item) => item.kind === 'wealth' && item.verifiedAt !== null) },
      highRisk: (latest?.rating ?? row.riskRating) === 'high',
      ...(row.residenceCountry !== null ? { residenceCountry: row.residenceCountry } : {}),
      ...(row.nationalityCountry !== null ? { nationalityCountry: row.nationalityCountry } : {}),
      /* A trust whose beneficiaries are recorded as a class (ER-058, "classes of Beneficiaries"): the pack's arrangement_parties check takes it in place of named ones. */
      ...(row.kind === 'legal_arrangement' && (row.beneficiaryClass ?? null) !== null ? { beneficiaryClassRecorded: true } : {}),
    })
  }
  return { rootId, parties, links }
}

export function paymentInput(row: PaymentRow): PaymentInput {
  return {
    id: row.id,
    dealId: row.dealId,
    method: row.method,
    amountAed: row.amountAed,
    ...(row.paidOn !== null ? { paidOn: row.paidOn } : {}),
    ...(row.payerPartyId !== null ? { payerPartyId: row.payerPartyId } : {}),
    thirdPartyPayer: row.thirdPartyPayer,
    virtualAssetConversion: row.virtualAssetConversion,
    anonymityEnhanced: row.anonymityEnhanced,
  }
}

export async function dealFile(ctx: Ctx, deal: DealRow): Promise<DealFile> {
  const payments = await ctx.store.payments.list(ctx.orgId, { dealId: deal.id })
  return {
    id: deal.id,
    type: deal.type,
    tenure: deal.tenure,
    ...(deal.priceAed !== null ? { priceAed: deal.priceAed } : {}),
    payments: payments.map(paymentInput),
  }
}

export interface OpenMatch {
  partyId: string
  screeningId: string
  match: CandidateMatch
  /** The latest call an officer made on this party and list entry, or null while it waits. */
  decision: MatchDecisionRow | null
}

/**
 * True while an officer has a call to make on this match: none yet, or the
 * latest call no longer stands (desk pass). Read through callStandingOf, the
 * surfaces' own reading, so a call that kept no entry hash on a list that has
 * moved on is back in the queue as the match list shows it (review of the
 * leftovers pass, 11 December 2026; question 302). The earlier call stays on
 * record.
 */
export async function needsCall(ctx: Ctx, open: OpenMatch): Promise<boolean> {
  return (await callStandingOf(ctx, open)).state !== 'in_force'
}

/** The matches among `opens` an officer has a call to make on (needsCall). */
export async function waitingMatches(ctx: Ctx, opens: readonly OpenMatch[]): Promise<OpenMatch[]> {
  const waiting: OpenMatch[] = []
  for (const open of opens) if (await needsCall(ctx, open)) waiting.push(open)
  return waiting
}

/**
 * Whether a match's latest call still stands, read the one way every surface
 * that shows a call reads it (calls pass, 11 December 2026): core
 * matchCallStanding on the hashes kept with the call, the list version of the
 * screening the call was made on, and the list version of the screening the
 * match now comes from. The console's match list, party page and review, the
 * desk and provider (the same screens) and the dealer customer and supplier
 * files all call this; src/test/match-call-surfaces.test.ts lists them.
 * Officer-only data: call it only behind an officer gate.
 */
export async function callStandingOf(ctx: Ctx, open: OpenMatch): Promise<MatchCallStanding> {
  const versionOf = async (screeningId: string | null): Promise<string | null> =>
    screeningId === null ? null : ((await ctx.store.screenings.get(ctx.orgId, screeningId))?.listVersionHash ?? null)
  const call = open.decision === null ? null : { listEntryHash: open.decision.listEntryHash, listVersionHash: await versionOf(open.decision.screeningId) }
  const current = (await versionOf(open.screeningId)) ?? open.match.listVersionHash
  return matchCallStanding(call, { listEntryHash: open.match.listEntryHash, listVersionHash: current })
}

/**
 * Every possible match on the given parties, from each list's latest
 * screening, with the latest officer call on it. Calls are keyed by party and
 * list entry, so they carry over when a party is screened again.
 */
export async function matchesFor(ctx: Ctx, partyIds: readonly string[]): Promise<OpenMatch[]> {
  const found: OpenMatch[] = []
  for (const partyId of partyIds) {
    const screenings = await ctx.store.screenings.list(ctx.orgId, { partyId })
    const latestByList = new Map<string, (typeof screenings)[number]>()
    for (const screening of screenings.sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1))) latestByList.set(screening.listId, screening)
    const decisions = await ctx.store.matchDecisions.list(ctx.orgId, { partyId })
    const seen = new Set<string>()
    for (const screening of latestByList.values()) {
      for (const match of screening.matches) {
        if (seen.has(match.listEntryRef)) continue
        seen.add(match.listEntryRef)
        const decision =
          decisions
            .filter((row) => row.listEntryReference === match.listEntryRef)
            .sort((a, b) => (a.decidedAt < b.decidedAt ? 1 : -1))[0] ?? null
        found.push({ partyId, screeningId: screening.id, match, decision })
      }
    }
  }
  return found
}

export function sanctionsDecision(open: OpenMatch): SanctionsMatchDecision {
  if (open.decision === null) {
    return { kind: 'sanctions_match', id: `undecided:${open.partyId}:${open.match.listEntryRef}`, partyId: open.partyId, decision: 'undecided' }
  }
  return {
    kind: 'sanctions_match',
    id: open.decision.id,
    partyId: open.partyId,
    decision: open.decision.decision,
    officerUserId: open.decision.decidedBy,
    decidedOn: dubaiDateOfInstant(open.decision.decidedAt),
  }
}

const RATING_ORDER: Record<string, number> = { low: 0, medium: 1, high: 2 }

export interface ProceedFacts {
  options: ProceedOptions
  rating: RiskRating
  cdd: CddCompleteness[]
  /** Ids of every party looked at: the ones on the deal and everyone beneath them. */
  partyIds: string[]
}

/**
 * What stands in the way of "proceed" for a deal or a party, straight from
 * canProceed(). For officers only: the answer names sanctions matches and
 * report holds.
 */
export async function proceedFacts(
  ctx: Ctx,
  subject: { subjectType: 'deal'; deal: DealRow } | { subjectType: 'party'; partyId: string },
  pack: SectorPack,
): Promise<ProceedFacts> {
  const rootIds =
    subject.subjectType === 'deal'
      ? (await ctx.store.dealParties.list(ctx.orgId, { dealId: subject.deal.id })).map((row) => row.partyId)
      : [subject.partyId]
  const graphs: PartyGraph[] = []
  for (const rootId of rootIds) graphs.push(await partyGraph(ctx, rootId))
  const cdd = graphs.map((graph) => cddCompleteness(graph, pack))
  const partyIds = [...new Set(graphs.flatMap((graph) => graph.parties.map((party) => party.id)))]

  let rating: RiskRating = 'low'
  let enhancedChecks = Number.POSITIVE_INFINITY
  const dealChecks =
    subject.subjectType === 'deal' ? (await ctx.store.enhancedChecks.list(ctx.orgId, { subjectId: subject.deal.id })).length : 0
  for (const rootId of rootIds) {
    const latest = latestOf(await ctx.store.riskAssessments.list(ctx.orgId, { subjectId: rootId }))
    const partyRating = (latest?.rating ?? 'low') as RiskRating
    if ((RATING_ORDER[partyRating] ?? 0) > (RATING_ORDER[rating] ?? 0)) rating = partyRating
    if (partyRating === 'high') {
      /* Every party rated high needs its own enhanced check, or one recorded on the deal as a whole. */
      const own = (await ctx.store.enhancedChecks.list(ctx.orgId, { subjectId: rootId })).length
      enhancedChecks = Math.min(enhancedChecks, own + dealChecks)
    }
  }
  if (!Number.isFinite(enhancedChecks)) enhancedChecks = dealChecks

  const payments =
    subject.subjectType === 'deal' ? (await ctx.store.payments.list(ctx.orgId, { dealId: subject.deal.id })).map(paymentInput) : []
  const sanctionsDecisions = (await matchesFor(ctx, partyIds)).map(sanctionsDecision)

  const holds: ReportHold[] = []
  const reportsNotYetMade: ReportHold['reportType'][] = []
  if (subject.subjectType === 'deal') {
    const reports = await ctx.store.reports.list(storeCaller(ctx), ctx.orgId, { dealId: subject.deal.id })
    for (const report of reports) {
      if (report.type !== 'HRC' && report.type !== 'HRCA') continue
      if (report.status === 'filed' && report.filedAt !== null) holds.push({ reportType: report.type, reportedOn: dubaiDateOfInstant(report.filedAt) })
      else reportsNotYetMade.push(report.type)
    }
  }

  const options = canProceed(
    { rating, enhancedChecksRecorded: enhancedChecks, cdd, payments, sanctionsDecisions, holds, reportsNotYetMade, asOf: today(ctx) },
    pack,
  )
  return { options, rating, cdd, partyIds }
}

/** "Marina Gate 2, unit 1804". Property words only, so it is safe in any view. */
export function dealTitle(deal: Pick<DealRow, 'community' | 'unit'>): { community: string | null; unit: string | null } {
  return { community: deal.community, unit: deal.unit }
}
