/**
 * Reusing a verified identity across brokerages (milestone M10), as pure rules.
 *
 * A person who already passed the identity check for one identlayer
 * brokerage may, with their own consent naming the receiving brokerage, have
 * that result and its documents shared with a second brokerage instead of
 * doing the check again. What crosses is fixed here and nowhere else:
 *
 *  - the identity check result (only a passed one) and the date it passed;
 *  - the identity documents the provider holds for that check.
 *
 * Nothing about the first brokerage's work crosses: no screening, no match
 * decision, no risk rating, no red flag, no decision, nothing about a
 * report. Those never sit in a reusable identity record, and
 * `shareablePackage` copies only the listed fields, so an extra field a
 * provider sends is dropped rather than passed on.
 *
 * Reuse never transfers a decision. The receiving brokerage screens, assesses
 * risk and decides as for any other party: `reusedIdentityOutstanding` lists
 * what its officer still has to do. The law lets a business rely on a third
 * party for identification and keeps the business responsible (ER-077,
 * DG-241), and asks that the identification data be obtained at once
 * (ER-079): the share hands over the result and the documents, not an
 * attestation. Whether a share through the identity provider counts as
 * reliance on a third party, and what the receiving brokerage must record
 * about it (ER-078, DG-242), is an open question (docs/OPEN_QUESTIONS.md).
 */
import type { LinkIdentityState } from '../engine/linkFlow'
import { hashCanonical } from './hash'
import type { VerificationRow } from './store'

/** The `level` of a verification row written from a share. It marks the identity as reused wherever it is read. */
export const REUSED_VERIFICATION_LEVEL = 'reused'

/** True for a verification the organisation received through a share, not one the person did with it. */
export function isReusedVerification(row: Pick<VerificationRow, 'level'>): boolean {
  return row.level === REUSED_VERIFICATION_LEVEL
}

export type ReusedDocumentKind = 'identity_document'
export type ReusedContentType = 'application/pdf' | 'image/jpeg' | 'image/png'

export interface ReusedDocumentRef {
  kind: ReusedDocumentKind
  contentType: ReusedContentType
  sha256: string
}

/**
 * What a provider holds as a reusable identity. The receiving organisation
 * learns `verifiedAt`, the answer and the documents. `sourceOrgId` is used
 * only to refuse reuse inside the same organisation and is never passed on.
 */
export interface ReusableIdentityRecord {
  /** The provider's reference for the reusable identity. */
  reference: string
  sourceOrgId: string
  /** When the identity check passed, ISO 8601 UTC. */
  verifiedAt: string
  reviewAnswer: 'GREEN' | 'RED'
  /** Set once the person has stopped future sharing. */
  withdrawnAt: string | null
  documents: ReusedDocumentRef[]
}

export type ReuseRefusal = 'flag_off' | 'not_individual' | 'no_record' | 'same_organisation' | 'not_passed' | 'withdrawn' | 'identity_done' | 'identity_refused'

export type ReuseOffer = { offer: true } | { offer: false; reason: ReuseRefusal }

export interface ReuseOfferInput {
  /** The receiving organisation has the feature switched on. */
  flagOn: boolean
  partyKind: 'individual' | 'company' | 'legal_arrangement'
  receivingOrgId: string
  /** Where the receiving party's own identity step stands. */
  receivingIdentity: LinkIdentityState
  record: Pick<ReusableIdentityRecord, 'sourceOrgId' | 'reviewAnswer' | 'withdrawnAt'> | null
}

/**
 * Whether reuse may be offered to the person on a link.
 *
 * Only a person (a company's identity is its own documents and owners, which
 * this does not cover), only a passed check, never inside the same
 * organisation, never after the person stopped sharing, only while the
 * receiving party has no identity result of its own under way or passed, and
 * never over a final refusal of the identity check at the receiving brokerage.
 */
export function reuseOffer(input: ReuseOfferInput): ReuseOffer {
  if (!input.flagOn) return { offer: false, reason: 'flag_off' }
  if (input.partyKind !== 'individual') return { offer: false, reason: 'not_individual' }
  if (input.receivingIdentity === 'passed' || input.receivingIdentity === 'pending') return { offer: false, reason: 'identity_done' }
  /* A final refusal here stands: a share from elsewhere never replaces it. */
  if (input.receivingIdentity === 'failed') return { offer: false, reason: 'identity_refused' }
  if (input.record === null) return { offer: false, reason: 'no_record' }
  if (input.record.sourceOrgId === input.receivingOrgId) return { offer: false, reason: 'same_organisation' }
  if (input.record.withdrawnAt !== null) return { offer: false, reason: 'withdrawn' }
  if (input.record.reviewAnswer !== 'GREEN') return { offer: false, reason: 'not_passed' }
  return { offer: true }
}

