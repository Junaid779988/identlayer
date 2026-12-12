import { latestOf, cddCompleteness, isCountryRiskFactor, RISK_RATING_THRESHOLDS, RISK_SCORE_CAP, type RatingReassessment, type EventRecord, type PartyGraph, type RiskRating } from '@identlayer/core'
import { countryListViewFor, countryChangesOnRecord, ratingReassessment, type CountryListView } from './_countries'
import { z } from 'zod'
import { notFound, packFor, parse, storeCaller, type Ctx } from './_ctx'
import { riskEvidenceFinder, type RiskEvidenceView } from './_riskEvidence'
import {
  actorView,
  dealRef,
  listLabel,
  mayDecide,
  mayPrepare,
  newestFirst,
  partyPlaces,
  requireOfficerView,
  sourceView,
  storedSourceView,
  type ActorView,
  type DealRef,
  type ListLabel,
  type SourceView,
} from './_console'
import { identityFailed, identityPassed, matchesFor, partyGraph, waitingMatches } from './_facts'
import { hashFromUploadPath } from './uploadPartyDocument'
import { matchSummariesFor, type MatchSummary } from './matchesForOfficer'

export type IdentityState = 'passed' | 'failed' | 'pending' | 'not_started'

function ratingOf(value: string | null | undefined): RiskRating | null {
  return value === 'low' || value === 'medium' || value === 'high' ? value : null
}

export interface OfficerPartyRow {
  partyId: string
  name: string
  kind: 'individual' | 'company' | 'legal_arrangement'
  status: string
  side: 'buyer' | 'seller' | null
  deal: DealRef | null
  identity: IdentityState
  /** The latest full assessment's rating. Null when nobody has assessed the party yet. */
  rating: RiskRating | null
  /** Possible matches on the party, or anyone beneath it, that wait for a call. */
  matchesWaiting: number
  createdAt: string
}

/** Every customer on a deal, newest first, with where its checks stand. For officers only. */
export async function partiesForOfficer(ctx: Ctx): Promise<OfficerPartyRow[]> {
  await requireOfficerView(ctx)
  const places = await partyPlaces(ctx)
  const dealParties = await ctx.store.dealParties.list(ctx.orgId)
  const parties = await ctx.store.parties.list(ctx.orgId)
  const waiting = await waitingMatches(ctx, await matchesFor(ctx, parties.map((party) => party.id)))
  const rows: OfficerPartyRow[] = []
  for (const party of newestFirst(parties)) {
    const onDeal = dealParties.find((row) => row.partyId === party.id)
    if (!onDeal) continue
    const verifications = await ctx.store.verifications.list(ctx.orgId, { partyId: party.id })
    const latest = latestOf(await ctx.store.riskAssessments.list(ctx.orgId, { subjectId: party.id }))
    const deal = places.dealOf(party.id)
    rows.push({
      partyId: party.id,
      name: party.displayName,
      kind: party.kind,
      status: party.status,
      side: onDeal.side,
      deal: deal ? dealRef(deal) : null,
      identity: identityPassed(verifications) ? 'passed' : identityFailed(verifications) ? 'failed' : verifications.length > 0 ? 'pending' : 'not_started',
      rating: ratingOf(latest?.rating),
      matchesWaiting: waiting.filter((item) => places.rootOf(item.partyId) === party.id).length,
      createdAt: party.createdAt,
    })
  }
  return rows
}

export const partyForOfficerInput = z.object({ partyId: z.string().min(1) })
export type PartyForOfficerInput = z.input<typeof partyForOfficerInput>

export interface OwnerNode {
  partyId: string
  name: string
  kind: 'individual' | 'company' | 'legal_arrangement'
  /** How this party is tied to the one above it. Null for the customer at the top. */
  role: string | null
  ownershipPercent: number | null
  controlBasis: string | null
  isNominee: boolean
  identityVerified: boolean
  /** True when the engine traced this person as a beneficial owner of the customer. */
  beneficialOwner: boolean
  /** Their effective stake in the customer, when traced. */
  effectivePercent: number | null
  /**
   * For a trust in the tree, its beneficiaries recorded as a group (ER-058,
   * "Beneficiaries, or classes of Beneficiaries"); null for anyone else or a
   * trust with none recorded. Trusts leftovers pass (11 December 2026): a
   * trust held beneath a company showed its trustee and settlor but not its group.
   */
  beneficiaryClass: string | null
  children: OwnerNode[]
}

