/**
 * The one provider of the high-risk country list (country pass, 11 December
 * 2026). Every risk assessment (a party, a party on a deal, a dealer's
 * customer, a provider's client) and every call to the report engine reads the
 * list from here, so the two can never disagree about which countries are on
 * it. No rule lives here: the engine decides what the list means.
 *
 * The list is core `aeHighRiskCountryList()`: the three jurisdictions MoET
 * circular MoET/AML/002/2026 names as of 19 June 2026 (CR-035, CR-036), dated
 * and with the circular's address as its source. It is a UAE list, so a pack
 * for another jurisdiction gets none, and the engine says so with a gap.
 *
 * Risk scoring uses it now (open question 12, "until answered"). The reports
 * get it only when `HIGH_RISK_COUNTRY_REPORTS_ON` is true, which it is not
 * (question 12: retrieve the National Committee page before relying on the
 * data for HRC).
 */
import {
  AE_HIGH_RISK_COUNTRIES_CIRCULAR,
  AE_HIGH_RISK_COUNTRIES_LIMITS,
  AE_HIGH_RISK_COUNTRIES_LIMIT_SOURCES,
  aeHighRiskCountryList,
  countryListReassessment,
  countryListStamp,
  hashCanonical,
  isCountryRiskFactor,
  type CountryList,
  type CountryListReassessment,
  type CountryListStamp,
  type PartyKind,
  type ReportContext,
  type RiskAssessmentRow,
  type SectorPack,
  type StoredRiskFactor,
} from '@identlayer/core'
import { HIGH_RISK_COUNTRY_REPORTS_ON } from '../high-risk-country-reports'
import type { StaleRatingEvent } from '../system'
import type { Ctx } from './_ctx'
import { sourceView, type SourceView } from './_console'

/** The list every risk assessment reads, or undefined for a pack outside the UAE. */
export function highRiskCountriesFor(pack: Pick<SectorPack, 'jurisdiction'>): CountryList | undefined {
  return pack.jurisdiction === 'AE' ? aeHighRiskCountryList() : undefined
}

/** The list as the field `assessRisk` takes (`RiskSubject.highRiskCountries`), or nothing outside the UAE. */
export function riskCountries(pack: Pick<SectorPack, 'jurisdiction'>): { highRiskCountries?: CountryList } {
  const list = highRiskCountriesFor(pack)
  return list === undefined ? {} : { highRiskCountries: list }
}

/**
 * The list a new rating is assessed against, as the rating row records it
 * (risk_assessments.country_list), or null outside the UAE (country limits
 * pass).
 */
export function countryListStampFor(pack: Pick<SectorPack, 'jurisdiction'>): CountryListStamp | null {
  return countryListStamp(highRiskCountriesFor(pack))
}

/**
 * Whether a stored rating needs a new assessment because the list changed or
 * it was assessed without one (core countryListReassessment). On read: the
 * stored rating is never rewritten and nothing is re-rated (ground rule 1).
 */
export function ratingReassessment(pack: Pick<SectorPack, 'jurisdiction'>, row: Pick<RiskAssessmentRow, 'countryList'>): CountryListReassessment | null {
  return countryListReassessment(row.countryList ?? null, countryListStampFor(pack))
}

/** A stored rating found on read to need a new assessment, and what it is the rating of. */
export interface StaleRating {
  row: Pick<RiskAssessmentRow, 'id'>
  reason: CountryListReassessment
  subjectType: StaleRatingEvent['subjectType']
  subjectId: string
}

/** The system actor the stale rating event names: nobody decided anything, the list moved past the rating. */
export const STALE_RATING_ACTOR = 'system:country-list'

const STALE_SUMMARY: Record<CountryListReassessment, string> = {
  assessed_without_country_list: 'Rating needs a new assessment: stored before the country list was read',
  country_list_changed: 'Rating needs a new assessment: the country list changed',
}

/**
 * Write the officer-only `risk.reassessment_needed` event once per stale
 * rating (ratings pass, 11 December 2026). The check stays on read (nothing
 * else learns that the list changed: the list ships with the code), so the
 * readers that find stale ratings (the officer queue, the dealer queue and
 * supplier list, the provider's engagement list, the business risk page) hand
 * them here. The event is the system's, not the reader's
 * (SystemPort.recordStaleRating): idempotent under the organisation's lock,
 * keyed by the rating's id and reason, and it never re-rates anyone or blocks
 * anything (ground rule 1). A failure to write is not the reader's problem:
 * the page is still shown, and the next read tries again.
 */
