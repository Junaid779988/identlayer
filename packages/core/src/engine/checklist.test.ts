import { describe, expect, it } from 'vitest'
import { aeRealEstate as AE_REAL_ESTATE } from '../sectors/ae-real-estate'
import { CHECKLIST_PART_OF, partyChecklist } from './checklist'

describe('party checklist for the progress ring (console pass)', () => {
  it('reads each part from the pack\'s required checks and the missing items', () => {
    const individual = AE_REAL_ESTATE.requiredChecks.individual
    const all = partyChecklist(individual, [])
    expect(all.identity).toBe('done')
    expect(all.screening).toBe('done')
    /* An individual has no owners to trace. */
    expect(all.owners).toBe('not_needed')
    const identity = individual.find((check) => CHECKLIST_PART_OF[check.spec.kind] === 'identity')
    if (identity === undefined) throw new Error('the pack has an identity check')
    expect(partyChecklist(individual, [{ checkId: identity.id }]).identity).toBe('open')
    const company = AE_REAL_ESTATE.requiredChecks.company
    const owners = company.find((check) => CHECKLIST_PART_OF[check.spec.kind] === 'owners')
    if (owners === undefined) throw new Error('the pack traces owners of a company')
    expect(partyChecklist(company, []).owners).toBe('done')
    expect(partyChecklist(company, [{ checkId: owners.id }]).owners).toBe('open')
  })

  it('places every kind of check in one part', () => {
    expect(Object.keys(CHECKLIST_PART_OF).sort()).toEqual(
      ['arrangement_parties', 'beneficial_ownership', 'identity_verification', 'nominee_disclosure', 'representative_verification', 'sanctions_screening', 'senior_managing_official', 'source_of_funds', 'source_of_wealth'].sort(),
    )
  })
})
