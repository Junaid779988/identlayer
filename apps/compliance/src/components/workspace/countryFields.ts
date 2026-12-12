import { countryOptions, countryShortName } from '@identlayer/core'
import type { FormFieldSpec } from '@/components/console/OfficerForm'

/** The words of the country fields, from common.json `country`. */
export type CountryWords = (key: 'residence' | 'residenceHint' | 'residencePerson' | 'residenceOrganisation' | 'nationality' | 'nationalityHint' | 'placeholder' | 'notKnown' | 'optional' | 'none') => string

/** The stored value of the edit form's "Not known" choice, which clears a country. A select cannot hold an empty value. */
export const COUNTRY_NOT_KNOWN = 'none'

/**
 * The country picker's choices (countries pass, 11 December 2026): every
 * assigned ISO 3166-1 country by its English short name (core countryOptions,
 * from the iso-codes table), the two-letter code as the value.
 */
export function countryChoices(): { value: string; label: string }[] {
  return countryOptions().map((option) => ({ value: option.value, label: option.label }))
}

/** A stored code as a reader sees it: the short name, or the words for none. */
export function countryLabel(code: string | null | undefined, none: string): string {
  return countryShortName(code) ?? (code === null || code === undefined || code === '' ? none : code)
}

/**
 * The two optional country fields of a form that records a party: the
 * country of residence for every kind, and the nationality for a person
 * only, shown while `kindField` says `individual`. With `clearable`, a
 * "Not known" choice clears a country already recorded (the edit form).
 */
export function countryFormFields(c: CountryWords, options: { kindField?: string; fixedKind?: 'individual' | 'company' | 'legal_arrangement'; names?: { residence: string; nationality: string }; clearable?: boolean } = {}): FormFieldSpec[] {
  const names = options.names ?? { residence: 'residenceCountry', nationality: 'nationalityCountry' }
  const choices = [...(options.clearable === true ? [{ value: COUNTRY_NOT_KNOWN, label: c('notKnown') }] : []), ...countryChoices()]
  const residenceHint = options.fixedKind === 'individual' ? c('residencePerson') : options.fixedKind !== undefined ? c('residenceOrganisation') : c('residenceHint')
  const fields: FormFieldSpec[] = [{ kind: 'select', name: names.residence, label: c('residence'), hint: residenceHint, placeholder: c('placeholder'), optionalLabel: c('optional'), options: choices }]
  if (options.fixedKind === undefined || options.fixedKind === 'individual') {
    fields.push({
      kind: 'select',
      name: names.nationality,
      label: c('nationality'),
      hint: c('nationalityHint'),
      placeholder: c('placeholder'),
      optionalLabel: c('optional'),
      options: choices,
      ...(options.kindField !== undefined ? { shownWhen: { field: options.kindField, values: ['individual'] } } : {}),
    })
  }
  return fields
}

/** A country as a form sends it: a code, or null for empty or "Not known". */
export function countryValue(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const text = value.trim()
  return text === '' || text === COUNTRY_NOT_KNOWN ? null : text
}

/** A choice of the edit form: undefined when left on the placeholder (keep what is recorded), null for "Not known", else the code. */
export function countryChoice(value: unknown): string | null | undefined {
  if (typeof value !== 'string' || value.trim() === '') return undefined
  return value.trim() === COUNTRY_NOT_KNOWN ? null : value.trim()
}
