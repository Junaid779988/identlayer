/**
 * The real identity gateway: a thin wrapper over the signed Sumsub client in
 * @identlayer/core, which implements only endpoints read on docs.sumsub.com.
 *
 * Config, all from the environment:
 *   SUMSUB_APP_TOKEN, SUMSUB_SECRET_KEY   API credentials
 *   SUMSUB_WEBHOOK_SECRET                 used by /api/webhooks/sumsub
 *   SUMSUB_LEVEL_<PARTY KIND>_<TIER>      level names, for example
 *                                         SUMSUB_LEVEL_INDIVIDUAL_STANDARD,
 *                                         SUMSUB_LEVEL_COMPANY_ENHANCED
 *   SUMSUB_SCREENING_LISTS                optional: the sector pack's list ids
 *                                         (comma separated) the Sumsub
 *                                         contract confirms its screening
 *                                         covers. Empty until the contract
 *                                         says so (open question 132).
 *
 * Nothing here has been run against a live Sumsub account (open question 22).
 * Pages read for this file, 10 December 2026:
 *   https://docs.sumsub.com/reference/get-aml-case-data
 *   https://docs.sumsub.com/reference/link-beneficiary-to-company-kyb-20
 *   https://docs.sumsub.com/reference/get-information-about-document-images
 *   https://docs.sumsub.com/reference/get-document-images
 *   https://docs.sumsub.com/reference/add-verification-documents (document types)
 * And for the sumsub screens pass, 10 December 2026:
 *   https://docs.sumsub.com/reference/generate-websdk-external-link (redirect)
 *   https://docs.sumsub.com/reference/generate-access-token
 *   https://docs.sumsub.com/docs/get-started-with-web-sdk
 *   https://docs.sumsub.com/reference/get-applicant-data (beneficiaries)
 * And for the company applicant pass, 11 December 2026:
 *   https://docs.sumsub.com/reference/create-applicant (fixedInfo.companyInfo)
 */
import {
  amlHitsToCandidates,
  createSumsubClient,
  hashSumsubResult,
  readCompanyBeneficiaries,
  resolveLevelName,
  screeningRejectLabels,
  selectDocumentImages,
  SUMSUB_DOCUMENTS_FOR_PACK_DOCUMENT,
  sumsubBeneficiaryRole,
  sumsubCompanyInfo,
  SumsubApiError,
  type SumsubCompanyInfo,
  type SumsubClient,
  type SumsubFetch,
  type SumsubLevelConfig,
} from '@identlayer/core'
import { NotConfiguredError, ProviderInputRefusedError, type IdentityGateway, type PartyKind, type ProviderDocument, type RiskTier } from './types'

export const SUMSUB_PROVIDER = 'sumsub'

/**
 * How long a hosted check link lives, in seconds. This is our choice, not a
 * Sumsub rule: long enough to finish on a phone, short enough to go stale.
 */
export const WEBSDK_LINK_TTL_SECONDS = 1800

/**
 * How long an access token for the embedded WebSDK lives, in seconds. The
 * docs' default is 600 ("Default value is 10 mins",
 * https://docs.sumsub.com/reference/generate-access-token); we ask for it
 * explicitly. The SDK asks for a new one through its expiration handler
 * ("token update callback, must return Promise",
 * https://docs.sumsub.com/docs/get-started-with-web-sdk).
 */
export const WEBSDK_ACCESS_TOKEN_TTL_SECONDS = 600

/** "Maximum length is 1024 characters" for `redirect.successUrl` (generate-websdk-external-link). */
export const WEBSDK_REDIRECT_URL_MAX = 1024

const PARTY_KINDS: readonly PartyKind[] = ['individual', 'company', 'legal_arrangement']
const RISK_TIERS: readonly RiskTier[] = ['standard', 'enhanced']

export function sumsubLevelEnvName(partyKind: PartyKind, riskTier: RiskTier): string {
  return `SUMSUB_LEVEL_${partyKind.toUpperCase()}_${riskTier.toUpperCase()}`
}

