/**
 * A party's countries set or corrected after the party was recorded
 * (countries pass, 11 December 2026). Pure: the use case
 * (apps/compliance recordPartyCountry) reads the row, asks this what changed,
 * writes the row and one event, append-only, whose summary keeps the earlier
 * value.
 *
 * Which countries a party has: a person has a country of residence and a
 * nationality; a company and a trust or similar arrangement have a country of
 * residence only, which stands in for the country of registration until open
 * question 377 is answered (the Sumsub pass). Brief 13 names "residence or
 * nationality in high-risk or increased-monitoring jurisdictions" as a risk
 * factor, so a change to either can change the rating.
 */
import { assignedCountryCode } from './iso3166'

export type PartyCountryField = 'residenceCountry' | 'nationalityCountry'

export interface PartyCountries {
  residenceCountry: string | null
  nationalityCountry: string | null
}

export interface PartyCountryChange {
  field: PartyCountryField
  from: string | null
  to: string | null
}

/** The event kind of a country set or corrected on a party already recorded. Not officer-only: it names no screening or report. */
export const PARTY_COUNTRY_RECORDED_EVENT = 'party.country_recorded'

/** The countries a party of this kind has. Nationality is a person's only. */
export function partyCountryFields(kind: 'individual' | 'company' | 'legal_arrangement'): readonly PartyCountryField[] {
  return kind === 'individual' ? ['residenceCountry', 'nationalityCountry'] : ['residenceCountry']
}

export class PartyCountryInputError extends Error {
  constructor(
    readonly field: PartyCountryField,
    readonly reason: 'not_assigned' | 'not_for_kind',
  ) {
    super(reason === 'not_assigned' ? `${field} is not an assigned ISO 3166-1 code` : `${field} is not recorded for this kind of party`)
    this.name = 'PartyCountryInputError'
  }
}

/**
 * What would change: each field given (undefined leaves it as it is) whose
 * value differs from the row. A code given must be an assigned ISO 3166-1
 * alpha-2 code (null clears it), and a field must belong to the party's kind;
 * otherwise PartyCountryInputError.
 */
export function partyCountryChanges(
  kind: 'individual' | 'company' | 'legal_arrangement',
  before: PartyCountries,
  next: Partial<Record<PartyCountryField, string | null>>,
): PartyCountryChange[] {
  const allowed = partyCountryFields(kind)
  const changes: PartyCountryChange[] = []
  for (const field of ['residenceCountry', 'nationalityCountry'] as const) {
    const given = next[field]
    if (given === undefined) continue
    let to: string | null = null
    if (given !== null) {
      to = assignedCountryCode(given)
      if (to === null) throw new PartyCountryInputError(field, 'not_assigned')
    }
    if (!allowed.includes(field) && to !== null) throw new PartyCountryInputError(field, 'not_for_kind')
    const from = before[field]
    if ((from ?? null) !== to) changes.push({ field, from: from ?? null, to })
  }
  return changes
}

const FIELD_WORDS: Record<PartyCountryField, string> = { residenceCountry: 'Country of residence', nationalityCountry: 'Nationality' }

/**
 * The event's one-line summary, which keeps the earlier value: "Country of
 * residence changed from GB to IR", "Nationality recorded as IR", "Country of
 * residence removed, was GB". Two-letter codes only, never a name of the
 * party (core summaryProblems).
 */
export function partyCountrySummary(changes: readonly PartyCountryChange[]): string {
  if (changes.length === 0) throw new Error('No country changed')
  return changes
    .map((change) => {
      const words = FIELD_WORDS[change.field]
      if (change.from === null) return `${words} recorded as ${change.to ?? ''}`
      if (change.to === null) return `${words} removed, was ${change.from}`
      return `${words} changed from ${change.from} to ${change.to}`
    })
    .join('; ')
}
