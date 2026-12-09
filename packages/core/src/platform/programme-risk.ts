/**
 * The business-wide risk assessment (the BRA): what the sources ask it to
 * cover, how an officer's ratings combine, what must be filled in before it
 * can be signed off, how one version differs from another, and suggestions
 * drawn from the organisation's own records.
 *
 * Pure functions. The software suggests; the officer sets every rating and a
 * named officer signs the assessment off. Where a source gives no method (the
 * likelihood and impact matrix, how controls lower a rating), the method here
 * is ours and says so: the Guidelines leave the methodology to the business
 * (DG-156) and ask that overrides be explained.
 */
import type { GuidanceSource } from '../sectors/types'
import { programmeSource as s } from './programme-rows'

export * from './programme-matrix'
import { BRA_DIMENSION_IDS, type BraContent, type BraDimensionId, type RiskLevel } from './programme-matrix'

/* What the assessment must cover ---------------------------------------- */

export interface BraDimensionRule {
  id: BraDimensionId
  /** The rows that name this risk factor. The first is the strongest instrument. */
  sources: GuidanceSource[]
}

/**
 * The risk factors the sources name. The Executive Regulations list
 * customers, countries and geography, products, services, transactions and
 * delivery channels (ER-022); the Guidelines the same (DG-144); the real
 * estate guidance adds source of funds, the nature of transactions and the
 * entity's own business model (RE-011, RE-035). Proliferation financing risk
 * is recommended to be scored apart (DG-009, RE-004). New products, practices
 * and technologies are assessed before launch (ER-097, DG-166).
 */
export const BRA_DIMENSIONS: readonly BraDimensionRule[] = [
  { id: 'customers', sources: [s('ER-022'), s('DG-144'), s('RE-011'), s('RE-035')] },
  { id: 'countries', sources: [s('ER-022'), s('DG-144'), s('RE-011'), s('CR-039'), s('CR-050')] },
  { id: 'products_services', sources: [s('ER-022'), s('DG-144')] },
  { id: 'transactions', sources: [s('ER-022'), s('DG-144'), s('RE-011'), s('RE-035')] },
  { id: 'delivery_channels', sources: [s('ER-022'), s('DG-144'), s('RE-035')] },
  { id: 'proliferation_financing', sources: [s('DG-009'), s('RE-004')] },
  { id: 'new_technologies', sources: [s('ER-097'), s('DG-166')] },
]

/** The duties behind the assessment as a whole, shown at the top of the builder. */
export const BRA_RULES = {
  duty: [s('FL-049'), s('FL-050'), s('ER-021'), s('ER-023'), s('RE-010')],
  likelihoodAndImpact: s('DG-154'),
  methodology: [s('DG-156'), s('DG-157')],
  appetite: [s('DG-127'), s('DG-151')],
  nationalAssessment: [s('ER-021'), s('DG-072'), s('RE-038')],
  controls: [s('DG-073'), s('DG-151')],
  seniorManagement: [s('DG-158'), s('DG-076')],
  review: [s('DG-152'), s('DG-159'), s('ER-023')],
} as const

/**
 * How often to review. The Guidelines say a business "should consider
 * performing the BRA at least annually" (DG-152). That is the only interval in
 * the sources, and it is a "should consider", so it is offered as the
 * suggested review date and the officer chooses.
 */
export const BRA_SUGGESTED_REVIEW_MONTHS = 12

/* Versions -------------------------------------------------------------- */

/** One saved state of the assessment. Every save is a new revision; nothing is changed in place. */
export interface BraRevision {
  id: string
  /** The version this revision drafts. Version 1 is the first assessment; a revision after a sign-off drafts the next. */
  version: number
  content: BraContent
  savedBy: string
  savedAt: string
}

export interface SeniorManagementApproval {
  /** The person in senior management who certified or approved it, as the officer recorded them. */
  name: string
  role: string
  /** `YYYY-MM-DD`. */
  approvedOn: string
}

export interface BraSignOff {
  id: string
  revisionId: string
  version: number
  signedBy: string
  signedAt: string
  /** `YYYY-MM-DD`. The officer's chosen review date. */
  reviewDue: string
  /** DG-158 asks senior management to certify the assessment. Null when not recorded. */
  seniorManagement: SeniorManagementApproval | null
}

export interface BraVersion {
  version: number
  /** The revision that was signed off, or the latest draft revision of an unsigned version. */
  revision: BraRevision
  signOff: BraSignOff | null
  /** How many times this version was saved before sign-off. */
  saves: number
}

export type ReviewState = 'not_signed' | 'current' | 'due_soon' | 'overdue'