/** Level names per party type and risk tier. A level that is not set stays undefined and fails loudly when asked for. */
export function sumsubLevelsFromEnv(env: NodeJS.ProcessEnv = process.env): SumsubLevelConfig {
  const levels: Record<string, Record<string, string | undefined>> = {}
  for (const kind of PARTY_KINDS) {
    const tiers: Record<string, string | undefined> = {}
    for (const tier of RISK_TIERS) tiers[tier] = env[sumsubLevelEnvName(kind, tier)]
    levels[kind] = tiers
  }
  return levels
}

/** The list id provider candidates are filed under when no pack list is confirmed (runScreening's `provider:` prefix). */
export const SUMSUB_PROVIDER_LIST_ID = `provider:${SUMSUB_PROVIDER}`

/** The pack list ids the contract confirms Sumsub's screening covers, from SUMSUB_SCREENING_LISTS. */
export function sumsubListsCoveredFromEnv(env: NodeJS.ProcessEnv = process.env): string[] {
  return (env['SUMSUB_SCREENING_LISTS'] ?? '')
    .split(',')
    .map((item) => item.trim())
    .filter((item) => item.length > 0)
}

export interface SumsubGatewayOptions {
  env?: NodeJS.ProcessEnv
  /** Injected in tests. Defaults to a client built from the environment on first use. */
  client?: SumsubClient
  /** Injected in tests to reach a fake Sumsub server. Defaults to the global fetch. */
  fetch?: SumsubFetch
  /** Clock for request signatures, injected in tests. */
  now?: () => number
}

