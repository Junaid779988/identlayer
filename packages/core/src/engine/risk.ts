// assessRisk: a score, a rating and the reasons, from the pack's risk factors.
// The result is a recommendation for the officer. It decides nothing.

import type { RiskCondition, RiskFactor, RiskRating, RuleSource, SectorPack } from '../sectors/types'
import { assertBuilt } from './guard'
import { traceOwnership } from './ownership'
import type { OwnershipTrace } from './ownership'
import type { CountryList, EngineGap, EvidenceRef, PartyGraph, PaymentInput, SanctionsMatchDecision } from './types'
import { PARTY_KINDS } from '../sectors/types'
import type { ObservationCode } from '../sectors/types'
import { checkCountryList, onCountryList } from './countries'

export const RISK_ENGINE_VERSION = '0.1.0'

/** The score is the sum of the weights of the factors that apply, capped here. */
export const RISK_SCORE_CAP = 100

/**
 * Rating thresholds on the capped score.
 *
 *   0 to 29    low
 *   30 to 59   medium
 *   60 to 100  high
 *
 * Like the weights, these are identlayer defaults. The guidance gives high,
 * medium and low as an example of risk categories, in its section on the
 * business-wide assessment (DG-154), and gives no cut-off points. A brokerage's senior management must approve the methodology it
 * relies on (DG-175). A factor can also set a minimum rating, where the
 * guidance requires enhanced checks whatever the score.
 */
export const RISK_RATING_THRESHOLDS = { medium: 30, high: 60 } as const

const RATING_ORDER: Record<RiskRating, number> = { low: 0, medium: 1, high: 2 }

export function ratingForScore(score: number): RiskRating {
  if (score >= RISK_RATING_THRESHOLDS.high) return 'high'
  if (score >= RISK_RATING_THRESHOLDS.medium) return 'medium'
  return 'low'
}

/** A fact a person recorded, such as "the price does not fit the buyer's profile". */
export interface RiskObservation {
  code: ObservationCode
  evidenceRefs: EvidenceRef[]
}

export interface RecordedRedFlag {
  /** Id of the red flag in the pack. */
  flagId: string
  evidenceRefs: EvidenceRef[]
}

export interface RiskSubject {
  subjectType: 'party' | 'deal'
  subjectId: string
  /** The party itself, or every party on the deal, each with the people behind it. */
  parties: PartyGraph[]
  payments?: PaymentInput[]
  observations?: RiskObservation[]
  redFlags?: RecordedRedFlag[]
  sanctionsDecisions?: SanctionsMatchDecision[]
  /** Set when a suspicion about the subject has been reported. Officer-only. */
  suspicionReported?: { evidenceRefs: EvidenceRef[] }
  /** A dated, sourced list. Without it the country factors are skipped and a gap is returned. */
  highRiskCountries?: CountryList
}

export interface RiskReason {
  factorId: string
  weight: number
  /** Plain English, from the pack. */
  reason: string
  evidenceRefs: EvidenceRef[]
  /**
   * The one record the reason rests on, read from evidenceRefs, or null when
   * the facts behind it name no single record (several payments, several
   * people, or only a recorded observation). A null sends the reader to the
   * factor itself, never to a record chosen at random.
   */
  evidence: RiskEvidence | null
  /** 'officer_only' reasons must never reach agents, buyers, sellers or developers. */
  visibility: 'all' | 'officer_only'
  source: RuleSource
}

/**
 * What kind of record an evidence reference points at. Each comes from the
 * reference prefixes `evaluate` writes from the subject's own facts:
 *
 *   payment:<id>         a payment (payment method, third-party payer, virtual asset, country of origin)
 *   match_decision:<id>  a screening match and the officer's call on it, if any
 *   party:<id>           what a party answered about itself (residence, nationality, incorporation, channel, PEP)
 *   link:<id>            an ownership link (a nominee)
 *   record:<id>          a recorded entry, such as a red flag an officer noted on an engagement
 *   report:<id>          a suspicion report (officer-only)
 *   event:<id> or a bare id with no prefix: an event on the record (evidence an observation pointed at)
 *
 * `observation:<code>`, `red_flag:<id>`, `suspicion_reported` and `deal:<id>`
 * name the fact or its context, not a record, so they never count.
 */