export interface RiskFactorView {
  factorId: string
  weight: number
  reason: string
  officerOnly: boolean
  /** Null only when the stored factor carries no readable source. */
  source: SourceView | null
  /** Hash of the event that evidences the factor, when one was found. */
  evidenceEventHash: string | null
  /** The one record the factor rests on, from its evidence references (core riskEvidenceOf); null links to the factor row. */
  evidence: RiskEvidenceView | null
  /** True when the factor reads the high-risk country list: its limits are shown beside it (country limits pass). */
  country: boolean
}

export interface OfficerPartyView {
  party: { partyId: string; name: string; kind: 'individual' | 'company' | 'legal_arrangement'; status: string; residenceCountry: string | null; nationalityCountry: string | null; createdAt: string }
  customer: { partyId: string; name: string } | null
  deals: (DealRef & { side: 'buyer' | 'seller' | null; status: string })[]
  identity: { state: IdentityState; checks: { id: string; provider: string; simulated: boolean; level: string | null; status: string; reviewAnswer: string | null; at: string }[] }
  /** Null for an individual. */
  /** `beneficiaryClass`: for a trust, the class of beneficiaries its link holder or staff recorded (trusts pass); null otherwise. */
  /** `arrangementSource`: for a trust, the source of the pack's arrangement_parties check (ER-058), cited beside the wording that names the trust's roles; null otherwise. */
  ownership: { tree: OwnerNode; layers: number; problems: number; thresholdPercent: number | null; thresholdSource: SourceView | null; arrangementSource: SourceView | null; beneficiaryClass: string | null } | null
  /** What the pack's required checks still ask for, each with its source. */
  missing: { checkId: string; text: string; source: SourceView }[]
  toAssess: { checkId: string; text: string; source: SourceView }[]
  funds: { id: string; kind: 'funds' | 'wealth'; sourceType: string; description: string; documents: number; files: { sha256: string; type: 'pdf' | 'jpg' | 'png' }[]; verifiedAt: string | null; verifiedBy: ActorView | null; at: string }[]
  /** `byProvider`: run by the identity check provider, not against a list version held here. `simulated`: that provider is the demo simulator. */
  screenings: { id: string; list: ListLabel; result: 'clear' | 'possible_match'; matches: number; listVersionHash: string; at: string; byProvider: boolean; simulated: boolean }[]
  matches: MatchSummary[]
  risk: {
    rating: RiskRating
    score: number
    cap: number
    thresholds: { medium: number; high: number }
    assessedAt: string
    engineVersion: string
    packVersion: string
    factors: RiskFactorView[]
    earlier: { rating: RiskRating | null; score: number; at: string }[]
    /** The list a country reason rests on, its date and limits; null outside the UAE (country limits pass). */
    countryList: CountryListView | null
    /** Set when this rating was assessed against another country list, or none: the officer assesses again. The rating stays until then. */
    reassessment: RatingReassessment | null
  } | null
  enhanced: {
    /** True when the latest rating is high: enhanced checks are then needed before a decision to proceed. */
    required: boolean
    /** The pack's rule that makes them needed, with its source. */
    rule: { text: string; source: SourceView } | null
    /** Checks the pack adds for a high-risk customer, each open or done. */
    measures: { checkId: string; text: string; source: SourceView; done: boolean }[]
    recorded: { id: string; measure: string; finding: string; recordedBy: ActorView; at: string }[]
  }
  /** `kind` lets a page reword a stored summary in its sector's words (sector pass); the stored summary itself never changes. */
  events: { id: string; at: string; actor: ActorView; kind: string; summary: string; hash: string }[]
  canDecide: boolean
  canPrepare: boolean
}

function tree(graph: PartyGraph, beneficial: Map<string, number>, classes: ReadonlyMap<string, string>): OwnerNode {
  const node = (partyId: string, via: PartyGraph['links'][number] | null, seen: ReadonlySet<string>): OwnerNode => {
    const party = graph.parties.find((item) => item.id === partyId)
    const next = new Set([...seen, partyId])
    return {
      partyId,
      name: party?.displayName ?? '',
      kind: party?.kind ?? 'individual',
      role: via?.role ?? null,
      ownershipPercent: via?.ownershipPercent ?? null,
      controlBasis: via?.controlBasis ?? null,
      isNominee: via?.isNominee ?? false,
      identityVerified: party?.identityVerified ?? false,
      beneficialOwner: beneficial.has(partyId),
      effectivePercent: beneficial.get(partyId) ?? null,
      beneficiaryClass: party?.kind === 'legal_arrangement' ? (classes.get(partyId) ?? null) : null,
      /* A loop in the records stops here: the engine reports it as a problem. */
      children: graph.links.filter((link) => link.entityId === partyId && !next.has(link.holderId)).map((link) => node(link.holderId, link, next)),
    }
  }
  return node(graph.rootId, null, new Set())
}

