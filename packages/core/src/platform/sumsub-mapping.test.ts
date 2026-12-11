import { describe, expect, it } from 'vitest'
import {
  amlHitsToCandidates,
  packDocumentsForParty,
  screeningRejectLabels,
  selectDocumentImages,
  SUMSUB_DOCUMENTS_FOR_PACK_DOCUMENT,
  sumsubBeneficiaryRole,
  sumsubWebhookPurpose,
} from './sumsub-mapping'
import type { SumsubAmlCase } from './sumsub'

/** Shaped as the response examples on https://docs.sumsub.com/reference/get-aml-case-data, with demo names. */
const AML_CASE: SumsubAmlCase = {
  id: '67ee727396ecd60b9d001461',
  createdAt: '2025-04-03 11:35:16',
  targetEntityType: 'applicant',
  targetEntityId: '67ee726a96ecd60b9d001439',
  vendorAttribution: 'Powered by ComplyAdvantage CSOM',
  ongoingMonitoring: { enabled: true },
  review: { reviewAnswer: 'RED' },
  riskLabels: ['crime', 'adverseMedia'],
  hits: [
    {
      id: '8BX9MTAENC6WJOI',
      name: 'Demo Owner One',
      entityType: 'individual',
      birthDates: ['1961-09-16'],
      birthYears: ['1961'],
      sources: [{ type: 'watchlist', name: 'Demo Watchlist', url: 'https://example.com/list', startDate: '2019-09-11 00:00:00' }],
      review: { matchStatus: 'false_positive', whitelisted: false, modifiedAt: '2025-04-03 11:35:27', ruleId: 'dismissLowScoreHits' },
      riskLabels: ['crime'],
    },
    {
      id: 'JRT7ZR7HT4WJAC8',
      name: 'Demo Somebody Else',
      entityType: 'individual',
      birthYears: ['1981', '1984'],
      monitoringUpdatedAt: '2025-04-12 03:17:42',
      sources: [{ type: 'watchlist', name: 'ComplyAdvantage Adverse Media' }, { type: 'related', url: 'https://example.com/related' }],
      review: { matchStatus: 'unknown', whitelisted: false, modifiedAt: '2025-04-03 11:35:27' },
      riskLabels: ['crime', 'adverseMedia'],
    },
  ],
}

describe('amlHitsToCandidates', () => {
  const candidates = amlHitsToCandidates({ amlCase: AML_CASE, partyId: 'DEMO-P1', partyName: 'Demo Owner One', listId: 'provider:sumsub', listVersionHash: 'h' })

  it('makes one candidate per hit, whatever the provider called it', () => {
    expect(candidates.map((match) => match.listEntryRef)).toEqual(['8BX9MTAENC6WJOI', 'JRT7ZR7HT4WJAC8'])
    expect(candidates[0]?.provider).toEqual({ name: 'sumsub', matchStatus: 'false_positive', riskLabels: ['crime'], sourceNames: ['Demo Watchlist'], fromOngoingMonitoring: false })
    expect(candidates[1]?.provider?.fromOngoingMonitoring).toBe(true)
    expect(candidates[1]?.provider?.sourceNames).toEqual(['ComplyAdvantage Adverse Media'])
  })

  it('scores the name itself and bands it', () => {
    expect(candidates[0]?.score).toBe(1)
    expect(candidates[0]?.band).toBe('strong')
    expect(candidates[0]?.reasons[0]?.code).toBe('name_exact')
    expect(candidates[1]?.score).toBeLessThan(1)
    expect(candidates[1]?.band).toBe('possible')
  })

  it('keeps the entry hash when only the review changes, and changes it when the entry does', () => {
    const reviewed = amlHitsToCandidates({
      amlCase: { ...AML_CASE, hits: AML_CASE.hits?.map((hit) => ({ ...hit, review: { matchStatus: 'true_positive' } })) },
      partyId: 'DEMO-P1',
      partyName: 'Demo Owner One',
      listId: 'provider:sumsub',
      listVersionHash: 'h',
    })
    expect(reviewed[0]?.listEntryHash).toBe(candidates[0]?.listEntryHash)
    const changed = amlHitsToCandidates({
      amlCase: { ...AML_CASE, hits: AML_CASE.hits?.map((hit) => ({ ...hit, riskLabels: ['pep'] })) },
      partyId: 'DEMO-P1',
      partyName: 'Demo Owner One',
      listId: 'provider:sumsub',
      listVersionHash: 'h',
    })
    expect(changed[0]?.listEntryHash).not.toBe(candidates[0]?.listEntryHash)
  })

  it('makes nothing from a case without hits', () => {
    expect(amlHitsToCandidates({ amlCase: { id: 'x' }, partyId: 'p', partyName: 'Demo', listId: null, listVersionHash: null })).toEqual([])
  })
})

