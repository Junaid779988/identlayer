// The high-risk country list is never shipped (open question 12). The caller
// supplies it, and a list that does not say where it came from and when is
// not used: country data must be dated and sourced.

import { parseIsoDate } from './businessDays'
import type { CountryList, EngineGap } from './types'

export type CountryListCheck =
  | { usable: true; countries: Set<string> }
  | { usable: false; gap: EngineGap }

export function checkCountryList(list: CountryList | undefined, purpose: string): CountryListCheck {
  if (!list) {
    return {
      usable: false,
      gap: {
        code: 'high_risk_country_list_missing',
        text: `No high-risk country list was supplied, so ${purpose}. Supply a dated list with its source.`,
        openQuestion: 12,
      },
    }
  }
  let dated = true
  try {
    parseIsoDate(list.asOf)
  } catch {
    dated = false
  }
  if (!dated || list.sourceName.trim() === '' || list.sourceUrl.trim() === '') {
    return {
      usable: false,
      gap: {
        code: 'high_risk_country_list_unsourced',
        text: `The high-risk country list supplied has no valid date, source name or source address, so it was not used and ${purpose}. Supply a dated list with its source.`,
        openQuestion: 12,
      },
    }
  }
  return { usable: true, countries: new Set(list.countries.map((code) => code.trim().toUpperCase())) }
}

export function onCountryList(country: string | undefined, countries: Set<string>): boolean {
  return country !== undefined && countries.has(country.trim().toUpperCase())
}
