/**
 * Pure readings of Sumsub answers into our own model: AML hits into candidate
 * matches, our ownership roles into Sumsub beneficiary roles, a sector pack's
 * document requirements into Sumsub document types, and which webhooks come
 * from ongoing monitoring.
 *
 * Every Sumsub value named here was read on docs.sumsub.com on
 * 10 December 2026, and each carries the page it came from. Where the docs
 * do not settle how a value maps to ours, the mapping is our reading and an
 * open question says so.
 */
import { hashCanonical } from './hash'
import { alphaThreeFor } from './iso3166'
import { normaliseName } from './names'
import { nameSimilarity, SCREENING_THRESHOLDS, type CandidateMatch, type MatchReason } from './screening'
import type { PartyLinkRow } from './store'
import type { SumsubAmlCase, SumsubAmlHit, SumsubDocumentImage, SumsubWebhookPayload } from './sumsub'

/* AML hits ----------------------------------------------------------------- */

/**
 * The part of a hit that describes the list entry, hashed to notice when the
 * entry changes. The hit's `review` (Sumsub's or the client's own call on it)
 * and `monitoringUpdatedAt` are left out: they say who looked at the entry,
 * not what it says. Fields from https://docs.sumsub.com/reference/get-aml-case-data.
 */
export function amlHitEntry(hit: SumsubAmlHit): Record<string, unknown> {
  return {
    id: hit.id,
    name: hit.name ?? null,
    entityType: hit.entityType ?? null,
    birthDates: hit.birthDates ?? [],
    birthYears: hit.birthYears ?? [],
    riskLabels: hit.riskLabels ?? [],
    sources: (hit.sources ?? []).map((source) => ({
      type: source.type ?? null,
      name: source.name ?? null,
      url: source.url ?? null,
      startDate: source.startDate ?? null,
      endDate: source.endDate ?? null,
    })),
  }
}

/**
 * Turn the hits of an AML case into candidate matches for an officer to
 * decide. Every hit becomes a candidate, whatever Sumsub's own `matchStatus`
 * says (a resolution rule may have set `false_positive`): the software
 * recommends and a named officer decides, so a provider's call is shown to the
 * officer, never applied (open question 135).
 *
 * The score is our own name comparison of the party's name with the hit's
 * `name`. Sumsub's case carries no score of its own for most vendors.
 */
export function amlHitsToCandidates(input: {
  amlCase: SumsubAmlCase
  partyId: string
  partyName: string
  /** Where the candidates are filed: a list the contract confirms, or the provider's own list id. */
  listId: string | null
  /** Stored as the candidates' list version: the hash of the case as received. */
  listVersionHash: string | null
}): CandidateMatch[] {
  const party = normaliseName(input.partyName)
  return (input.amlCase.hits ?? []).map((hit) => {
    const entryName = hit.name ?? ''
    const score = entryName.length === 0 ? 0 : nameSimilarity(party, normaliseName(entryName))
    const reasons: MatchReason[] = [
      score === 1
        ? { code: 'name_exact', detail: 'The name is the same as the name on the provider hit.', effect: 0 }
        : { code: 'name_close', detail: 'The provider reported this hit. The name is not the same as the party name.', effect: 0 },
      { code: 'dob_not_compared', detail: 'Date of birth was not compared.', effect: 0 },
    ]
    return {
      partyId: input.partyId,
      listId: input.listId,
      listVersionHash: input.listVersionHash,
      listEntryRef: hit.id,
      listEntryHash: hashCanonical(amlHitEntry(hit)),
      score,
      nameScore: score,
      band: score >= SCREENING_THRESHOLDS.strong ? 'strong' : 'possible',
      matchedPartyName: input.partyName,
      matchedEntryName: entryName,
      reasons,
      provider: {
        name: 'sumsub',
        matchStatus: hit.review?.matchStatus ?? null,
        riskLabels: hit.riskLabels ?? [],
        sourceNames: (hit.sources ?? []).flatMap((source) => (source.name !== undefined ? [source.name] : [])),
        fromOngoingMonitoring: hit.monitoringUpdatedAt !== undefined,
      },
    }
  })
}

/* Beneficiaries ------------------------------------------------------------ */

export interface SumsubBeneficiaryRole {
  types: string[]
  subtypes?: string[]
  shareSize?: number
  natureOfControl?: string
}