export async function recordStaleRatings(ctx: Ctx, stale: readonly StaleRating[]): Promise<void> {
  for (const item of stale) {
    try {
      await ctx.system.recordStaleRating(ctx.orgId, {
        subjectType: item.subjectType,
        subjectId: item.subjectId,
        actor: STALE_RATING_ACTOR,
        summary: STALE_SUMMARY[item.reason],
        payloadHash: hashCanonical({ riskAssessmentId: item.row.id, reason: item.reason }),
        at: ctx.now.toISOString(),
      })
    } catch {
      /* Held by the platform, or a passing database error: the read goes on; nothing is lost, the next read writes it. */
    }
  }
}

/**
 * What the officer is shown beside a country reason: which list it is, its
 * date, and how many limits it has. The limits' words are in messages/en
 * (console.json `countryList.limit.*`), one per entry of core
 * AE_HIGH_RISK_COUNTRIES_LIMITS (a test holds the two to the same count).
 * Officer-only: built only on officer views.
 */
export interface CountryListView {
  reference: string
  /** The date the circular gives for the lists (CR-035, CR-036). */
  asOf: string
  sourceUrl: string
  /** Question 12: whether this is the list the high-risk country reports follow. */
  openQuestion: 12
  limits: number
  /** The row each limit rests on: the grey list (CR-049), the update cycle (CR-037); the reports' list is open question 12. */
  sources: { greyList: SourceView; changes: SourceView; reports: SourceView }
}

export function countryListViewFor(pack: Pick<SectorPack, 'jurisdiction'>): CountryListView | null {
  if (highRiskCountriesFor(pack) === undefined) return null
  return {
    reference: AE_HIGH_RISK_COUNTRIES_CIRCULAR.reference,
    asOf: AE_HIGH_RISK_COUNTRIES_CIRCULAR.asOf,
    sourceUrl: AE_HIGH_RISK_COUNTRIES_CIRCULAR.document.url,
    openQuestion: 12,
    limits: AE_HIGH_RISK_COUNTRIES_LIMITS.length,
    sources: { greyList: sourceView(AE_HIGH_RISK_COUNTRIES_LIMIT_SOURCES.greyList), changes: sourceView(AE_HIGH_RISK_COUNTRIES_LIMIT_SOURCES.changes), reports: { kind: 'not_confirmed', openQuestion: 12, note: 'Whether the circular list is the one the high-risk country reports follow (the guidance points at the National Committee page, SR-077, not yet retrieved).' } },
  }
}

/**
 * What a risk meter adds about the country list for one stored rating: the
 * list's view when one of the factors shown reads it, and whether the rating
 * needs a new assessment. For officer views only.
 */
export function ratingCountryNotes(
  pack: Pick<SectorPack, 'jurisdiction' | 'riskFactors'>,
  row: Pick<RiskAssessmentRow, 'countryList'>,
  shown: readonly StoredRiskFactor[],
): { countryList: CountryListView | null; reassessment: CountryListReassessment | null } {
  const country = shown.some((factor) => { const id = factor['factorId']; return typeof id === 'string' && isCountryRiskFactor(pack, id) })
  return { countryList: country ? countryListViewFor(pack) : null, reassessment: ratingReassessment(pack, row) }
}

/** A party as the report engine's country check reads it. */
export interface ReportParty {
  id: string
  kind?: PartyKind
  residenceCountry?: string
  nationalityCountry?: string
}

export function reportParty(row: { id: string; kind?: PartyKind; residenceCountry: string | null; nationalityCountry: string | null }): ReportParty {
  return {
    id: row.id,
    ...(row.kind !== undefined ? { kind: row.kind } : {}),
    ...(row.residenceCountry !== null ? { residenceCountry: row.residenceCountry } : {}),
    ...(row.nationalityCountry !== null ? { nationalityCountry: row.nationalityCountry } : {}),
  }
}

/**
 * The context for `requiredReports`: the parties the caller gives (the dealer
 * report reads their kind whatever the switch says) and, only while the switch
 * is on, the same list the risk assessments read. With the switch off the
 * engine gets no list, so no HRC or HRCA is proposed from a country.
 */
export function reportContextFor(pack: Pick<SectorPack, 'jurisdiction'>, parties?: readonly ReportParty[]): ReportContext {
  const list = HIGH_RISK_COUNTRY_REPORTS_ON ? highRiskCountriesFor(pack) : undefined
  return {
    ...(parties !== undefined ? { parties: [...parties] } : {}),
    ...(list !== undefined ? { highRiskCountries: list } : {}),
  }
}

/** The parties on a deal, as the report engine's country check reads them. */
export async function dealReportParties(ctx: Ctx, dealId: string): Promise<ReportParty[]> {
  const parties: ReportParty[] = []
  for (const onDeal of await ctx.store.dealParties.list(ctx.orgId, { dealId })) {
    const row = await ctx.store.parties.get(ctx.orgId, onDeal.partyId)
    if (row !== null) parties.push(reportParty(row))
  }
  return parties
}
