/**
 * The Sumsub gateway against the fake Sumsub server (./testing/sumsub-fake.ts),
 * built from the shapes on docs.sumsub.com.
 */
import { SUMSUB_HEADERS, signSumsubRequest } from '@identlayer/core'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { ProviderInputRefusedError } from './types'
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
  await gateway().startCheck({ partyId, partyKind: 'individual', riskTier: 'standard', lang: 'en', displayName: 'Demo Person', residenceCountry: 'AE' })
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

describe('sumsub gateway: company applicants (create-applicant, fixedInfo.companyInfo)', () => {
  const company = (partyId: string, displayName: string, residenceCountry: string | null) =>
    gateway().startCheck({ partyId, partyKind: 'company', riskTier: 'standard', lang: 'en', displayName, residenceCountry })
  const creates = () => fake.requests.filter((request) => request.method === 'POST' && request.path.startsWith('/resources/applicants?'))

  it('sends the company name and the residence country as alpha-3', async () => {
    await company('DEMO-CO-1', 'Demo Holdings LLC', 'AE')
    const body = JSON.parse(creates()[0]?.body ?? '{}') as Record<string, unknown>
    expect(body).toMatchObject({ externalUserId: 'DEMO-CO-1', type: 'company', fixedInfo: { companyInfo: { companyName: 'Demo Holdings LLC', country: 'ARE' } } })
    expect(fake.byExternalUserId('DEMO-CO-1')?.companyInfo).toEqual({ companyName: 'Demo Holdings LLC', country: 'ARE' })
  })

  it('refuses before sending anything when the country is missing or not an ISO 3166-1 code', async () => {
    for (const [id, country, reason] of [['DEMO-CO-2', null, 'no_country'], ['DEMO-CO-3', 'XK', 'unknown_country'], ['DEMO-CO-4', 'UK', 'unknown_country']] as const) {
      const refused = await company(id, 'Demo Holdings LLC', country).catch((error: unknown) => error)
      expect(refused).toBeInstanceOf(ProviderInputRefusedError)
      expect((refused as ProviderInputRefusedError).reason).toBe(reason)
    }
    const unnamed = await company('DEMO-CO-5', ' ', 'AE').catch((error: unknown) => error)
    expect((unnamed as ProviderInputRefusedError).reason).toBe('no_name')
    expect(fake.requests).toHaveLength(0)
  })

  it('sends no companyInfo for a person, and needs no country for one', async () => {
    await gateway().startCheck({ partyId: 'DEMO-P9', partyKind: 'individual', riskTier: 'standard', lang: 'en', displayName: 'Demo Person', residenceCountry: null })
    expect(JSON.parse(creates()[0]?.body ?? '{}')).not.toHaveProperty('fixedInfo')
  })

  it('does not create the applicant again, so an existing company needs no country', async () => {
    const started = await company('DEMO-CO-6', 'Demo Holdings LLC', 'AE')
    await gateway().startCheck({ partyId: 'DEMO-CO-6', partyKind: 'company', riskTier: 'standard', lang: 'en', displayName: 'Demo Holdings LLC', residenceCountry: null, existingReference: started.providerReference })
    expect(creates()).toHaveLength(1)
  })

  it('the fake Sumsub refuses a company applicant without fixedInfo.companyInfo, as the page asks', async () => {
    const send = async (body: Record<string, unknown>) => {
      const text = JSON.stringify(body)
      const ts = String(Math.floor(Date.now() / 1000))
      const pathWithQuery = '/resources/applicants?levelName=demo-kyb-level'
      return fake.fetch(`https://api.sumsub.com${pathWithQuery}`, {
        method: 'POST',
        headers: {
          [SUMSUB_HEADERS.appToken]: FAKE_SUMSUB_APP_TOKEN,
          [SUMSUB_HEADERS.timestamp]: ts,
          [SUMSUB_HEADERS.signature]: signSumsubRequest({ secretKey: FAKE_SUMSUB_SECRET_KEY, ts, method: 'POST', pathWithQuery, body: text }),
          'Content-Type': 'application/json',
        },
        body: text,
      })
    }
    expect((await send({ externalUserId: 'DEMO-RAW-1', type: 'company' })).status).toBe(400)
    expect((await send({ externalUserId: 'DEMO-RAW-2', type: 'company', fixedInfo: { companyInfo: { companyName: 'Demo Raw LLC', country: 'AE' } } })).status).toBe(400)
    expect((await send({ externalUserId: 'DEMO-RAW-3', type: 'company', fixedInfo: { companyInfo: { country: 'ARE' } } })).status).toBe(400)
    expect(fake.byExternalUserId('DEMO-RAW-1')).toBeUndefined()
    expect((await send({ externalUserId: 'DEMO-RAW-4', type: 'company', fixedInfo: { companyInfo: { companyName: 'Demo Raw LLC', country: 'ARE' } } })).status).toBe(200)
  })
})

describe('sumsub gateway: owners and documents', () => {
  it('links an owner as an existing applicant with the documented roles', async () => {
    await gateway().startCheck({ partyId: 'DEMO-CO', partyKind: 'company', riskTier: 'standard', lang: 'en', displayName: 'Demo Holdings LLC', residenceCountry: 'AE' })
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