/**
 * Everything an officer reads about one party: the identity result, the
 * ownership tree, the source of funds, the screening history, the risk
 * assessment with every factor, its weight and its source, the enhanced
 * checks, and the record of events. For officers only.
 */
export async function partyForOfficer(ctx: Ctx, input: PartyForOfficerInput): Promise<OfficerPartyView> {
  await requireOfficerView(ctx)
  const data = parse(partyForOfficerInput, input)
  const party = await ctx.store.parties.get(ctx.orgId, data.partyId)
  if (party === null) throw notFound()
  const pack = await packFor(ctx)
  const places = await partyPlaces(ctx)
  const dealParties = await ctx.store.dealParties.list(ctx.orgId)
  const rootId = places.rootOf(party.id)
  const root = rootId === party.id ? null : await ctx.store.parties.get(ctx.orgId, rootId)

  const verifications = newestFirst(await ctx.store.verifications.list(ctx.orgId, { partyId: party.id }))
  const graph = await partyGraph(ctx, party.id)
  const cdd = cddCompleteness(graph, pack)
  const beneficial = new Map((cdd.ownership?.beneficialOwners ?? []).map((owner) => [owner.partyId, owner.effectivePercent]))
  const ownershipCheck = pack.requiredChecks[party.kind].find((check) => check.spec.kind === 'beneficial_ownership')
  const thresholdPercent = ownershipCheck?.spec.kind === 'beneficial_ownership' ? ownershipCheck.spec.thresholdPercent : null
  const arrangementCheck = party.kind === 'legal_arrangement' ? pack.requiredChecks.legal_arrangement.find((check) => check.spec.kind === 'arrangement_parties') : undefined
  /* The words each trust in the tree recorded for its group of beneficiaries (the graph carries only whether one is recorded). */
  const classes = new Map<string, string>()
  for (const node of graph.parties) {
    if (node.kind !== 'legal_arrangement') continue
    const row = node.id === party.id ? party : await ctx.store.parties.get(ctx.orgId, node.id)
    if (row?.beneficiaryClass) classes.set(node.id, row.beneficiaryClass)
  }

  const ownLists = new Set((await ctx.gateways.lists.snapshots()).map((snapshot) => snapshot.listId))
  const assessments = newestFirst(await ctx.store.riskAssessments.list(ctx.orgId, { subjectId: party.id }))
  const latest = assessments[0]
  const rating = ratingOf(latest?.rating)
  const findEvidence = riskEvidenceFinder(ctx)
  const evidence = await Promise.all((latest?.factors ?? []).map(findEvidence))

  const events = (await ctx.store.events.list(storeCaller(ctx), ctx.orgId, { subjectId: party.id })) as EventRecord[]
  const proceedRule = pack.proceedRules.find((rule) => rule.kind === 'high_rating_needs_enhanced_checks')
  const missingIds = new Set(cdd.missing.filter((item) => item.partyId === party.id).map((item) => item.checkId))

  return {
    party: { partyId: party.id, name: party.displayName, kind: party.kind, status: party.status, residenceCountry: party.residenceCountry, nationalityCountry: party.nationalityCountry, createdAt: party.createdAt },
    customer: root ? { partyId: root.id, name: root.displayName } : null,
    deals: places.dealsOf(party.id).map((deal) => ({ ...dealRef(deal), side: dealParties.find((row) => row.dealId === deal.id && row.partyId === rootId)?.side ?? null, status: deal.status })),
    identity: {
      state: identityPassed(verifications) ? 'passed' : identityFailed(verifications) ? 'failed' : verifications.length > 0 ? 'pending' : 'not_started',
      checks: verifications.map((row) => ({ id: row.id, provider: row.provider, simulated: row.provider === 'simulator', level: row.level, status: row.status, reviewAnswer: row.reviewAnswer, at: row.createdAt })),
    },
    ownership: party.kind === 'individual' ? null : { tree: tree(graph, beneficial, classes), layers: cdd.ownership?.layers ?? 0, problems: cdd.ownership?.problems.length ?? 0, thresholdPercent, thresholdSource: ownershipCheck ? sourceView(ownershipCheck.source) : null, arrangementSource: arrangementCheck ? sourceView(arrangementCheck.source) : null, beneficiaryClass: party.kind === 'legal_arrangement' ? (party.beneficiaryClass ?? null) : null },
    missing: cdd.missing.map((item) => ({ checkId: item.checkId, text: item.text, source: sourceView(item.source) })),
    toAssess: cdd.toAssess.map((item) => ({ checkId: item.checkId, text: item.text, source: sourceView(item.source) })),
    funds: newestFirst(await ctx.store.sourceOfFunds.list(ctx.orgId, { partyId: party.id })).map((row) => ({
      id: row.id,
      kind: row.kind,
      sourceType: row.sourceType,
      description: row.description,
      documents: row.documentPaths.length,
      /* The documents compliance can open (partyDocumentForOfficer), by the hash their stored name states. */
      files: row.documentPaths.flatMap((path) => {
        const sha256 = hashFromUploadPath(ctx.orgId, party.id, path)
        return sha256 === null ? [] : [{ sha256, type: path.slice(path.lastIndexOf('.') + 1) as 'pdf' | 'jpg' | 'png' }]
      }),
      verifiedAt: row.verifiedAt,
      verifiedBy: row.verifiedBy === null ? null : actorView(row.verifiedBy),
      at: row.createdAt,
    })),
    screenings: newestFirst(await ctx.store.screenings.list(ctx.orgId, { partyId: party.id })).map((row) => {
      const byProvider = !ownLists.has(row.listId)
      return {
        id: row.id,
        list: listLabel(pack, row.listId),
        result: row.matches.length > 0 ? ('possible_match' as const) : ('clear' as const),
        matches: row.matches.length,
        listVersionHash: row.listVersionHash,
        at: row.createdAt,
        byProvider,
        simulated: byProvider && ctx.gateways.identity.simulated,
      }
    }),
    matches: await matchSummariesFor(ctx, graph.parties.map((node) => node.id)),
    risk:
      latest === undefined || rating === null
        ? null
        : {
            rating,
            score: latest.score,
            cap: RISK_SCORE_CAP,
            thresholds: { ...RISK_RATING_THRESHOLDS },
            assessedAt: latest.createdAt,
            engineVersion: latest.engineVersion,
            packVersion: latest.packVersion,
            factors: latest.factors.map((factor, index) => ({
              factorId: typeof factor['factorId'] === 'string' ? factor['factorId'] : '',
              weight: factor.weight,
              reason: factor.reason,
              officerOnly: factor['visibility'] === 'officer_only',
              source: storedSourceView(factor['source']),
              evidenceEventHash: factor.evidenceEventId,
              evidence: evidence[index] ?? null,
              country: typeof factor['factorId'] === 'string' && isCountryRiskFactor(pack, factor['factorId']),
            })),
            earlier: assessments.slice(1).map((row) => ({ rating: ratingOf(row.rating), score: row.score, at: row.createdAt })),
            countryList: countryListViewFor(pack),
            reassessment: ratingReassessment(pack, latest, await countryChangesOnRecord(ctx)),
          },
    enhanced: {
      required: rating === 'high',
      rule: proceedRule ? { text: proceedRule.text, source: sourceView(proceedRule.source) } : null,
      measures: pack.requiredChecks[party.kind]
        .filter((check) => check.appliesWhen === 'high_risk_or_pep')
        .map((check) => ({ checkId: check.id, text: check.text, source: sourceView(check.source), done: !missingIds.has(check.id) })),
      recorded: newestFirst(await ctx.store.enhancedChecks.list(ctx.orgId, { subjectId: party.id })).map((row) => ({
        id: row.id,
        measure: row.measure,
        finding: row.finding,
        recordedBy: actorView(row.recordedBy),
        at: row.createdAt,
      })),
    },
    events: events.map((event) => ({ id: event.hash, at: event.at, actor: actorView(event.actor), kind: event.kind, summary: event.summary, hash: event.hash })),
    canDecide: await mayDecide(ctx),
    canPrepare: mayPrepare(ctx),
  }
}