/**
 * Our ownership record as Sumsub beneficiary roles, for
 * https://docs.sumsub.com/reference/link-beneficiary-to-company-kyb-20
 * ("Available values for `types` array" and "`subtypes` array").
 *
 * Our reading (open question 136):
 *  - `owner` is `ubo`, with the subtype from how control is held: `shares`
 *    is `ownershipUbo`, `voting_rights` and `other_control` are `controlUbo`
 *    (which needs `natureOfControl`, at most 255 characters),
 *    `senior_managing_official` is `substituteUbo`. With no basis recorded, no
 *    subtype is sent.
 *  - `shareholder` is `shareholder`, `director` is `director`,
 *    `signatory` is `authorizedSignatory`, `representative` is `representative`.
 *  - `shareSize` is sent when we hold a percentage.
 *  - The parties of a trust (trusts pass, 11 December 2026) are the page's
 *    four trust types: `trustee` is `trustee` ("Holds assets in a trust for
 *    the benefit of beneficiaries"), `settlor` is `trustSettlor` ("Creates a
 *    trust and transfers assets into it"), `beneficiary` is
 *    `trustBeneficiary` ("Entitled to benefit from assets held in a trust")
 *    and `protector` is `trustProtector` ("Appointed to oversee the
 *    administration of a trust to safeguard the interests of
 *    beneficiaries"). Each "Should be used exclusively for Trust flows"
 *    (same page, read 11 December 2026). The store holds these roles only
 *    beneath a trust or similar arrangement. How the trust itself is created
 *    as an applicant at Sumsub, whose `type` takes only `individual` or
 *    `company`, is open question 363.
 */
export function sumsubBeneficiaryRole(link: Pick<PartyLinkRow, 'role' | 'ownershipPercent' | 'controlBasis'>): SumsubBeneficiaryRole {
  const shareSize = link.ownershipPercent ?? undefined
  const withShare = (role: SumsubBeneficiaryRole): SumsubBeneficiaryRole => (shareSize !== undefined ? { ...role, shareSize } : role)
  switch (link.role) {
    case 'owner': {
      if (link.controlBasis === 'shares') return withShare({ types: ['ubo'], subtypes: ['ownershipUbo'] })
      if (link.controlBasis === 'voting_rights') return withShare({ types: ['ubo'], subtypes: ['controlUbo'], natureOfControl: 'Voting rights' })
      if (link.controlBasis === 'other_control') return withShare({ types: ['ubo'], subtypes: ['controlUbo'], natureOfControl: 'Control by other means' })
      if (link.controlBasis === 'senior_managing_official') return withShare({ types: ['ubo'], subtypes: ['substituteUbo'] })
      return withShare({ types: ['ubo'] })
    }
    case 'shareholder':
      return withShare({ types: ['shareholder'] })
    case 'director':
      return withShare({ types: ['director'] })
    case 'signatory':
      return withShare({ types: ['authorizedSignatory'] })
    case 'representative':
      return withShare({ types: ['representative'] })
    case 'trustee':
      return withShare({ types: ['trustee'] })
    case 'settlor':
      return withShare({ types: ['trustSettlor'] })
    case 'beneficiary':
      return withShare({ types: ['trustBeneficiary'] })
    case 'protector':
      return withShare({ types: ['trustProtector'] })
  }
}

/* Documents ---------------------------------------------------------------- */

/** One kind of Sumsub document image, by `idDocDef.idDocType` and, for company documents, `idDocSubType`. */
export interface SumsubDocumentKind {
  idDocType: string
  idDocSubType?: string
}

/**
 * The Sumsub document kinds that hold a document a sector pack asks for, by
 * the pack's document id. Values from "Supported document types" and
 * "Supported company document types" on
 * https://docs.sumsub.com/reference/add-verification-documents.
 *
 * Our reading (open question 134): an Emirates ID is an `ID_CARD`; a trade
 * licence is `COMPANY_DOC` with subtype `TRADE_LICENSE`; articles of
 * association are `COMPANY_DOC` with `INCORPORATION_ARTICLES`. A register of
 * beneficial owners has no Sumsub type that clearly matches it, so it is not
 * mapped and is never copied: the officer obtains it.
 */