export type RiskEvidenceKind = 'payment' | 'screening' | 'answer' | 'ownership' | 'record' | 'report' | 'event'

export interface RiskEvidence {
  kind: RiskEvidenceKind
  /** The record's id, the reference without its prefix. */
  id: string
  /** The reference as the engine wrote it. */
  ref: EvidenceRef
}

const EVIDENCE_PREFIXES: Record<string, RiskEvidenceKind> = {
  payment: 'payment',
  match_decision: 'screening',
  party: 'answer',
  link: 'ownership',
  record: 'record',
  report: 'report',
  event: 'event',
}
const LABEL_PREFIXES = new Set(['observation', 'red_flag', 'deal'])
const LABELS = new Set(['suspicion_reported'])

/**
 * The single record behind a reason, from its evidence references only.
 *
 * Returns null when the references name no record, or more than one, or a
 * record of a kind this function does not know: the caller then links to the
 * factor row and says so. Nothing is guessed.
 */
export function riskEvidenceOf(evidenceRefs: readonly EvidenceRef[]): RiskEvidence | null {
  const pieces = new Map<EvidenceRef, RiskEvidence | null>()
  for (const ref of evidenceRefs) {
    if (LABELS.has(ref)) continue
    const colon = ref.indexOf(':')
    if (colon === -1) {
      if (ref.length > 0) pieces.set(ref, { kind: 'event', id: ref, ref })
      continue
    }
    const prefix = ref.slice(0, colon)
    if (LABEL_PREFIXES.has(prefix)) continue
    const kind = EVIDENCE_PREFIXES[prefix]
    const id = ref.slice(colon + 1)
    pieces.set(ref, kind === undefined || id.length === 0 ? null : { kind, id, ref })
  }
  if (pieces.size !== 1) return null
  return [...pieces.values()][0] ?? null
}

export interface AppliedFloor {
  factorId: string
  rating: RiskRating
  text: string
  /** The visibility of the factor that set the floor. */
  visibility: 'all' | 'officer_only'
  source: RuleSource
}

export interface RiskAssessment {
  subjectType: 'party' | 'deal'
  subjectId: string
  /** Sum of the weights of the reasons, capped at RISK_SCORE_CAP. */
  score: number
  rating: RiskRating
  /** The rating the score alone gives, before any minimum rating. */
  ratingFromScore: RiskRating
  /** Sorted by weight, heaviest first. */
  reasons: RiskReason[]
  /** Minimum ratings that applied. */
  floors: AppliedFloor[]
  gaps: EngineGap[]
  packId: string
  packVersion: string
  engineVersion: string
}

interface Facts {
  subject: RiskSubject
  traces: Map<string, OwnershipTrace>
  countries: Set<string> | null
  /** Set when a condition needed the country list and no usable one was supplied. */
  countryListNeeded: boolean
}

function unique(refs: EvidenceRef[]): EvidenceRef[] {
  return [...new Set(refs)]
}

