import { describe, expect, it } from 'vitest'
import { hashCanonical } from './hash'
import {
  buildReuseReceipt,
  isReusedVerification,
  REUSE_SHARED_FIELDS,
  REUSED_VERIFICATION_LEVEL,
  reusedIdentityOutstanding,
  reuseConsentProblem,
  reuseOffer,
  shareablePackage,
  type ReusableIdentityRecord,
  type ReuseOfferInput,
} from './reuse'

const SHA = 'a'.repeat(64)
const record: ReusableIdentityRecord = {
  reference: 'DEMO-REUSE-1',
  sourceOrgId: 'org-a',
  verifiedAt: '2026-12-01T09:00:00.000Z',
  reviewAnswer: 'GREEN',
  withdrawnAt: null,
  documents: [{ kind: 'identity_document', contentType: 'application/pdf', sha256: SHA }],
}
const offerInput: ReuseOfferInput = {
  flagOn: true,
  partyKind: 'individual',
  receivingOrgId: 'org-b',
  receivingIdentity: 'open',
  record,
}

describe('reuseOffer', () => {
  it('offers reuse of a passed identity from another organisation', () => {
    expect(reuseOffer(offerInput)).toEqual({ offer: true })
    expect(reuseOffer({ ...offerInput, receivingIdentity: 'retry' })).toEqual({
      offer: true,
    })
  })

  it('refuses with a reason in every other case', () => {
    expect(reuseOffer({ ...offerInput, flagOn: false })).toEqual({
      offer: false,
      reason: 'flag_off',
    })
    expect(reuseOffer({ ...offerInput, partyKind: 'company' })).toEqual({
      offer: false,
      reason: 'not_individual',
    })
    expect(reuseOffer({ ...offerInput, record: null })).toEqual({
      offer: false,
      reason: 'no_record',
    })
    expect(reuseOffer({ ...offerInput, receivingOrgId: 'org-a' })).toEqual({
      offer: false,
      reason: 'same_organisation',
    })
    expect(
      reuseOffer({
        ...offerInput,
        record: { ...record, withdrawnAt: '2026-12-02T00:00:00.000Z' },
      }),
    ).toEqual({ offer: false, reason: 'withdrawn' })
    expect(reuseOffer({ ...offerInput, record: { ...record, reviewAnswer: 'RED' } })).toEqual({ offer: false, reason: 'not_passed' })
    expect(reuseOffer({ ...offerInput, receivingIdentity: 'passed' })).toEqual({
      offer: false,
      reason: 'identity_done',
    })
    expect(reuseOffer({ ...offerInput, receivingIdentity: 'pending' })).toEqual({ offer: false, reason: 'identity_done' })
  })

  it('never offers a share over a final refusal of the identity check at the receiving organisation', () => {
    expect(reuseOffer({ ...offerInput, receivingIdentity: 'failed' })).toEqual({
      offer: false,
      reason: 'identity_refused',
    })
  })

  it('checks the flag before anything else, so nothing is looked at while it is off', () => {
    expect(
      reuseOffer({
        ...offerInput,
        flagOn: false,
        record: null,
        partyKind: 'company',
      }),
    ).toEqual({ offer: false, reason: 'flag_off' })
  })
})