/** The only fields of a reusable identity that cross to another organisation. */
export const REUSE_SHARED_FIELDS = ['reference', 'verifiedAt', 'reviewAnswer', 'documents'] as const

export interface SharedIdentityPackage {
  reference: string
  verifiedAt: string
  reviewAnswer: 'GREEN'
  documents: ReusedDocumentRef[]
}

const CONTENT_TYPES: readonly ReusedContentType[] = ['application/pdf', 'image/jpeg', 'image/png']

/**
 * Copy what may cross, field by field, from whatever the provider returned.
 * Anything else (a rating, a match, a decision, a note) is left behind.
 * Throws for a result that did not pass or a document that is not one of
 * the three accepted kinds of file.
 */
export function shareablePackage(record: ReusableIdentityRecord): SharedIdentityPackage {
  if (record.reviewAnswer !== 'GREEN') throw new Error('Only a passed identity check can be shared')
  if (record.withdrawnAt !== null) throw new Error('Sharing has been stopped for this identity')
  if (Number.isNaN(Date.parse(record.verifiedAt))) throw new Error('The date the identity passed is not valid')
  const documents = record.documents.map((document): ReusedDocumentRef => {
    if (document.kind !== 'identity_document') throw new Error('Unknown kind of shared document')
    if (!CONTENT_TYPES.includes(document.contentType)) throw new Error('Unknown type of shared file')
    if (!/^[0-9a-f]{64}$/.test(document.sha256)) throw new Error('A shared document has no valid hash')
    return {
      kind: document.kind,
      contentType: document.contentType,
      sha256: document.sha256,
    }
  })
  return {
    reference: record.reference,
    verifiedAt: record.verifiedAt,
    reviewAnswer: 'GREEN',
    documents,
  }
}

export type ReuseConsentProblem = 'wording_changed' | 'not_agreed'

/** The consent the person gives on the receiving brokerage's link. The wording is versioned; older wording is refused. */
export function reuseConsentProblem(input: { agreed: boolean; textVersion: string; currentVersion: string }): ReuseConsentProblem | null {
  if (!input.agreed) return 'not_agreed'
  if (input.textVersion !== input.currentVersion) return 'wording_changed'
  return null
}

/**
 * The receiving organisation's own record of a share: what it received, when,
 * under which consent. Stored beside the documents and hashed onto the
 * verification row, so the record cannot change unseen.
 */
export interface ReuseReceipt {
  shareReference: string
  provider: string
  simulated: boolean
  receivedAt: string
  /** When the identity check passed, as the provider states it. */
  sourceVerifiedAt: string
  /** The provider's reference for the reusable identity, needed to stop future sharing. */
  recordReference: string
  reviewAnswer: 'GREEN'
  consent: {
    textVersion: string
    receivingOrgId: string
    receivingOrgName: string
    eventHash: string
  }
  documents: Array<ReusedDocumentRef & { path: string }>
}

export function buildReuseReceipt(input: {
  shareReference: string
  provider: string
  simulated: boolean
  receivedAt: string
  pkg: SharedIdentityPackage
  consent: ReuseReceipt['consent']
  documentPaths: Record<string, string>
}): { receipt: ReuseReceipt; hash: string } {
  const receipt: ReuseReceipt = {
    shareReference: input.shareReference,
    provider: input.provider,
    simulated: input.simulated,
    receivedAt: input.receivedAt,
    sourceVerifiedAt: input.pkg.verifiedAt,
    recordReference: input.pkg.reference,
    reviewAnswer: 'GREEN',
    consent: { ...input.consent },
    documents: input.pkg.documents.map((document) => {
      const path = input.documentPaths[document.sha256]
      if (path === undefined) throw new Error('A shared document was not stored')
      return { ...document, path }
    }),
  }
  return { receipt, hash: hashCanonical(receipt) }
}

export type ReuseOutstanding = 'screening' | 'matches' | 'risk' | 'decision'

/**
 * What the receiving officer still has to do on a reused identity. Reuse
 * covers the identity check only: screening, any possible match, the risk
 * assessment and the decision are the receiving organisation's own.
 */
export function reusedIdentityOutstanding(input: { screened: boolean; openMatches: number; riskAssessed: boolean; decided: boolean }): ReuseOutstanding[] {
  const outstanding: ReuseOutstanding[] = []
  if (!input.screened) outstanding.push('screening')
  if (input.openMatches > 0) outstanding.push('matches')
  if (!input.riskAssessed) outstanding.push('risk')
  if (!input.decided) outstanding.push('decision')
  return outstanding
}