export interface BraState {
  /** Every version, oldest first. Only the last can be unsigned. */
  versions: BraVersion[]
  /** The latest signed version, or null before the first sign-off. */
  current: BraVersion | null
  /** The version being drafted, or null when the latest version is signed. */
  draft: BraVersion | null
  /** The version number the next save drafts. */
  nextDraftVersion: number
  review: ReviewState
  /** Days until the review date, negative when it has passed. Null before the first sign-off. */
  daysToReview: number | null
}

/** Days within which a review date reads "due soon". Our choice for the display, not a rule. */
export const REVIEW_DUE_SOON_DAYS = 30

/** Whole days from `from` to `to`, both `YYYY-MM-DD`. */
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000)
}

export function reviewState(reviewDue: string | null, today: string): ReviewState {
  if (reviewDue === null) return 'not_signed'
  const days = daysBetween(today, reviewDue)
  if (days < 0) return 'overdue'
  if (days <= REVIEW_DUE_SOON_DAYS) return 'due_soon'
  return 'current'
}

/** `YYYY-MM-DD` plus whole months, held to the last day of a shorter month. */
export function addMonths(day: string, months: number): string {
  const [y, m, d] = day.split('-').map(Number) as [number, number, number]
  const total = y * 12 + (m - 1) + months
  const year = Math.floor(total / 12)
  const month = (total % 12) + 1
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate()
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(Math.min(d, last)).padStart(2, '0')}`
}

/** Revisions and sign-offs, in any order, as versions. A sign-off for a revision that is not there is ignored. */
export function braState(revisions: readonly BraRevision[], signOffs: readonly BraSignOff[], today: string): BraState {
  /* Stable: two records of the same instant keep the order they were given in, which is the order they were appended. */
  const byTime = <T extends { savedAt?: string; signedAt?: string }>(a: T, b: T) => (a.savedAt ?? a.signedAt ?? '').localeCompare(b.savedAt ?? b.signedAt ?? '')
  const sortedRevisions = [...revisions].sort(byTime)
  const revisionIds = new Set(sortedRevisions.map((revision) => revision.id))
  const signedByVersion = new Map<number, BraSignOff>()
  for (const signOff of [...signOffs].sort(byTime)) {
    if (!revisionIds.has(signOff.revisionId) || signedByVersion.has(signOff.version)) continue
    signedByVersion.set(signOff.version, signOff)
  }
  const numbers = [...new Set(sortedRevisions.map((revision) => revision.version))].sort((a, b) => a - b)
  const versions: BraVersion[] = numbers.map((version) => {
    const own = sortedRevisions.filter((revision) => revision.version === version)
    const signOff = signedByVersion.get(version) ?? null
    const revision = (signOff ? own.find((item) => item.id === signOff.revisionId) : own[own.length - 1]) as BraRevision
    return { version, revision, signOff, saves: own.length }
  })
  const signed = versions.filter((version) => version.signOff !== null)
  const current = signed[signed.length - 1] ?? null
  const last = versions[versions.length - 1] ?? null
  const draft = last !== null && last.signOff === null ? last : null
  const reviewDue = current?.signOff?.reviewDue ?? null
  return {
    versions,
    current,
    draft,
    nextDraftVersion: draft !== null ? draft.version : (current?.version ?? 0) + 1,
    review: reviewState(reviewDue, today),
    daysToReview: reviewDue === null ? null : daysBetween(today, reviewDue),
  }
}

/* Differences ----------------------------------------------------------- */

export type BraField =
  | 'methodology'
  | 'appetite'
  | 'nationalAssessment'
  | 'overall'
  | 'overallRationale'
  | 'likelihood'
  | 'impact'
  | 'evidence'
  | 'controls'
  | 'controlStrength'
  | 'residual'
  | 'rationale'

export interface BraChange {
  /** Null for a field of the whole assessment. */
  dimension: BraDimensionId | null
  field: BraField
  before: string | null
  after: string | null
}

const TOP_FIELDS = ['methodology', 'appetite', 'nationalAssessment', 'overall', 'overallRationale'] as const
const DIMENSION_FIELDS = ['likelihood', 'impact', 'evidence', 'controls', 'controlStrength', 'residual', 'rationale'] as const

function norm(value: string | null): string | null {
  if (value === null) return null
  const trimmed = value.trim()
  return trimmed === '' ? null : trimmed
}

/** Every field that differs between two versions, in the order the builder shows them. */
export function diffBra(before: BraContent, after: BraContent): BraChange[] {
  const changes: BraChange[] = []
  for (const field of TOP_FIELDS) {
    const a = norm(before[field])
    const b = norm(after[field])
    if (a !== b) changes.push({ dimension: null, field, before: a, after: b })
  }
  for (const id of BRA_DIMENSION_IDS) {
    for (const field of DIMENSION_FIELDS) {
      const a = norm(before.dimensions[id][field])
      const b = norm(after.dimensions[id][field])
      if (a !== b) changes.push({ dimension: id, field, before: a, after: b })
    }
  }
  return changes
}

/* Suggestions from the organisation's own records ----------------------- */

/** What the builder reads from the organisation's records. Counts only, no names. */
export interface BraRecordFacts {
  deals: number
  dealsWithCash: number
  dealsWithVirtualAssets: number
  dealsWithThirdPartyPayer: number
  customers: number
  companyCustomers: number
  /** Customers who live in or hold the nationality of a jurisdiction on the dated high-risk list. */
  customersFromHighRiskCountries: number
  /** The jurisdictions those customers are linked to, as two-letter codes. */
  highRiskCountriesSeen: string[]
  /** Where the high-risk list comes from, for the citation under the suggestion. */
  highRiskListAsOf: string
}

export interface BraRecordsInput {
  deals: ReadonlyArray<{ id: string }>
  payments: ReadonlyArray<{ dealId: string; method: string; thirdPartyPayer: boolean; virtualAssetConversion: string }>
  dealParties: ReadonlyArray<{ dealId: string; partyId: string }>
  parties: ReadonlyArray<{ id: string; kind: string; residenceCountry: string | null; nationalityCountry: string | null }>
  highRiskCountries: readonly string[]
  highRiskListAsOf: string
}

/**
 * Counts from the organisation's deals, payments and customers. A customer
 * is a party on a deal, on either side. The counts are evidence the officer
 * may use; they set no rating, because no source gives a threshold.
 */
export function braRecordFacts(input: BraRecordsInput): BraRecordFacts {
  const dealIds = new Set(input.deals.map((deal) => deal.id))
  const payments = input.payments.filter((payment) => dealIds.has(payment.dealId))
  const withCash = new Set(payments.filter((payment) => payment.method === 'cash').map((payment) => payment.dealId))
  const withVirtual = new Set(payments.filter((payment) => payment.method === 'virtual_asset' || payment.virtualAssetConversion !== 'none').map((payment) => payment.dealId))
  const withThird = new Set(payments.filter((payment) => payment.thirdPartyPayer).map((payment) => payment.dealId))
  const customerIds = new Set(input.dealParties.filter((row) => dealIds.has(row.dealId)).map((row) => row.partyId))
  const customers = input.parties.filter((party) => customerIds.has(party.id))
  const highRisk = new Set(input.highRiskCountries.map((code) => code.toUpperCase()))
  const seen = new Set<string>()
  let fromHighRisk = 0
  for (const party of customers) {
    const linked = [party.residenceCountry, party.nationalityCountry].filter((code): code is string => code !== null && highRisk.has(code.toUpperCase()))
    if (linked.length > 0) fromHighRisk += 1
    for (const code of linked) seen.add(code.toUpperCase())
  }
  return {
    deals: dealIds.size,
    dealsWithCash: withCash.size,
    dealsWithVirtualAssets: withVirtual.size,
    dealsWithThirdPartyPayer: withThird.size,
    customers: customers.length,
    companyCustomers: customers.filter((party) => party.kind === 'company' || party.kind === 'legal_arrangement').length,
    customersFromHighRiskCountries: fromHighRisk,
    highRiskCountriesSeen: [...seen].sort(),
    highRiskListAsOf: input.highRiskListAsOf,
  }
}

export type BraSuggestion =
  | { dimension: 'transactions'; kind: 'cash'; count: number; total: number }
  | { dimension: 'transactions'; kind: 'virtual_assets'; count: number; total: number }
  | { dimension: 'transactions'; kind: 'third_party_payer'; count: number; total: number }
  | { dimension: 'customers'; kind: 'company_customers'; count: number; total: number }
  | { dimension: 'countries'; kind: 'high_risk_countries'; count: number; total: number; countries: string[]; asOf: string }

/** The facts as suggestions per dimension. Nothing when there are no deals to count. */
export function braSuggestions(facts: BraRecordFacts): BraSuggestion[] {
  if (facts.deals === 0) return []
  const out: BraSuggestion[] = [
    { dimension: 'customers', kind: 'company_customers', count: facts.companyCustomers, total: facts.customers },
    {
      dimension: 'countries',
      kind: 'high_risk_countries',
      count: facts.customersFromHighRiskCountries,
      total: facts.customers,
      countries: facts.highRiskCountriesSeen,
      asOf: facts.highRiskListAsOf,
    },
    { dimension: 'transactions', kind: 'cash', count: facts.dealsWithCash, total: facts.deals },
    { dimension: 'transactions', kind: 'virtual_assets', count: facts.dealsWithVirtualAssets, total: facts.deals },
    { dimension: 'transactions', kind: 'third_party_payer', count: facts.dealsWithThirdPartyPayer, total: facts.deals },
  ]
  return out.filter((item) => item.total > 0)
}

/** A share as a whole percentage, for "3 of 12 deals (25%)". */
export function sharePercent(count: number, total: number): number {
  return total === 0 ? 0 : Math.round((count / total) * 100)
}
