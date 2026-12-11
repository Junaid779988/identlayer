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
import { aeHighRiskCountryList, type CountryList, type PartyKind, type ReportContext, type SectorPack } from '@identlayer/core'
import { HIGH_RISK_COUNTRY_REPORTS_ON } from '../high-risk-country-reports'
import type { Ctx } from './_ctx'

/** The list every risk assessment reads, or undefined for a pack outside the UAE. */
export function highRiskCountriesFor(pack: Pick<SectorPack, 'jurisdiction'>): CountryList | undefined {
  return pack.jurisdiction === 'AE' ? aeHighRiskCountryList() : undefined
}

/** The list as the field `assessRisk` takes (`RiskSubject.highRiskCountries`), or nothing outside the UAE. */
export function riskCountries(pack: Pick<SectorPack, 'jurisdiction'>): { highRiskCountries?: CountryList } {
  const list = highRiskCountriesFor(pack)
  return list === undefined ? {} : { highRiskCountries: list }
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