describe('sumsubBeneficiaryRole', () => {
  it('maps an owner by how control is held', () => {
    expect(sumsubBeneficiaryRole({ role: 'owner', ownershipPercent: 60, controlBasis: 'shares' })).toEqual({ types: ['ubo'], subtypes: ['ownershipUbo'], shareSize: 60 })
    expect(sumsubBeneficiaryRole({ role: 'owner', ownershipPercent: null, controlBasis: 'voting_rights' })).toEqual({ types: ['ubo'], subtypes: ['controlUbo'], natureOfControl: 'Voting rights' })
    expect(sumsubBeneficiaryRole({ role: 'owner', ownershipPercent: null, controlBasis: 'senior_managing_official' })).toEqual({ types: ['ubo'], subtypes: ['substituteUbo'] })
    expect(sumsubBeneficiaryRole({ role: 'owner', ownershipPercent: 40, controlBasis: null })).toEqual({ types: ['ubo'], shareSize: 40 })
  })

  it('maps the other roles to documented type values', () => {
    expect(sumsubBeneficiaryRole({ role: 'shareholder', ownershipPercent: 42.52, controlBasis: null })).toEqual({ types: ['shareholder'], shareSize: 42.52 })
    expect(sumsubBeneficiaryRole({ role: 'director', ownershipPercent: null, controlBasis: null }).types).toEqual(['director'])
    expect(sumsubBeneficiaryRole({ role: 'signatory', ownershipPercent: null, controlBasis: null }).types).toEqual(['authorizedSignatory'])
    expect(sumsubBeneficiaryRole({ role: 'representative', ownershipPercent: null, controlBasis: null }).types).toEqual(['representative'])
  })

  it('maps the parties of a trust to the four trust types, with no subtype or share (link-beneficiary-to-company-kyb-20, "exclusively for Trust flows")', () => {
    expect(sumsubBeneficiaryRole({ role: 'trustee', ownershipPercent: null, controlBasis: null })).toEqual({ types: ['trustee'] })
    expect(sumsubBeneficiaryRole({ role: 'settlor', ownershipPercent: null, controlBasis: null })).toEqual({ types: ['trustSettlor'] })
    expect(sumsubBeneficiaryRole({ role: 'beneficiary', ownershipPercent: null, controlBasis: null })).toEqual({ types: ['trustBeneficiary'] })
    expect(sumsubBeneficiaryRole({ role: 'protector', ownershipPercent: null, controlBasis: null })).toEqual({ types: ['trustProtector'] })
  })

  it('keeps natureOfControl within the documented 255 characters', () => {
    for (const basis of ['voting_rights', 'other_control'] as const) {
      expect((sumsubBeneficiaryRole({ role: 'owner', ownershipPercent: null, controlBasis: basis }).natureOfControl ?? '').length).toBeLessThanOrEqual(255)
    }
  })
})

