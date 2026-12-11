// High-risk jurisdictions named by MoET circular MoET/AML/002/2026.
//
// This is dated, sourced data, not a rule. Every entry cites the row of
// docs/regulatory/requirements.json that names the jurisdiction. The engine
// does not read this file: evaluateTriggers() and assessRisk() keep taking
// the country list as an input, and the caller decides which list to pass.
//
// Limits, all from the circular itself:
// - It names three jurisdictions only. The grey list (jurisdictions under
//   increased monitoring) is not named: firms are told to take it from the
//   latest FATF publications (CR-034, CR-049). No grey list country is here.
// - The lists change. The circular says to follow the FATF update cycle three
//   times a year (CR-037). Check `asOf` before relying on this data.
// - The circular never mentions the HRC or HRCA report. The guidance says
//   those reports follow the list on the National Committee website (SR-077),
//   which has not been retrieved. Whether the two lists are the same is open
//   question 12.
// - The two-letter codes are ISO 3166-1 alpha-2 codes added by identlayer so
//   that the engine can match on them. The circular prints names only.

import type { CountryList } from '../../engine/types'
import { guidance as g, GUIDANCE_DOCUMENTS } from '../guidance-rows'
import type { GuidanceSource, PackSourceDocument } from '../types'

export type HighRiskCountryCategory =
  /** The FATF calls for countermeasures (the circular's "Black List"). */
  | 'countermeasures'
  /** A high-risk jurisdiction for which the FATF calls for enhanced due diligence, not countermeasures. */
  | 'enhanced_due_diligence'

export interface HighRiskCountry {
  /** ISO 3166-1 alpha-2 code. Added by identlayer: the circular prints the name only. */
  code: string
  /** The name as the circular prints it. */
  name: string
  category: HighRiskCountryCategory
  /** The category in the circular's own terms. */
  categoryText: string
  /** The date the circular gives for the status. */
  asOf: string
  /** The row that names the jurisdiction and its category. */
  source: GuidanceSource
  /** The row that states what a business must do for this category. */
  measures: GuidanceSource
}

/** The circular the data comes from. */
export const AE_HIGH_RISK_COUNTRIES_CIRCULAR: {
  reference: string
  /** The date of issue, from which the circular applies (CR-030). */
  issuedOn: string
  /** The date the circular gives for the lists (CR-035, CR-036). */
  asOf: string
  /** The National Committee resolution the circular rests on (CR-033). */
  basis: string
  document: PackSourceDocument
  issuedSource: GuidanceSource
  basisSource: GuidanceSource
} = {
  reference: 'MoET/AML/002/2026',
  issuedOn: '2026-09-24',
  asOf: '2026-06-19',
  basis: 'National Committee Resolution No. 36 of 2026, dated 19 June 2026',
  document: GUIDANCE_DOCUMENTS['moet-aml-002-2026'],
  issuedSource: g('CR-030'),
  basisSource: g('CR-033'),
}

export const AE_HIGH_RISK_COUNTRIES: readonly HighRiskCountry[] = [
  {
    code: 'KP',
    name: "Democratic People's Republic of Korea (DPRK)",
    category: 'countermeasures',
    categoryText: 'Jurisdiction for which the FATF calls for countermeasures (Black List)',
    asOf: '2026-06-19',
    source: g('CR-035'),
    measures: g('CR-042'),
  },
  {
    code: 'IR',
    name: 'Islamic Republic of Iran',
    category: 'countermeasures',
    categoryText: 'Jurisdiction for which the FATF calls for countermeasures (Black List)',
    asOf: '2026-06-19',
    source: g('CR-035'),
    measures: g('CR-042'),
  },
  {
    code: 'MM',
    name: 'Republic of the Union of Myanmar',
    category: 'enhanced_due_diligence',
    categoryText:
      'High-risk jurisdiction for which the FATF calls for enhanced due diligence proportionate to the risks, rather than countermeasures',
    asOf: '2026-06-19',
    source: g('CR-036'),
    measures: g('CR-047'),
  },
]

/** What the data does not cover. Shown to the officer beside any result that used it. */
export const AE_HIGH_RISK_COUNTRIES_LIMITS: readonly string[] = [
  'The circular names no jurisdiction under increased monitoring (the grey list). It tells businesses to take that list from the latest FATF publications.',
  'The lists change up to three times a year. This data is as of 19 June 2026.',
  'The circular does not mention the high-risk country reports. Whether its list is the one those reports follow is not confirmed (open question 12).',
]

/**
 * The rows the first two limits rest on, shown beside them (country limits
 * pass): the grey list is to be taken from the FATF (CR-049; CR-034 says to
 * rely on the latest FATF publications) and the update cycle (CR-037). The
 * third limit has no row: it is open question 12.
 */
export const AE_HIGH_RISK_COUNTRIES_LIMIT_SOURCES: { greyList: GuidanceSource; changes: GuidanceSource } = {
  greyList: g('CR-049'),
  changes: g('CR-037'),
}

/**
 * The three jurisdictions as a list the engine accepts. The caller passes it
 * to evaluateTriggers() or assessRisk(); the engine never loads it itself.
 */
export function aeHighRiskCountryList(): CountryList {
  return {
    countries: AE_HIGH_RISK_COUNTRIES.map((country) => country.code),
    asOf: AE_HIGH_RISK_COUNTRIES_CIRCULAR.asOf,
    sourceName: `MoET circular ${AE_HIGH_RISK_COUNTRIES_CIRCULAR.reference}`,
    sourceUrl: AE_HIGH_RISK_COUNTRIES_CIRCULAR.document.url,
  }
}
