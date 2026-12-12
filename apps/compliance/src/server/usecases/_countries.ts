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
  latestOf,
  partyRatingReassessment,
  type CountryList,
  type CountryListStamp,
  type CountryListReassessment,
  type EventRecord,
  type PartyKind,
  type RatingReassessment,
  type ReportContext,
  type RiskAssessmentRow,
  type SectorPack,
  type Store,
  type StoredRiskFactor,
} from '@identlayer/core'
import { HIGH_RISK_COUNTRY_REPORTS_ON } from '../high-risk-country-reports'
import { STALE_RATING_EVENT, type StaleRatingEvent } from '../system'
import { storeCaller, type Ctx } from './_ctx'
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
export function ratingReassessment(pack: Pick<SectorPack, 'jurisdiction'>, row: Pick<RiskAssessmentRow, 'countryList'> & Partial<Pick<RiskAssessmentRow, 'id'>>, countryChanges?: CountryChangesOnRecord): RatingReassessment | null {
  const listReason = countryListReassessment(row.countryList ?? null, countryListStampFor(pack))
  /* Countries pass: a party rated before one of its countries was set or corrected (core partyRatingReassessment). */
  const caught = row.id !== undefined && countryChanges !== undefined && countryChanges.has(staleRatingKey({ row: { id: row.id }, reason: 'party_country_changed' }, countryListVersionFor(pack)))
  return partyRatingReassessment(listReason, caught)
}

/** The keys of the stale rating events on record (risk.reassessment_needed), read once per view. */
export type CountryChangesOnRecord = ReadonlySet<string>

/**
 * The stale rating events on record, by key (countries pass, 11 December
 * 2026): a country set or corrected after a rating writes one, keyed by that
 * rating's id (recordPartyCountry), so a view tells from the record, not from
 * clocks, which newest ratings a country change caught. Officer-only events:
 * read on officer views only; anyone else reads none, and sees no reason.
 */
export async function countryChangesOnRecord(ctx: Ctx): Promise<CountryChangesOnRecord> {
  const events = (await ctx.store.events.list(storeCaller(ctx), ctx.orgId, { kind: STALE_RATING_EVENT })) as EventRecord[]
  return new Set(events.filter((event) => event.kind === STALE_RATING_EVENT && typeof event.payloadHash === 'string').map((event) => event.payloadHash))
}

/** The list reason alone, for a business risk sign-off, which has no countries of its own. */
export function listReassessment(pack: Pick<SectorPack, 'jurisdiction'>, row: Pick<RiskAssessmentRow, 'countryList'>): CountryListReassessment | null {
  return countryListReassessment(row.countryList ?? null, countryListStampFor(pack))
}

/** A stored rating found to need a new assessment, and what it is the rating of. */
export interface StaleRating {
  row: Pick<RiskAssessmentRow, 'id'>
  reason: RatingReassessment
  subjectType: StaleRatingEvent['subjectType']
  subjectId: string
}

/** The system actor the stale rating event names: nobody decided anything, the list moved past the rating. */
export const STALE_RATING_ACTOR = 'system:country-list'

const STALE_SUMMARY: Record<RatingReassessment, string> = {
  assessed_without_country_list: 'Rating needs a new assessment: stored before the country list was read',
  country_list_changed: 'Rating needs a new assessment: the country list changed',
  party_country_changed: 'Rating needs a new assessment: a country of residence or nationality was set or corrected',
}

/**
 * The version of the list a rating went stale against: the hash of the list
 * the pack reads now (its source, date and countries, the stamp a new rating
 * records), or null outside the UAE (stale pass, 11 December 2026).
 */
export function countryListVersionFor(pack: Pick<SectorPack, 'jurisdiction'>): string | null {
  const stamp = countryListStampFor(pack)
  return stamp === null ? null : hashCanonical(stamp)
}