describe('selectDocumentImages', () => {
  const items = [
    { id: '1', idDocDef: { country: 'ARE', idDocType: 'ID_CARD', idDocSubType: 'FRONT_SIDE' } },
    { id: '2', idDocDef: { country: 'ARE', idDocType: 'ID_CARD', idDocSubType: 'BACK_SIDE' }, deactivated: true },
    { id: '3', idDocDef: { country: 'ARE', idDocType: 'PASSPORT', idDocSubType: null }, reviewResult: { reviewAnswer: 'RED' } },
    { id: '4', idDocDef: { country: 'ARE', idDocType: 'SELFIE', idDocSubType: null } },
    { id: '5', idDocDef: { country: 'ARE', idDocType: 'COMPANY_DOC', idDocSubType: 'TRADE_LICENSE' } },
    { id: '6', idDocDef: { country: 'ARE', idDocType: 'COMPANY_DOC', idDocSubType: 'BYLAWS' } },
  ]

  it('keeps active, not rejected images of the wanted kinds', () => {
    expect(selectDocumentImages(items, SUMSUB_DOCUMENTS_FOR_PACK_DOCUMENT['individual.id_document'] ?? []).map((item) => item.id)).toEqual(['1'])
    expect(selectDocumentImages(items, SUMSUB_DOCUMENTS_FOR_PACK_DOCUMENT['company.trade_licence'] ?? []).map((item) => item.id)).toEqual(['5'])
  })

  it('maps no Sumsub type to the register of beneficial owners', () => {
    expect(SUMSUB_DOCUMENTS_FOR_PACK_DOCUMENT['company.register_of_beneficial_owners']).toBeUndefined()
  })
})

describe('sumsubWebhookPurpose', () => {
  it('reads ongoing monitoring from reviewMode or applicantOnHold', () => {
    expect(sumsubWebhookPurpose({ type: 'applicantPending', reviewMode: 'ongoingAml' })).toBe('ongoing_aml')
    expect(sumsubWebhookPurpose({ type: 'applicantOnHold' })).toBe('ongoing_aml')
    expect(sumsubWebhookPurpose({ type: 'applicantReviewed' })).toBe('review')
    expect(sumsubWebhookPurpose({ type: 'applicantPending', reviewMode: 'ongoingDocExpired' })).toBe('other')
    expect(sumsubWebhookPurpose({ type: 'applicantCreated' })).toBe('other')
  })
})

describe('packDocumentsForParty', () => {
  const documents = [
    { id: 'individual.id_document', appliesTo: 'individual' },
    { id: 'company.trade_licence', appliesTo: 'company' },
    { id: 'company.articles_of_association', appliesTo: 'company' },
    { id: 'company.register_of_beneficial_owners', appliesTo: 'company' },
    { id: 'company.beneficial_owner_ids', appliesTo: 'company' },
    { id: 'company.shareholder_ids', appliesTo: 'company' },
    { id: 'transaction.records', appliesTo: 'transaction' },
  ]
  it('gives a person their own document, and the owner documents by role', () => {
    expect(packDocumentsForParty(documents, { kind: 'individual', ownerRoles: [] })).toEqual(['individual.id_document'])
    expect(packDocumentsForParty(documents, { kind: 'individual', ownerRoles: ['owner', 'shareholder'] })).toEqual(['individual.id_document', 'company.beneficial_owner_ids', 'company.shareholder_ids'])
  })
  it('gives a company its own documents, not its people', () => {
    expect(packDocumentsForParty(documents, { kind: 'company', ownerRoles: [] })).toEqual(['company.trade_licence', 'company.articles_of_association', 'company.register_of_beneficial_owners'])
    expect(packDocumentsForParty(documents, { kind: 'legal_arrangement', ownerRoles: [] })).toEqual([])
  })
})

describe('screeningRejectLabels', () => {
  it('keeps only the labels that say the person was found in screening', () => {
    expect(screeningRejectLabels(['BAD_SELFIE', 'SANCTIONS', 'PEP'])).toEqual(['SANCTIONS', 'PEP'])
    expect(screeningRejectLabels(['ADVERSE_MEDIA', 'CRIMINAL', 'COMPROMISED_PERSONS'])).toHaveLength(3)
    expect(screeningRejectLabels(['FORGERY', 'BAD_SELFIE'])).toEqual([])
    expect(screeningRejectLabels([])).toEqual([])
  })
})