/** Returns the evidence when the condition holds, or null when it does not. */
function evaluate(condition: RiskCondition, facts: Facts): EvidenceRef[] | null {
  const { subject } = facts
  const payments = subject.payments ?? []
  const allParties = subject.parties.flatMap((graph) => graph.parties)
  const roots = subject.parties.flatMap((graph) => graph.parties.filter((party) => party.id === graph.rootId))
  const hit = (refs: EvidenceRef[]): EvidenceRef[] | null => (refs.length > 0 ? unique(refs) : null)

  switch (condition.kind) {
    case 'observation': {
      const matches = (subject.observations ?? []).filter((observation) => observation.code === condition.code)
      if (matches.length === 0) return null
      return unique([`observation:${condition.code}`, ...matches.flatMap((observation) => observation.evidenceRefs)])
    }
    case 'pep':
      return hit(
        allParties
          .filter((party) => party.pep !== undefined && condition.categories.includes(party.pep.category))
          .flatMap((party) => [`party:${party.id}`, ...(party.pep?.evidenceRefs ?? [])]),
      )
    case 'foreign_legal_person':
      return hit(
        roots
          .filter(
            (party) =>
              party.kind !== 'individual' &&
              party.incorporationCountry !== undefined &&
              party.incorporationCountry.toUpperCase() !== condition.homeCountry,
          )
          .map((party) => `party:${party.id}`),
      )
    case 'non_resident':
      return hit(
        roots
          .filter(
            (party) =>
              party.kind === 'individual' &&
              party.residenceCountry !== undefined &&
              party.residenceCountry.toUpperCase() !== condition.homeCountry,
          )
          .map((party) => `party:${party.id}`),
      )
    case 'ownership_layers_at_least':
      return hit(
        subject.parties
          .filter((graph) => (facts.traces.get(graph.rootId)?.layers ?? 0) >= condition.layers)
          .map((graph) => `party:${graph.rootId}`),
      )
    case 'nominee_in_ownership':
      return hit(
        subject.parties.flatMap((graph) => graph.links.filter((link) => link.isNominee === true).map((link) => `link:${link.id}`)),
      )
    case 'party_country_on_high_risk_list': {
      const countries = facts.countries
      if (!countries) {
        facts.countryListNeeded = true
        return null
      }
      const listed = (code: string | undefined): boolean => onCountryList(code, countries)
      return hit(
        allParties
          .filter(
            (party) => listed(party.residenceCountry) || listed(party.nationalityCountry) || listed(party.incorporationCountry),
          )
          .map((party) => `party:${party.id}`),
      )
    }
    case 'payment_country_on_high_risk_list': {
      const countries = facts.countries
      if (!countries) {
        facts.countryListNeeded = true
        return null
      }
      return hit(
        payments
          .filter((payment) => onCountryList(payment.originCountry, countries))
          .map((payment) => `payment:${payment.id}`),
      )
    }
    case 'payment_method':
      return hit(payments.filter((payment) => payment.method === condition.method).map((payment) => `payment:${payment.id}`))
    case 'third_party_payer':
      return hit(payments.filter((payment) => payment.thirdPartyPayer === true).map((payment) => `payment:${payment.id}`))
    case 'virtual_asset_involved':
      return hit(
        payments
          .filter(
            (payment) =>
              payment.method === 'virtual_asset' ||
              (payment.virtualAssetConversion !== undefined && payment.virtualAssetConversion !== 'none'),
          )
          .map((payment) => `payment:${payment.id}`),
      )
    case 'non_face_to_face':
      return hit(
        allParties.filter((party) => party.onboardingChannel === 'non_face_to_face').map((party) => `party:${party.id}`),
      )
    case 'partial_sanctions_match':
      return hit(
        (subject.sanctionsDecisions ?? [])
          .filter((decision) => decision.decision === 'partial' || decision.decision === 'undecided')
          .map((decision) => `match_decision:${decision.id}`),
      )
    case 'red_flags_recorded': {
      const recorded = subject.redFlags ?? []
      if (recorded.length < condition.atLeast) return null
      return unique(recorded.flatMap((flag) => [`red_flag:${flag.flagId}`, ...flag.evidenceRefs]))
    }
    case 'suspicion_reported':
      return subject.suspicionReported ? unique(['suspicion_reported', ...subject.suspicionReported.evidenceRefs]) : null
    case 'any_of': {
      const refs: EvidenceRef[] = []
      let met = false
      for (const inner of condition.conditions) {
        const result = evaluate(inner, facts)
        if (result) {
          met = true
          refs.push(...result)
        }
      }
      return met ? unique(refs) : null
    }
  }
}

/**
 * The beneficial ownership threshold, from the pack only. The engine holds no
 * figure of its own. With no threshold in the pack nobody is classed as an
 * owner by percentage (100 can only be met by a sole owner); layers and
 * nominees are still traced.
 */
function ownershipThreshold(pack: SectorPack): number {
  for (const kind of PARTY_KINDS) {
    for (const check of pack.requiredChecks[kind]) {
      if (check.spec.kind === 'beneficial_ownership') return check.spec.thresholdPercent
    }
  }
  return 100
}

