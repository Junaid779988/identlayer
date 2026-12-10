/**
 * The Sumsub gateway against the fake Sumsub server (./testing/sumsub-fake.ts),
 * built from the shapes on docs.sumsub.com.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createSumsubIdentityGateway, SUMSUB_PROVIDER_LIST_ID, sumsubListsCoveredFromEnv } from './identity-sumsub'
import { FAKE_SUMSUB_APP_TOKEN, FAKE_SUMSUB_SECRET_KEY, startFakeSumsub, type FakeApplicant, type FakeSumsub } from './testing/sumsub-fake'

const ENV = {
  SUMSUB_APP_TOKEN: FAKE_SUMSUB_APP_TOKEN,
  SUMSUB_SECRET_KEY: FAKE_SUMSUB_SECRET_KEY,
  SUMSUB_LEVEL_INDIVIDUAL_STANDARD: 'demo-kyc-level',
  SUMSUB_LEVEL_COMPANY_STANDARD: 'demo-kyb-level',
} as Record<string, string>

let fake: FakeSumsub
beforeEach(async () => {
  fake = await startFakeSumsub()
})
afterEach(async () => {
  await fake.close()
})

const gateway = (extra: Record<string, string> = {}) => createSumsubIdentityGateway({ env: { ...ENV, ...extra } as unknown as NodeJS.ProcessEnv, fetch: fake.fetch })

async function applicant(partyId: string): Promise<FakeApplicant> {
  await gateway().startCheck({ partyId, partyKind: 'individual', riskTier: 'standard', lang: 'en' })
  return fake.byExternalUserId(partyId) as FakeApplicant
}

describe('sumsub gateway: screening', () => {
  it('is not available without an applicant, or while Sumsub holds no AML case', async () => {
    expect((await gateway().screen({ partyId: 'DEMO-P1', partyKind: 'individual', providerReference: null, names: ['Demo One'] })).status).toBe('not_available')
    const one = await applicant('DEMO-P1')
    const answer = await gateway().screen({ partyId: 'DEMO-P1', partyKind: 'individual', providerReference: one.id, names: ['Demo One'] })
    expect(answer).toMatchObject({ status: 'not_available', provider: 'sumsub' })
  })

  it('files hits under the provider list and claims no pack list while any hit stands', async () => {
    const one = await applicant('DEMO-P2')
    one.amlCase = { id: 'case1', hits: [{ id: 'HIT1', name: 'Demo Two', sources: [{ type: 'watchlist', name: 'Demo Watchlist' }], review: { matchStatus: 'potential_match' } }] }
    const answer = await gateway({ SUMSUB_SCREENING_LISTS: 'unsc_consolidated' }).screen({ partyId: 'DEMO-P2', partyKind: 'individual', providerReference: one.id, names: ['Demo Two'] })
    if (answer.status !== 'completed') throw new Error('expected a completed screening')
    expect(answer.listsCovered).toEqual([])
    expect(answer.matches.map((match) => [match.listId, match.listEntryRef, match.provider?.matchStatus])).toEqual([[SUMSUB_PROVIDER_LIST_ID, 'HIT1', 'potential_match']])
    expect(answer.label).toBeNull()
  })

  it('claims only the lists the contract confirms, and only with no hit', async () => {
    const one = await applicant('DEMO-P3')
    one.amlCase = { id: 'case2', hits: [] }
    const none = await gateway().screen({ partyId: 'DEMO-P3', partyKind: 'individual', providerReference: one.id, names: ['Demo Three'] })
    expect(none).toMatchObject({ status: 'completed', listsCovered: [], matches: [] })
    const covered = await gateway({ SUMSUB_SCREENING_LISTS: ' unsc_consolidated, ae_terrorist_lists ,' }).screen({ partyId: 'DEMO-P3', partyKind: 'individual', providerReference: one.id, names: ['Demo Three'] })
    expect(covered).toMatchObject({ status: 'completed', listsCovered: ['unsc_consolidated', 'ae_terrorist_lists'] })
    expect(sumsubListsCoveredFromEnv({} as NodeJS.ProcessEnv)).toEqual([])
  })

  it('throws other API errors so the caller records a failure, not a clear result', async () => {
    const broken = createSumsubIdentityGateway({ env: { ...ENV, SUMSUB_SECRET_KEY: 'wrong-secret' } as unknown as NodeJS.ProcessEnv, fetch: fake.fetch })
    await expect(broken.screen({ partyId: 'x', partyKind: 'individual', providerReference: 'abc', names: ['Demo'] })).rejects.toThrow(/status 401/)
  })
})

describe('sumsub gateway: owners and documents', () => {
  it('links an owner as an existing applicant with the documented roles', async () => {
    await gateway().startCheck({ partyId: 'DEMO-CO', partyKind: 'company', riskTier: 'standard', lang: 'en' })
    const company = fake.byExternalUserId('DEMO-CO') as FakeApplicant
    const owner = await applicant('DEMO-OWNER')
    const linked = await gateway().linkOwner?.({ companyReference: company.id, ownerReference: owner.id, role: 'owner', ownershipPercent: null, controlBasis: 'voting_rights' })
    expect(linked?.beneficiaryId).toMatch(/^ben-/)
    expect(company.beneficiaries[0]).toMatchObject({ applicantId: owner.id, types: ['ubo'], subtypes: ['controlUbo'], natureOfControl: 'Voting rights' })
    expect(company.beneficiaries[0]).not.toHaveProperty('beneficiaryInfo')
  })

  it('fetches only active images of the kinds the pack document maps to, each once', async () => {
    const owner = await applicant('DEMO-DOCS')
    owner.images.push(
      { id: '100', idDocType: 'ID_CARD', idDocSubType: 'FRONT_SIDE', country: 'ARE', contentType: 'image/jpeg', bytes: new Uint8Array([1]) },
      { id: '101', idDocType: 'ID_CARD', idDocSubType: 'BACK_SIDE', country: 'ARE', contentType: 'image/png', bytes: new Uint8Array([2]) },
      { id: '102', idDocType: 'SELFIE', idDocSubType: null, country: 'ARE', contentType: 'image/jpeg', bytes: new Uint8Array([3]) },
      { id: '103', idDocType: 'PASSPORT', idDocSubType: null, country: 'ARE', contentType: 'image/jpeg', bytes: new Uint8Array([4]), deactivated: true },
    )
    const documents = (await gateway().fetchDocuments?.({ providerReference: owner.id, packDocumentIds: ['individual.id_document', 'company.beneficial_owner_ids', 'company.register_of_beneficial_owners'] })) ?? []
    expect(documents.map((document) => [document.providerImageId, document.contentType, [...document.bytes], document.packDocumentIds])).toEqual([
      ['100', 'image/jpeg', [1], ['individual.id_document', 'company.beneficial_owner_ids']],
      ['101', 'image/png', [2], ['individual.id_document', 'company.beneficial_owner_ids']],
    ])
    const downloads = fake.requests.filter((request) => /\/resources\/\d+$/.test(request.path))
    expect(downloads).toHaveLength(2)
    expect(await gateway().fetchDocuments?.({ providerReference: owner.id, packDocumentIds: ['transaction.records'] })).toEqual([])
  })
})
