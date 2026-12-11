// The records of a trust in the local store (trusts pass, 11 December 2026),
// as the database holds them (20261211213100_trust_parties.sql).
import { describe, expect, it } from 'vitest'
import { createLocalStore } from './local-store'
import { ArrangementRecordError, type PartyRow } from './store'

const ORG = 'org-demo'
const party = (kind: PartyRow['kind'], displayName: string) => ({ kind, displayName, residenceCountry: null, nationalityCountry: null, sumsubApplicantId: null, riskRating: null, status: 'invited' })

describe('local store: a trust and its parties', () => {
  it('links a trustee, settlor, beneficiary or protector beneath a trust only', async () => {
    const store = await createLocalStore()
    const trust = await store.parties.insert(ORG, party('legal_arrangement', 'Demo Avon Family Trust'))
    const company = await store.parties.insert(ORG, party('company', 'Demo Severn Holdings Limited'))
    const person = await store.parties.insert(ORG, party('individual', 'Demo Trustee Lindqvist'))
    const link = { childPartyId: person.id, ownershipPercent: null, controlBasis: null, isNominee: false }
    for (const role of ['trustee', 'settlor', 'beneficiary', 'protector'] as const) {
      await expect(store.partyLinks.insert(ORG, { ...link, parentPartyId: trust.id, role })).resolves.toMatchObject({ role })
      await expect(store.partyLinks.insert(ORG, { ...link, parentPartyId: company.id, role })).rejects.toBeInstanceOf(ArrangementRecordError)
    }
    const owner = await store.partyLinks.insert(ORG, { ...link, parentPartyId: company.id, role: 'owner' })
    await expect(store.partyLinks.update(ORG, owner.id, { role: 'trustee' })).rejects.toBeInstanceOf(ArrangementRecordError)
  })

  it('records a class of beneficiaries on a trust once, and on nothing else', async () => {
    const store = await createLocalStore()
    const trust = await store.parties.insert(ORG, party('legal_arrangement', 'Demo Avon Family Trust'))
    const company = await store.parties.insert(ORG, party('company', 'Demo Severn Holdings Limited'))
    await expect(store.parties.update(ORG, company.id, { beneficiaryClass: 'Demo grandchildren' })).rejects.toBeInstanceOf(ArrangementRecordError)
    await expect(store.parties.update(ORG, trust.id, { beneficiaryClass: ' ' })).rejects.toBeInstanceOf(ArrangementRecordError)
    await expect(store.parties.update(ORG, trust.id, { beneficiaryClass: 'Demo grandchildren of the settlor' })).resolves.toMatchObject({ beneficiaryClass: 'Demo grandchildren of the settlor' })
    await expect(store.parties.update(ORG, trust.id, { beneficiaryClass: 'Demo anyone else' })).rejects.toBeInstanceOf(ArrangementRecordError)
    /* Not even in the same words: a second write is a second record, and a replayed or doubled send must not pass (adversarial review). */
    await expect(store.parties.update(ORG, trust.id, { beneficiaryClass: 'Demo grandchildren of the settlor' })).rejects.toBeInstanceOf(ArrangementRecordError)
    await expect(store.parties.update(ORG, trust.id, { status: 'in_progress' })).resolves.toMatchObject({ beneficiaryClass: 'Demo grandchildren of the settlor' })
    await expect(store.parties.update(ORG, trust.id, { kind: 'company' })).rejects.toBeInstanceOf(ArrangementRecordError)
    await expect(store.parties.insert(ORG, { ...party('company', 'Demo Wye Limited'), beneficiaryClass: 'Demo heirs' })).rejects.toBeInstanceOf(ArrangementRecordError)
  })
})