/**
 * Scores a party or a deal against the pack's risk factors.
 *
 * Each factor that applies adds its weight and gives its reason with
 * references to the evidence. The score is capped at 100. The rating comes
 * from RISK_RATING_THRESHOLDS, raised to any minimum rating a factor sets.
 */
export function assessRisk(subject: RiskSubject, pack: SectorPack): RiskAssessment {
  assertBuilt(pack)
  const threshold = ownershipThreshold(pack)
  const traces = new Map<string, OwnershipTrace>()
  for (const graph of subject.parties) traces.set(graph.rootId, traceOwnership(graph, threshold))

  const countryList = checkCountryList(subject.highRiskCountries, 'the country risk factors were not assessed')
  const facts: Facts = {
    subject,
    traces,
    countries: countryList.usable ? countryList.countries : null,
    countryListNeeded: false,
  }

  const reasons: RiskReason[] = []
  const floors: AppliedFloor[] = []
  for (const factor of pack.riskFactors) {
    const evidenceRefs = evaluate(factor.condition, facts)
    if (!evidenceRefs) continue
    reasons.push(toReason(factor, evidenceRefs))
    if (factor.minimumRating) {
      floors.push({
        factorId: factor.id,
        rating: factor.minimumRating.rating,
        text: factor.minimumRating.text,
        visibility: factor.visibility,
        source: factor.minimumRating.source,
      })
    }
  }
  reasons.sort((a, b) => b.weight - a.weight || compareIds(a.factorId, b.factorId))

  const { score, ratingFromScore, rating } = rate(reasons, floors)

  const gaps: EngineGap[] = []
  if (facts.countryListNeeded && !countryList.usable) gaps.push(countryList.gap)

  return {
    subjectType: subject.subjectType,
    subjectId: subject.subjectId,
    score,
    rating,
    ratingFromScore,
    reasons,
    floors,
    gaps,
    packId: pack.id,
    packVersion: pack.version,
    engineVersion: RISK_ENGINE_VERSION,
  }
}

/** Plain code-unit order, so the result does not depend on the machine's locale. */
function compareIds(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0
}

function rate(
  reasons: RiskReason[],
  floors: AppliedFloor[],
): { score: number; ratingFromScore: RiskRating; rating: RiskRating } {
  const score = Math.min(RISK_SCORE_CAP, reasons.reduce((sum, reason) => sum + reason.weight, 0))
  const ratingFromScore = ratingForScore(score)
  let rating = ratingFromScore
  for (const floor of floors) {
    if (RATING_ORDER[floor.rating] > RATING_ORDER[rating]) rating = floor.rating
  }
  return { score, ratingFromScore, rating }
}

function toReason(factor: RiskFactor, evidenceRefs: EvidenceRef[]): RiskReason {
  return {
    factorId: factor.id,
    weight: factor.weight,
    reason: factor.reason,
    evidenceRefs,
    evidence: riskEvidenceOf(evidenceRefs),
    visibility: factor.visibility,
    source: factor.source,
  }
}

/** The reasons safe to show outside the officer's view. Drops anything that would reveal a report. */
export function reasonsVisibleToAll(assessment: RiskAssessment): RiskReason[] {
  return assessment.reasons.filter((reason) => reason.visibility === 'all')
}

/**
 * The assessment as it may be shown outside the officer's view.
 *
 * Dropping the officer-only reasons is not enough: the score, the rating and
 * the minimum ratings would still give the report away, because a score that
 * the visible reasons cannot explain says that something is hidden. This view
 * drops the officer-only reasons and floors and works the score and the
 * rating out again from what is left. Agents, buyers, sellers and developers
 * must only ever be given this view, never the full assessment.
 *
 * The rating here can be lower than the officer's. Decisions rest on the full
 * assessment, which only an officer sees.
 */
export function assessmentVisibleToAll(assessment: RiskAssessment): RiskAssessment {
  const reasons = assessment.reasons.filter((reason) => reason.visibility === 'all')
  const floors = assessment.floors.filter((floor) => floor.visibility === 'all')
  return { ...assessment, reasons, floors, ...rate(reasons, floors) }
}