export const SUMSUB_DOCUMENTS_FOR_PACK_DOCUMENT: Readonly<Record<string, readonly SumsubDocumentKind[]>> = {
  'individual.id_document': [{ idDocType: 'PASSPORT' }, { idDocType: 'ID_CARD' }],
  'company.beneficial_owner_ids': [{ idDocType: 'PASSPORT' }, { idDocType: 'ID_CARD' }],
  'company.shareholder_ids': [{ idDocType: 'PASSPORT' }, { idDocType: 'ID_CARD' }],
  'company.trade_licence': [{ idDocType: 'COMPANY_DOC', idDocSubType: 'TRADE_LICENSE' }],
  'company.articles_of_association': [{ idDocType: 'COMPANY_DOC', idDocSubType: 'INCORPORATION_ARTICLES' }],
}

/**
 * The images to copy: active (`deactivated` is not true), accepted by Sumsub's
 * own image review where it gave one (`reviewResult.reviewAnswer` is not
 * `RED`), and of a wanted kind. Fields from
 * https://docs.sumsub.com/reference/get-information-about-document-images.
 */
export function selectDocumentImages(items: readonly SumsubDocumentImage[], wanted: readonly SumsubDocumentKind[]): SumsubDocumentImage[] {
  return items.filter((item) => {
    if (item.deactivated === true) return false
    if (item.reviewResult?.reviewAnswer === 'RED') return false
    const type = item.idDocDef?.idDocType ?? null
    const subType = item.idDocDef?.idDocSubType ?? null
    return wanted.some((kind) => kind.idDocType === type && (kind.idDocSubType === undefined || kind.idDocSubType === subType))
  })
}

/* Rejections for a screening reason ------------------------------------------ */

/**
 * Rejection labels that say the person was found in screening, from
 * https://docs.sumsub.com/docs/rejection-labels (read 10 December 2026):
 * `ADVERSE_MEDIA` ("found in the adverse media"), `COMPROMISED_PERSONS`,
 * `CRIMINAL` ("involved in illegal actions"), `PEP` ("belongs to the PEP
 * category") and `SANCTIONS` ("found on sanction lists"). Which labels count
 * is our reading (open question 135).
 */
export const SUMSUB_SCREENING_REJECT_LABELS: readonly string[] = ['ADVERSE_MEDIA', 'COMPROMISED_PERSONS', 'CRIMINAL', 'PEP', 'SANCTIONS']

/**
 * The screening labels on a rejection. When there is any, the rejection is a
 * screening finding: it is held for the officer, never shown as a failed check
 * to the agent or the person, because telling them would tip them off (rule 3).
 */
export function screeningRejectLabels(labels: readonly string[]): string[] {
  return labels.filter((label) => SUMSUB_SCREENING_REJECT_LABELS.includes(label))
}

/* Webhooks ----------------------------------------------------------------- */

export type SumsubWebhookPurpose = 'review' | 'ongoing_aml' | 'other'

/**
 * What a verified webhook is about, from https://docs.sumsub.com/docs/user-verification-webhooks:
 *  - `ongoing_aml`: `reviewMode` is `ongoingAml` ("applicant review is
 *    currently in progress due to Ongoing AML monitoring"), or the type is
 *    `applicantOnHold`, which the page lists as sent on an "AML ongoing
 *    recheck" when "a new watchlist match is detected for an already approved
 *    applicant", and which is not suppressed when it repeats. An
 *    `applicantOnHold` for another cause reads the same; the AML case is then
 *    fetched and shows nothing new, so nothing is raised.
 *  - `review`: `applicantReviewed`, a final result.
 *  - `other`: everything else.
 */
export function sumsubWebhookPurpose(payload: Pick<SumsubWebhookPayload, 'type' | 'reviewMode'>): SumsubWebhookPurpose {
  if (payload.reviewMode === 'ongoingAml' || payload.type === 'applicantOnHold') return 'ongoing_aml'
  if (payload.type === 'applicantReviewed') return 'review'
  return 'other'
}

/* Which of a report's documents a party holds -------------------------------- */

/**
 * The ids of a report type's required documents (sector pack,
 * `ReportTypeDef.requiredDocuments`) that a party's own identity documents
 * answer. Our reading of the pack's ids (open question 134):
 *  - a person answers the documents for individuals (`individual.id_document`);
 *  - a person recorded as an `owner` of a company also answers
 *    `company.beneficial_owner_ids`, and one recorded as a `shareholder`
 *    answers `company.shareholder_ids`;
 *  - a company answers the company documents that are not about its people
 *    (ids not ending in `_ids`).
 */
