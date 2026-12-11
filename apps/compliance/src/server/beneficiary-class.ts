/**
 * The class of beneficiaries of a trust is written once (ER-058; trusts pass,
 * 11 December 2026). When two sends race, both read no class and the second
 * is refused where it writes: by app.parties_beneficiary_class_once in the
 * database (IL001, 20261211213100_trust_parties.sql) or by the local store
 * (ArrangementRecordError). The system port turns either into this error, so
 * the losing send is told the class is already recorded, not given a general
 * error (trusts on every surface pass, 11 December 2026).
 */
export class BeneficiaryClassRecordedError extends Error {
  constructor() {
    super('The class of beneficiaries is recorded once')
    this.name = 'BeneficiaryClassRecordedError'
  }
}

/** The store's refusal of a second write of the class, in either store. */
export function isClassRecordedRefusal(error: unknown): boolean {
  if (!(error instanceof Error)) return false
  /* The Postgres store's DatabaseRuleError, read by name so this file does not load @identlayer/db. */
  if (error.name === 'DatabaseRuleError' && (error as Error & { code?: unknown }).code === 'IL001') return true
  return error.name === 'ArrangementRecordError' && error.message === 'The class of beneficiaries is recorded once'
}
