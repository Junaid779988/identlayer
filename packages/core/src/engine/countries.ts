// The high-risk country list is never shipped (open question 12). The caller
// supplies it, and a list that does not say where it came from and when is
// not used: country data must be dated and sourced.

import { parseIsoDate } from './businessDays'
import type { SectorPack } from '../sectors/types'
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

/**
 * Which high-risk country list a stored rating was assessed against: its
 * source, its date and its countries. Recorded with every assessment (on the
 * officer-only `risk.assessed` event) so a later change of list can be seen.
 * Null when no usable list was supplied.
 */
export interface CountryListStamp {
  sourceName: string
  asOf: string
  /** Upper case, sorted, without repeats. */
  countries: string[]
}

export function countryListStamp(list: CountryList | undefined): CountryListStamp | null {
  const check = checkCountryList(list, 'no stamp was made')
  if (!check.usable || list === undefined) return null
  return { sourceName: list.sourceName, asOf: list.asOf, countries: [...check.countries].sort() }
}

/**
 * Why a stored rating needs a new assessment because of the country list,
 * or null when it does not.
 * - `assessed_without_country_list`: the rating records no list (it was
 *   stored before the list was read, or with none), and a list is held now.
 * - `country_list_changed`: the rating was assessed against another version
 *   of the list (another source, date or set of countries).
 *
 * This only says a new assessment is needed. It never rates anyone: the old
 * rating stays on record until an officer assesses again (ground rule 1).
 */
export type CountryListReassessment = 'assessed_without_country_list' | 'country_list_changed'

export function countryListReassessment(recorded: unknown, current: CountryListStamp | null): CountryListReassessment | null {
  if (current === null) return null
  const stamp = readCountryListStamp(recorded)
  if (stamp === null) return 'assessed_without_country_list'
  const same =
    stamp.sourceName === current.sourceName &&
    stamp.asOf === current.asOf &&
    stamp.countries.length === current.countries.length &&
    stamp.countries.every((code, index) => code === current.countries[index])
  return same ? null : 'country_list_changed'
}

/**
 * Why a stored party rating needs a new assessment: the list reasons above,
 * or `party_country_changed`, a country of the party (residence or
 * nationality, brief 13) set or corrected after the rating was assessed
 * (countries pass, 11 December 2026). The list reason is given first when
 * both hold. Like the list reasons it only says a new assessment is needed:
 * the old rating stays on record until an officer assesses again.
 */
export type RatingReassessment = CountryListReassessment | 'party_country_changed'

/**
 * `countryChangeOnRecord`: the record holds the stale rating event that a
 * country change after this very rating wrote (the app keys it by the
 * rating's id, so a newer rating is never caught by an older change).
 */
export function partyRatingReassessment(listReason: CountryListReassessment | null, countryChangeOnRecord: boolean): RatingReassessment | null {
  if (listReason !== null) return listReason
  return countryChangeOnRecord ? 'party_country_changed' : null
}

/** A stamp as stored in an event payload, or null when the value is not one. */
export function readCountryListStamp(value: unknown): CountryListStamp | null {
  if (typeof value !== 'object' || value === null) return null
  const record = value as Record<string, unknown>
  const { sourceName, asOf, countries } = record
  if (typeof sourceName !== 'string' || typeof asOf !== 'string' || !Array.isArray(countries)) return null
  if (!countries.every((code): code is string => typeof code === 'string')) return null
  return { sourceName, asOf, countries: [...new Set(countries.map((code) => code.trim().toUpperCase()))].sort() }
}

/** True for a pack risk factor that reads the high-risk country list (a party's or a payment's country). */
export function isCountryRiskFactor(pack: Pick<SectorPack, 'riskFactors'>, factorId: string): boolean {
  const kind = pack.riskFactors.find((factor) => factor.id === factorId)?.condition.kind
  return kind === 'party_country_on_high_risk_list' || kind === 'payment_country_on_high_risk_list'
}

/**
 * The shape the database holds `risk_assessments.country_list` to (check
 * `risk_assessments_country_list_shape`,
 * supabase/migrations/20261211170500_risk_country_list.sql): null, or an
 * object whose `sourceName` and `asOf` are strings and whose `countries` is an
 * array. The local store asks the same (ratings pass, 11 December 2026), so a
 * row the database would refuse is refused in local mode too. Like the
 * database it reads only those three keys: what the array holds is not
 * checked there either.
 */
export function countryListShapeOk(value: unknown): boolean {
  if (value === null || value === undefined) return true
  if (typeof value !== 'object' || Array.isArray(value)) return false
  const record = value as Record<string, unknown>
  return typeof record['sourceName'] === 'string' && typeof record['asOf'] === 'string' && Array.isArray(record['countries'])
}

/** A rating row whose `countryList` the database's shape check would refuse. */
export class CountryListShapeError extends Error {
  constructor() {
    super('The country list on a risk assessment must be null or an object with sourceName, asOf and countries')
    this.name = 'CountryListShapeError'
  }
}