/**
 * The key of one stale rating event: the rating, the reason and the list
 * version it went stale against (stale pass). Keyed by the rating alone (the
 * ratings pass keyed `{ riskAssessmentId, reason }`), a rating that went
 * stale again when the list moved a second time, for the same reason, got no
 * second event; with the list version in the key it gets one per version.
 */
export function staleRatingKey(item: Pick<StaleRating, 'row' | 'reason'>, listVersion: string | null): string {
  return hashCanonical({ riskAssessmentId: item.row.id, reason: item.reason, listVersion })
}

/**
 * The version of the list in force while the ratings pass's key was written
 * (`{ riskAssessmentId, reason }`, no list version; round 24, until the stale
 * pass's key replaced it in round 25, both 11 December 2026): the hash of the
 * stamp of MoET circular MoET/AML/002/2026 as of 19 June 2026, the only list
 * the code has carried since the country pass (round 23). An event under the
 * old key was written against this version and no other, so for this version
 * it counts as already recorded and the job does not write the same stale
 * rating a second time (shares leftovers pass, 11 December 2026). Under any
 * later version it counts for nothing, as the new key would not either.
 * `ratings-stale-compat.test.ts` holds the value to the list.
 */
export const LEGACY_STALE_KEY_LIST_VERSION = '77022a06dc99d26460f93cb054461e1ffc02011b7e5ddb803180341169210e6f'

/** The ratings pass's key for the same stale rating: the rating and the reason, no list version. */
export function legacyStaleRatingKey(item: Pick<StaleRating, 'row' | 'reason'>): string {
  return hashCanonical({ riskAssessmentId: item.row.id, reason: item.reason })
}

/** The keys that count as this stale rating already on record: the key, and the ratings pass's key while the list is the one it was written against. */
export function staleRatingKeysOnRecord(item: Pick<StaleRating, 'row' | 'reason'>, listVersion: string | null): string[] {
  return listVersion === LEGACY_STALE_KEY_LIST_VERSION ? [legacyStaleRatingKey(item)] : []
}

/** What recordStaleRatings did, by outcome. Counts only. */
export interface StaleRatingCounts {
  recorded: number
  alreadyRecorded: number
  noOfficer: number
  failed: number
}

/**
 * Write the officer-only `risk.reassessment_needed` event once per stale
 * rating and list version. Since the stale pass (11 December 2026) only two
 * paths call this, never a page that is read:
 *  - the daily `ratings` job (jobs/run.ts, `staleRatingsJob`), over every
 *    organisation, as the system;
 *  - an officer's own write that replaces a stale rating (assessing a party,
 *    a dealer's customer or supplier or a provider's client again, signing
 *    off a business risk assessment again), just before the new row, so the
 *    record says the old one went stale even when the job has not run since.
 * Before, the readers wrote it (the officer queue, the dealer queue and
 * supplier list, the provider's engagement list, the business risk page), so
 * an owner who may read the queue but decides nothing made the system write
 * to the record by opening a page. The check itself stays on read: readers
 * still show "Needs a new assessment", and write nothing.
 *
 * The event is the system's, not the caller's (SystemPort.recordStaleRating):
 * idempotent under the organisation's lock, keyed by staleRatingKey, and it
 * never re-rates anyone or blocks anything (ground rule 1). A write that
 * fails is counted and left for the next run; it never stops the caller.
 */
export async function recordStaleRatings(ctx: Ctx, pack: Pick<SectorPack, 'jurisdiction'>, stale: readonly StaleRating[], options: { strict?: boolean } = {}): Promise<StaleRatingCounts> {
  const counts: StaleRatingCounts = { recorded: 0, alreadyRecorded: 0, noOfficer: 0, failed: 0 }
  const listVersion = countryListVersionFor(pack)
  for (const item of stale) {
    try {
      const outcome = await ctx.system.recordStaleRating(ctx.orgId, {
        subjectType: item.subjectType,
        subjectId: item.subjectId,
        actor: STALE_RATING_ACTOR,
        summary: STALE_SUMMARY[item.reason],
        payloadHash: staleRatingKey(item, listVersion),
        alsoRecordedAs: staleRatingKeysOnRecord(item, listVersion),
        at: ctx.now.toISOString(),
      })
      if (outcome === 'recorded') counts.recorded += 1
      else if (outcome === 'already_recorded') counts.alreadyRecorded += 1
      else counts.noOfficer += 1
    } catch (error) {
      /* The officer's own write is one write with the event (strict): a failed event fails it, and nothing of it stays. */
      if (options.strict === true) throw error
      /* Held by the platform, or a passing database error: the job goes on; the next run writes it. */
      counts.failed += 1
    }
  }
  return counts
}