describe('shareablePackage', () => {
  it('copies only the listed fields, and drops anything else a provider sends', () => {
    const noisy = {
      ...record,
      riskRating: 'high',
      matches: [{ listEntryRef: 'DEMO-L-1' }],
      decision: 'decline',
      reportId: 'report-1',
      notes: 'Demo officer note',
      documents: [{ ...record.documents[0], officerNote: 'Demo note' }],
    } as unknown as ReusableIdentityRecord
    const pkg = shareablePackage(noisy)
    expect(Object.keys(pkg).sort()).toEqual([...REUSE_SHARED_FIELDS].sort())
    expect(Object.keys(pkg.documents[0] ?? {}).sort()).toEqual(['contentType', 'kind', 'sha256'])
    expect(JSON.stringify(pkg)).not.toMatch(/risk|match|decision|decline|report|note|org-a/i)
  })

  it('refuses a result that did not pass, a stopped identity and a bad document', () => {
    expect(() => shareablePackage({ ...record, reviewAnswer: 'RED' })).toThrow()
    expect(() => shareablePackage({ ...record, withdrawnAt: '2026-12-02T00:00:00.000Z' })).toThrow()
    expect(() => shareablePackage({ ...record, verifiedAt: 'yesterday' })).toThrow()
    expect(() =>
      shareablePackage({
        ...record,
        documents: [
          {
            kind: 'identity_document',
            contentType: 'text/html' as never,
            sha256: SHA,
          },
        ],
      }),
    ).toThrow()
    expect(() =>
      shareablePackage({
        ...record,
        documents: [
          {
            kind: 'identity_document',
            contentType: 'application/pdf',
            sha256: 'short',
          },
        ],
      }),
    ).toThrow()
  })
})

describe('reuseConsentProblem', () => {
  it('needs the current wording and a tick', () => {
    expect(
      reuseConsentProblem({
        agreed: true,
        textVersion: 'v2',
        currentVersion: 'v2',
      }),
    ).toBeNull()
    expect(
      reuseConsentProblem({
        agreed: true,
        textVersion: 'v1',
        currentVersion: 'v2',
      }),
    ).toBe('wording_changed')
    expect(
      reuseConsentProblem({
        agreed: false,
        textVersion: 'v2',
        currentVersion: 'v2',
      }),
    ).toBe('not_agreed')
  })
})

describe('buildReuseReceipt', () => {
  const consent = {
    textVersion: 'v2',
    receivingOrgId: 'org-b',
    receivingOrgName: 'Demo B',
    eventHash: 'e'.repeat(64),
  }
  it('records the source date, the consent and where each document went, and hashes it', () => {
    const { receipt, hash } = buildReuseReceipt({
      shareReference: 'DEMO-SHARE-1',
      provider: 'simulator',
      simulated: true,
      receivedAt: '2026-12-09T06:00:00.000Z',
      pkg: shareablePackage(record),
      consent,
      documentPaths: { [SHA]: `reuse/org-b/party-1/${SHA}.pdf` },
    })
    expect(receipt.sourceVerifiedAt).toBe(record.verifiedAt)
    expect(receipt.consent.receivingOrgId).toBe('org-b')
    expect(receipt.documents[0]?.path).toBe(`reuse/org-b/party-1/${SHA}.pdf`)
    expect(hash).toBe(hashCanonical(receipt))
    expect(JSON.stringify(receipt)).not.toContain('org-a')
  })

  it('refuses a receipt for a document that was not stored', () => {
    expect(() =>
      buildReuseReceipt({
        shareReference: 'S',
        provider: 'p',
        simulated: true,
        receivedAt: '2026-12-09T06:00:00.000Z',
        pkg: shareablePackage(record),
        consent,
        documentPaths: {},
      }),
    ).toThrow()
  })
})

describe('reused identities', () => {
  it('are marked by their verification level', () => {
    expect(isReusedVerification({ level: REUSED_VERIFICATION_LEVEL })).toBe(true)
    expect(isReusedVerification({ level: 'simulated-individual-standard' })).toBe(false)
    expect(isReusedVerification({ level: null })).toBe(false)
  })

  it('never carry a decision: every step after identity stays with the receiving officer', () => {
    expect(
      reusedIdentityOutstanding({
        screened: false,
        openMatches: 0,
        riskAssessed: false,
        decided: false,
      }),
    ).toEqual(['screening', 'risk', 'decision'])
    expect(
      reusedIdentityOutstanding({
        screened: true,
        openMatches: 1,
        riskAssessed: true,
        decided: false,
      }),
    ).toEqual(['matches', 'decision'])
    expect(
      reusedIdentityOutstanding({
        screened: true,
        openMatches: 0,
        riskAssessed: true,
        decided: true,
      }),
    ).toEqual([])
  })
})