export function createSumsubIdentityGateway(options: SumsubGatewayOptions = {}): IdentityGateway {
  const env = options.env ?? process.env
  const clock = options.now ?? (() => Date.now())
  let client = options.client
  const sumsub = (): SumsubClient => {
    if (client !== undefined) return client
    const appToken = env['SUMSUB_APP_TOKEN']
    const secretKey = env['SUMSUB_SECRET_KEY']
    if (!appToken || !secretKey) throw new NotConfiguredError('Sumsub (SUMSUB_APP_TOKEN and SUMSUB_SECRET_KEY)')
    client = createSumsubClient({ appToken, secretKey, fetch: options.fetch ?? ((url, init) => fetch(url, init)), ...(options.now ? { now: options.now } : {}) })
    return client
  }

  return {
    provider: SUMSUB_PROVIDER,
    simulated: false,
    async startCheck(input) {
      const levelName = resolveLevelName(sumsubLevelsFromEnv(env), input.partyKind, input.riskTier)
      let reference = input.existingReference ?? null
      if (reference === null) {
        /*
         * "When creating a company applicant, make sure to provide a
         * `fixedInfo.companyInfo` object within the request", with
         * `companyName` and `country` (an "ISO 3166-1 alpha-3 code of the
         * country where the company is legally registered") required
         * (https://docs.sumsub.com/reference/create-applicant, "Specifics of
         * creating company applicants", read 11 December 2026). Our record
         * has no country of registration: the residence country stands in
         * until the owner answers open question 377. A company whose name or
         * country cannot be sent is refused here, before any applicant is
         * created (core sumsubCompanyInfo).
         */
        let fixedInfo: { fixedInfo: { companyInfo: SumsubCompanyInfo } } | Record<string, never> = {}
        if (input.partyKind === 'company') {
          const built = sumsubCompanyInfo({ companyName: input.displayName, countryAlpha2: input.residenceCountry })
          if (!built.ok) throw new ProviderInputRefusedError(built.refusal, `Sumsub needs the company's name and an ISO 3166-1 country to create a company applicant (${built.refusal})`)
          fixedInfo = { fixedInfo: { companyInfo: built.companyInfo } }
        }
        const applicant = await sumsub().createApplicant({
          levelName,
          externalUserId: input.partyId,
          /*
           * Create applicant takes `type` `individual` or `company` and states
           * no default (https://docs.sumsub.com/reference/create-applicant,
           * read 11 December 2026). For a trust it is left out, as before:
           * whether Sumsub creates a trust as a `company` applicant, by its
           * level, or another way is open question 363. Its parties are
           * linked with the trust types (core sumsubBeneficiaryRole).
           */
          ...(input.partyKind === 'legal_arrangement' ? {} : { type: input.partyKind }),
          lang: input.lang,
          ...fixedInfo,
        })
        reference = applicant.id
      }
      /*
       * Generate external WebSDK link:
       * POST /resources/sdkIntegrations/levels/-/websdkLink
       * (https://docs.sumsub.com/reference/generate-websdk-external-link, read
       * 10 December 2026). `redirect` "Specifies redirect behavior after an
       * applicant completes verification" and its `successUrl` ("Redirect URL
       * after successful verification", at most 1024 characters) is
       * required within it. We send the party's own link, so the person
       * returns to it. No `rejectUrl`: "If omitted, applicants are not
       * redirected on rejection", and the link page shows them where they
       * stand when they come back. A return address over the limit is left
       * out rather than cut.
       */
      const returnUrl = input.returnUrl ?? null
      const redirect = returnUrl !== null && returnUrl.length > 0 && returnUrl.length <= WEBSDK_REDIRECT_URL_MAX ? { redirect: { successUrl: returnUrl } } : {}
      const link = await sumsub().generateWebSdkLink({
        levelName,
        ttlInSecs: WEBSDK_LINK_TTL_SECONDS,
        userId: input.partyId,
        lang: input.lang,
        ...redirect,
      })
      return { provider: SUMSUB_PROVIDER, providerReference: reference, level: levelName, hostedUrl: link.url, label: null }
    },
    async fetchResult(input) {
      const status = await sumsub().getApplicantReviewStatus(input.providerReference)
      const completed = status.reviewStatus === 'completed'
      const answer = status.reviewResult?.reviewAnswer
      const rejectType = status.reviewResult?.reviewRejectType
      /*
       * A rejection with a screening label (https://docs.sumsub.com/docs/rejection-labels:
       * SANCTIONS, PEP, ADVERSE_MEDIA, CRIMINAL, COMPROMISED_PERSONS) is a
       * screening finding. It is held for the officer and given as pending:
       * a failed check would tell the agent and the person (rule 3).
       */
      const screeningLabels = completed && answer === 'RED' ? screeningRejectLabels(status.reviewResult?.rejectLabels ?? []) : []
      if (screeningLabels.length > 0) {
        return {
          status: 'pending',
          reviewAnswer: null,
          rejectLabels: [],
          rejectType: null,
          resultHash: hashSumsubResult(status),
          label: null,
          heldForOfficer: { reason: 'screening_rejection', labels: screeningLabels },
        }
      }
      return {
        status: completed ? 'completed' : 'pending',
        /* "reviewAnswer affects the applicant only when reviewStatus: completed." */
        reviewAnswer: completed && (answer === 'GREEN' || answer === 'RED') ? answer : null,
        rejectLabels: completed ? (status.reviewResult?.rejectLabels ?? []) : [],
        /* `reviewRejectType` is one of the documented reviewResult attributes. Anything other than its two values is kept as "not said". */
        rejectType: completed && answer === 'RED' && (rejectType === 'RETRY' || rejectType === 'FINAL') ? rejectType : null,
        resultHash: hashSumsubResult(status),
        label: null,
      }
    },
    async screen(input) {
      /*
       * The provider's screening is the applicant's AML case:
       * GET /resources/api/applicants/{applicantId}/amlCase
       * (https://docs.sumsub.com/reference/get-aml-case-data). Sumsub runs it
       * as a step of the level; the app does not start one (the paid
       * "Run AML check" is in the client and called by nothing, open
       * question 133).
       */
      if (input.providerReference === null) {
        return { status: 'not_available', provider: SUMSUB_PROVIDER, reason: 'The party has no Sumsub applicant yet, so there is no AML case to read.' }
      }
      let amlCase
      try {
        amlCase = await sumsub().getAmlCase(input.providerReference)
      } catch (error) {
        /* The page's error example is a 404 "HTTP 404 Not Found". Read as "no case yet" (open question 132). */
        if (error instanceof SumsubApiError && error.status === 404) {
          return { status: 'not_available', provider: SUMSUB_PROVIDER, reason: 'Sumsub holds no AML case for this applicant yet.' }
        }
        throw error
      }
      /*
       * The AML case has no version or "updated at" of its own (only
       * `createdAt`, and per hit `monitoringUpdatedAt` and
       * `review.modifiedAt`, to the second; https://docs.sumsub.com/reference/get-aml-case-data,
       * read 10 December 2026), and a hit that is gone takes its times with
       * it. So the answer is versioned by when it reached us, read right
       * after the response (open question 147).
       */
      const observedAt = new Date(clock()).toISOString()
      const resultHash = hashSumsubResult(amlCase)
      const matches = amlHitsToCandidates({
        amlCase,
        partyId: input.partyId,
        partyName: input.names[0] ?? '',
        listId: SUMSUB_PROVIDER_LIST_ID,
        listVersionHash: resultHash,
      })
      /*
       * Sumsub's hits do not say which of the pack's lists they come from. So
       * a list the contract confirms is claimed as covered only when the case
       * has no hit at all: with any hit, every list stays unclaimed and the
       * hits are filed under the provider's own list for the officer.
       */
      const listsCovered = matches.length === 0 ? sumsubListsCoveredFromEnv(env) : []
      return { status: 'completed', provider: SUMSUB_PROVIDER, listsCovered, matches, resultHash, label: null, observedAt }
    },
    async linkOwner(input) {
      /*
       * Link existing applicant as beneficiary:
       * POST /resources/applicants/{companyApplicantId}/fixedInfo/companyInfo/beneficiaries
       * with `applicantId` and `types`, and no `beneficiaryInfo`
       * (https://docs.sumsub.com/reference/link-beneficiary-to-company-kyb-20).
       */
      const role = sumsubBeneficiaryRole(input)
      const linked = await sumsub().linkBeneficiary(input.companyReference, { applicantId: input.ownerReference, ...role })
      return { beneficiaryId: linked.id ?? null }
    },
    async linkedOwners(companyReference) {
      /*
       * Get applicant data: GET /resources/applicants/{applicantId}/one
       * (https://docs.sumsub.com/reference/get-applicant-data); the company's
       * beneficiaries are `info.companyInfo.beneficiaries`, each with its
       * `applicantId` (readCompanyBeneficiaries in core).
       */
      const company = await sumsub().getApplicantData(companyReference)
      return readCompanyBeneficiaries(company)
        .map((beneficiary) => beneficiary.applicantId)
        .filter((id): id is string => typeof id === 'string' && id.length > 0)
    },
    async sdkAccessToken(input) {
      /*
       * Generate access token: POST /resources/accessTokens/sdk
       * (https://docs.sumsub.com/reference/generate-access-token, read
       * 10 December 2026): "When integrating the WebSDK or MobileSDK, where
       * access token authentication is required". `userId` "correlates to
       * the externalUserId of the applicant", which is our party id
       * (createApplicant above). The backend makes the token "to be passed to
       * the WebSDK during initialization"
       * (https://docs.sumsub.com/docs/get-started-with-web-sdk).
       */
      const levelName = resolveLevelName(sumsubLevelsFromEnv(env), input.partyKind, input.riskTier)
      const token = await sumsub().generateAccessToken({ userId: input.partyId, levelName, ttlInSecs: WEBSDK_ACCESS_TOKEN_TTL_SECONDS })
      return { token: token.token, ttlInSecs: WEBSDK_ACCESS_TOKEN_TTL_SECONDS }
    },
    async fetchDocuments(input) {
      const wanted = input.packDocumentIds.flatMap((packDocumentId) => (SUMSUB_DOCUMENTS_FOR_PACK_DOCUMENT[packDocumentId] ?? []).map((kind) => ({ packDocumentId, kind })))
      if (wanted.length === 0) return []
      const images = await sumsub().getDocumentImages(input.providerReference)
      const documents: ProviderDocument[] = []
      for (const { packDocumentId, kind } of wanted) {
        for (const image of selectDocumentImages(images.items, [kind])) {
          /* One image can answer several of the pack's documents (an owner's ID card is both their own and the company's owner ID). It is fetched once. */
          const known = documents.find((document) => document.providerImageId === image.id)
          if (known !== undefined) {
            if (!known.packDocumentIds.includes(packDocumentId)) known.packDocumentIds.push(packDocumentId)
            continue
          }
          const content = await sumsub().downloadDocumentImage(input.providerReference, image.id)
          documents.push({
            providerImageId: image.id,
            packDocumentIds: [packDocumentId],
            idDocType: image.idDocDef?.idDocType ?? null,
            idDocSubType: image.idDocDef?.idDocSubType ?? null,
            country: image.idDocDef?.country ?? null,
            contentType: content.contentType,
            bytes: content.bytes,
          })
        }
      }
      return documents
    },
  }
}