/**
 * Every stale rating of the organisation in hand, as the job reads them: the
 * newest party rating of each party (core latestOf, the rule every reader of
 * the latest rating uses: customers, clients, owners and suppliers are all
 * `party` ratings) and the business risk sign-off in force (`programme`,
 * passed in by the caller, which reads the programme state). Reads the
 * server's own store (the job's; a system context's store masks ratings);
 * writes nothing.
 */
export async function staleRatingsOf(store: Store, orgId: string, pack: Pick<SectorPack, 'jurisdiction'>, signOff: Pick<RiskAssessmentRow, 'id' | 'countryList'> | null): Promise<StaleRating[]> {
  const stale: StaleRating[] = []
  const parties = new Set((await store.parties.list(orgId)).map((party) => party.id))
  const byParty = new Map<string, RiskAssessmentRow[]>()
  for (const row of await store.riskAssessments.list(orgId, { subjectType: 'party' })) byParty.set(row.subjectId, [...(byParty.get(row.subjectId) ?? []), row])
  for (const [partyId, rows] of byParty) {
    if (!parties.has(partyId)) continue
    const row = latestOf(rows)
    if (row === undefined) continue
    const reason = ratingReassessment(pack, row)
    if (reason !== null) stale.push({ row, reason, subjectType: 'party', subjectId: partyId })
  }
  if (signOff !== null) {
    const reason = ratingReassessment(pack, signOff)
    if (reason !== null) stale.push({ row: signOff, reason, subjectType: 'programme', subjectId: signOff.id })
  }
  return stale
}

/**
 * Before an officer's new rating of a party is written: the party's newest
 * rating, if it went stale, goes on the record first (stale pass). Called
 * only from the officer's own write (assessPartyRisk, assessDealerRisk,
 * assessEngagementRisk), after its permission check, inside the same
 * ctx.system.atomically as the new rating (shares leftovers pass, 11 December
 * 2026): the stale event and the new rating commit together or not at all.
 * Before, they were two writes, so a new rating that then failed left the
 * stale event alone on the record, and a stale event that failed was dropped
 * while the new rating replaced the stale one. Strict: a failed event fails
 * the officer's write. With no officer to read as it writes nothing, as the
 * job (deferred_no_officer).
 */
export async function recordStaleBeforeReassessing(ctx: Ctx, pack: Pick<SectorPack, 'jurisdiction'>, partyId: string): Promise<void> {
  const row = latestOf((await ctx.store.riskAssessments.list(ctx.orgId, { subjectType: 'party', subjectId: partyId })).filter((item) => item.subjectType === 'party'))
  if (row === undefined) return
  const reason = ratingReassessment(pack, row)
  if (reason === null) return
  await recordStaleRatings(ctx, pack, [{ row, reason, subjectType: 'party', subjectId: partyId }], { strict: true })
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
  row: Pick<RiskAssessmentRow, 'countryList'> & Partial<Pick<RiskAssessmentRow, 'id'>>,
  shown: readonly StoredRiskFactor[],
  countryChanges?: CountryChangesOnRecord,
): { countryList: CountryListView | null; reassessment: RatingReassessment | null } {
  const country = shown.some((factor) => { const id = factor['factorId']; return typeof id === 'string' && isCountryRiskFactor(pack, id) })
  return { countryList: country ? countryListViewFor(pack) : null, reassessment: ratingReassessment(pack, row, countryChanges) }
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