export function packDocumentsForParty(
  documents: ReadonlyArray<{ id: string; appliesTo: string }>,
  party: { kind: 'individual' | 'company' | 'legal_arrangement'; ownerRoles: ReadonlyArray<PartyLinkRow['role']> },
): string[] {
  const ids = new Set<string>()
  for (const document of documents) {
    if (party.kind === 'individual') {
      if (document.appliesTo === 'individual') ids.add(document.id)
      if (document.id === 'company.beneficial_owner_ids' && party.ownerRoles.includes('owner')) ids.add(document.id)
      if (document.id === 'company.shareholder_ids' && party.ownerRoles.includes('shareholder')) ids.add(document.id)
    } else if (party.kind === 'company' && document.appliesTo === 'company' && !document.id.endsWith('_ids')) {
      ids.add(document.id)
    }
  }
  return [...ids]
}

/* A company applicant's company data ----------------------------------------- */

/**
 * `fixedInfo.companyInfo` for a company applicant. The create applicant page
 * (https://docs.sumsub.com/reference/create-applicant, "Specifics of creating
 * company applicants", read 11 December 2026) says: "When creating a company
 * applicant, make sure to provide a `fixedInfo.companyInfo` object within the
 * request", and its `companyInfo` arguments table marks two fields required:
 * `companyName` ("The name of the company. There is no length limit for this
 * field.") and `country` ("ISO 3166-1 alpha-3 code of the country where the
 * company is legally registered (for example, `DEU` or `GBR`)"). Only those
 * two are built here: the record holds nothing else the table names.
 */
export type SumsubCompanyInfo = {
  companyName: string
  country: string
}

/**
 * Why a company's data cannot be sent. `no_name`: the record has no name.
 * `no_country`: the record has no country. `unknown_country`: the record's
 * code is not an officially assigned ISO 3166-1 code (./iso3166.ts), so it
 * has no alpha-3 code to send and none is guessed.
 */
export type SumsubCompanyInfoRefusal = 'no_name' | 'no_country' | 'unknown_country'

export type SumsubCompanyInfoResult = { ok: true; companyInfo: SumsubCompanyInfo } | { ok: false; refusal: SumsubCompanyInfoRefusal }

/**
 * Build `companyInfo` from our record: the company's name as recorded, and
 * its two-letter country turned into the alpha-3 code Sumsub asks for.
 *
 * Our record has no country of registration. The caller passes the
 * company's residence country in its place until the owner says whether it
 * may stand in (open question 377); this function does not know which field
 * it was given.
 */
export function sumsubCompanyInfo(input: { companyName: string | null | undefined; countryAlpha2: string | null | undefined }): SumsubCompanyInfoResult {
  const companyName = (input.companyName ?? '').trim()
  if (companyName.length === 0) return { ok: false, refusal: 'no_name' }
  const given = (input.countryAlpha2 ?? '').trim()
  if (given.length === 0) return { ok: false, refusal: 'no_country' }
  const country = alphaThreeFor(given)
  if (country === null) return { ok: false, refusal: 'unknown_country' }
  return { ok: true, companyInfo: { companyName, country } }
}

export type IdentityStartPrecheck = { ok: true; companyInfo: SumsubCompanyInfo | null } | { ok: false; refusal: SumsubCompanyInfoRefusal }

/**
 * Whether an identity check may be started for a party, before anything is
 * sent: the one rule both identity gateways apply (the Sumsub gateway and the
 * local simulator), so local mode refuses exactly what production would.
 *
 * Only a new company applicant is checked. Create applicant asks a company
 * for `fixedInfo.companyInfo` (https://docs.sumsub.com/reference/create-applicant,
 * "Specifics of creating company applicants", read 11 December 2026); an
 * individual sends none, and a party that already has an applicant
 * (`existingReference`) is not created again, so nothing is built for it.
 * A trust (`legal_arrangement`) is created with no company data, as before
 * (open question 363).
 */
export function identityStartPrecheck(input: {
  partyKind: string
  existingReference: string | null | undefined
  displayName: string | null | undefined
  residenceCountry: string | null | undefined
}): IdentityStartPrecheck {
  if (input.partyKind !== 'company') return { ok: true, companyInfo: null }
  if (input.existingReference !== null && input.existingReference !== undefined) return { ok: true, companyInfo: null }
  const built = sumsubCompanyInfo({ companyName: input.displayName, countryAlpha2: input.residenceCountry })
  return built.ok ? { ok: true, companyInfo: built.companyInfo } : built
}
