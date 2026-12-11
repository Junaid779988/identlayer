/**
 * Signed Sumsub API client and webhook check.
 *
 * Every endpoint, header and field here was read on docs.sumsub.com on
 * 8 December 2026, and each carries the page it came from. Nothing else is
 * implemented. Level names are never written in code: they come from config
 * (brief, section 12).
 *
 * No network at import time: `fetch` is passed in, so tests run offline.
 * No personal data in errors: SumsubApiError messages carry only the status,
 * Sumsub's error name and its correlation id.
 */
import { createHmac, timingSafeEqual } from 'node:crypto'
import { z } from 'zod'
import { hashCanonical, sha256Hex } from './hash'

/* Request signing */

/**
 * The API host shown in every request example and OpenAPI definition, for
 * example https://docs.sumsub.com/reference/generate-access-token
 * ("servers": "https://api.sumsub.com"). Config may override it.
 */
export const SUMSUB_API_BASE_URL = 'https://api.sumsub.com'

/**
 * Header names from https://docs.sumsub.com/reference/authentication
 * ("Make requests"): `X-App-Token` is the app token, `X-App-Access-Sig` is the
 * request signature "in the HEX format and lowercase", `X-App-Access-Ts` is
 * "a number of seconds since Unix Epoch in UTC".
 */
export const SUMSUB_HEADERS = {
  appToken: 'X-App-Token',
  signature: 'X-App-Access-Sig',
  timestamp: 'X-App-Access-Ts',
} as const

export type SumsubMethod = 'GET' | 'POST'

/**
 * Request signature, from https://docs.sumsub.com/reference/authentication
 * ("Sign requests"): HMAC-SHA256 with the secret key over the concatenation of
 *   1. the value of the X-App-Access-Ts header as a string,
 *   2. the HTTP method in uppercase,
 *   3. the request URI without the host, starting with a slash and including
 *      all query parameters,
 *   4. the request body exactly as sent, omitted when there is no body.
 * The page's example string is
 *   1607551635POST/resources/accessTokens/sdk{"ttlInSecs": 600, ...}
 */
export function signSumsubRequest(input: {
  secretKey: string
  /** Seconds since the Unix epoch, as sent in X-App-Access-Ts. */
  ts: string
  method: SumsubMethod
  /** Path with query, starting with a slash. */
  pathWithQuery: string
  /** The exact body string sent, or undefined when there is none. */
  body?: string
}): string {
  if (!input.pathWithQuery.startsWith('/')) throw new Error('The signed path must start with a slash')
  const hmac = createHmac('sha256', input.secretKey)
  hmac.update(input.ts + input.method + input.pathWithQuery, 'utf8')
  if (input.body !== undefined) hmac.update(input.body, 'utf8')
  return hmac.digest('hex')
}

/* Config */

export interface SumsubResponse {
  ok: boolean
  status: number
  text(): Promise<string>
  /** Needed only for binary answers (document images). The global fetch Response has it. */
  arrayBuffer?(): Promise<ArrayBuffer>
  /** Needed only for binary answers, to read `Content-Type`. The global fetch Response has it. */
  headers?: { get(name: string): string | null }
}

/** The part of `fetch` the client uses. The global fetch fits. */
export type SumsubFetch = (
  url: string,
  init: { method: SumsubMethod; headers: Record<string, string>; body?: string },
) => Promise<SumsubResponse>

export interface SumsubConfig {
  appToken: string
  secretKey: string
  fetch: SumsubFetch
  /** Defaults to SUMSUB_API_BASE_URL. Must be https. */
  baseUrl?: string
  /** Clock in milliseconds since the epoch. Defaults to Date.now. The docs require it to be within 1 minute of server time. */
  now?: () => number
}

/**
 * Level names per party type and risk tier, filled from environment variables
 * by the app. The keys are ours. The values are the level names created in
 * the Sumsub dashboard, which are case-sensitive
 * (https://docs.sumsub.com/reference/generate-access-token, `levelName`).
 */
export type SumsubLevelConfig = Readonly<Record<string, Readonly<Record<string, string | undefined>> | undefined>>

/** Look up a level name from config, and fail loudly when it is not set. */
export function resolveLevelName(levels: SumsubLevelConfig, partyType: string, riskTier: string): string {
  const name = levels[partyType]?.[riskTier]
  if (name === undefined || name.trim().length === 0) {
    throw new Error(`No Sumsub level is configured for party type "${partyType}" and risk tier "${riskTier}"`)
  }
  return name
}

/* Errors */

/**
 * Error body fields as shown in the failure example on
 * https://docs.sumsub.com/reference/generate-access-token
 * (`description`, `code`, `correlationId`, `errorCode`, `errorName`).
 */
const errorBodySchema = z.looseObject({
  description: z.string().optional(),
  code: z.number().optional(),
  correlationId: z.string().optional(),
  errorCode: z.number().optional(),
  errorName: z.string().optional(),
})

function shortLine(text: string | undefined): string | null {
  if (text === undefined) return null
  return text.replace(/[\u0000-\u001f\u007f]+/g, ' ').slice(0, 120)
}

export class SumsubApiError extends Error {
  readonly status: number
  readonly errorCode: number | null
  readonly errorName: string | null
  readonly correlationId: string | null
  /** Sumsub's description. Kept off the message because it may quote request data. Do not log it. */
  readonly description: string | null
  constructor(status: number, body: z.infer<typeof errorBodySchema> | null) {
    /* Both go into the message, so they are cut to a short single line first. */
    const errorName = shortLine(body?.errorName)
    const correlationId = shortLine(body?.correlationId)
    super(
      `Sumsub request failed with status ${status}` +
        (errorName !== null ? ` (${errorName})` : '') +
        (correlationId !== null ? `, correlation id ${correlationId}` : ''),
    )
    this.name = 'SumsubApiError'
    this.status = status
    this.errorCode = body?.errorCode ?? null
    this.errorName = errorName
    this.correlationId = correlationId
    this.description = body?.description ?? null
    /* Loggers and console.error print an error's enumerable fields. Keep this one out of them. */
    Object.defineProperty(this, 'description', { enumerable: false })
  }
}

/* Request and response shapes. Only documented fields are named. Other fields pass through untouched. */

/** Review result fields from https://docs.sumsub.com/reference/get-applicant-review-status ("reviewResult attributes"). */
const reviewResultSchema = z.looseObject({
  reviewAnswer: z.string().optional(),
  rejectLabels: z.array(z.string()).optional(),
  reviewRejectType: z.string().optional(),
  clientComment: z.string().optional(),
  moderationComment: z.string().optional(),
  buttonIds: z.array(z.string()).optional(),
})

/**
 * Review statuses from https://docs.sumsub.com/reference/get-applicant-review-status ("Review statuses").
 * The response field is typed as a plain string so a status added later does not break parsing.
 */
export const SUMSUB_REVIEW_STATUSES = [
  'init',
  'pending',
  'prechecked',
  'queued',
  'completed',
  'onHold',
  'awaitingService',
  'awaitingUser',
] as const

/** Root variables from https://docs.sumsub.com/reference/get-applicant-review-status ("Root variables"). */
const reviewStatusSchema = z.looseObject({
  reviewId: z.string().optional(),
  levelName: z.string().optional(),
  attemptId: z.string().optional(),
  attemptCnt: z.number().optional(),
  createDate: z.string().optional(),
  reviewDate: z.string().optional(),
  reviewResult: reviewResultSchema.optional(),
  reviewStatus: z.string(),
})
export type SumsubReviewStatus = z.infer<typeof reviewStatusSchema>

/**
 * Applicant profile. `id` and `externalUserId` are in every response example on
 * https://docs.sumsub.com/reference/get-applicant-data. The rest of the profile
 * is large and depends on the level, so it passes through unparsed.
 */
const applicantSchema = z.looseObject({
  id: z.string(),
  externalUserId: z.string().optional(),
  createdAt: z.string().optional(),
  inspectionId: z.string().optional(),
})
export type SumsubApplicant = z.infer<typeof applicantSchema>

/** Response of https://docs.sumsub.com/reference/generate-access-token ("Response explained"): `token` and `userId`. */
const accessTokenSchema = z.looseObject({ token: z.string(), userId: z.string().optional() })
export type SumsubAccessToken = z.infer<typeof accessTokenSchema>

/** Response of https://docs.sumsub.com/reference/generate-websdk-external-link ("Response explained"): `url`. */
const webSdkLinkSchema = z.looseObject({ url: z.string() })
export type SumsubWebSdkLink = z.infer<typeof webSdkLinkSchema>

/**
 * Response of https://docs.sumsub.com/reference/link-beneficiary-to-company-kyb-20 ("Root variables"):
 * `id` is the beneficiary identifier, `applicantId` is present when a profile exists or was created.
 */
const linkedBeneficiarySchema = z.looseObject({ id: z.string().optional(), applicantId: z.string().optional() })
export type SumsubLinkedBeneficiary = z.infer<typeof linkedBeneficiarySchema>

export interface CreateApplicantInput {
  /** Query parameter `levelName`, required. Comes from config. */
  levelName: string
  /** Body field `externalUserId`, required: our own id for the party. */
  externalUserId: string
  /**
   * `individual` or `company`, the only two values
   * https://docs.sumsub.com/reference/create-applicant lists ("Defines the
   * applicant type. Added automatically when the applicant is created."). The
   * page states no default and does not say the level sets it (read again 11
   * December 2026, trusts pass). Left out for a trust: open question 363.
   */
  type?: 'individual' | 'company'
  email?: string
  phone?: string
  /** Two-letter ISO 639-1 language code. */
  lang?: string
  /**
   * Data the applicant gave us, for cross-validation. Field names are Sumsub's.
   * For a `company` applicant it must hold `companyInfo` with `companyName`
   * and an alpha-3 `country` ("When creating a company applicant, make sure
   * to provide a `fixedInfo.companyInfo` object within the request",
   * https://docs.sumsub.com/reference/create-applicant, read 11 December
   * 2026; built by sumsubCompanyInfo in ./sumsub-mapping.ts).
   */
  fixedInfo?: { companyInfo?: { companyName: string; country: string; [field: string]: unknown }; [field: string]: unknown }
  sourceKey?: string
  metadata?: Array<{ key: string; value: string }>
}

export interface GenerateAccessTokenInput {
  /** Our id for the party: "It correlates to the externalUserId of the applicant". */
  userId: string
  levelName: string
  /** Token lifetime in seconds. The docs give 600 as the default. */
  ttlInSecs?: number
  applicantIdentifiers?: { email?: string; phone?: string }
}

export interface GenerateWebSdkLinkInput {
  levelName: string
  /** Link lifetime in seconds, required by the docs. Values over 2592000 (30 days) are capped by Sumsub without an error. */
  ttlInSecs: number
  userId?: string
  applicantIdentifiers?: { email?: string; phone?: string }
  redirect?: { successUrl: string; rejectUrl?: string; signKey?: string; allowedQueryParams?: string[] }
  /** Query parameter `lang`: SDK language as an ISO 639-1 code. */
  lang?: string
  /** Query parameter `customizationName`. */
  customizationName?: string
  /** Query parameter `translationName`. */
  translationName?: string
}

export interface LinkBeneficiaryInput {
  /** The beneficiary's existing applicant id. Give this or `beneficiaryInfo`, never both. */
  applicantId?: string
  /** Roles, required. Values are Sumsub's, for example `shareholder`, `ubo`, `director`, `representative`. */
  types: string[]
  /** Only with `ubo` in `types`: `ownershipUbo`, `controlUbo`, `substituteUbo`. */
  subtypes?: string[]
  /** Free text, at most 255 characters. Required by Sumsub when `subtypes` includes `controlUbo`. */
  natureOfControl?: string
  /** Ownership percentage. */
  shareSize?: number
  /** Data of a beneficiary with no profile yet. Field names are Sumsub's. */
  beneficiaryInfo?: Record<string, unknown>
}

/**
 * AML case, from https://docs.sumsub.com/reference/get-aml-case-data
 * (read 10 December 2026, "Response explained" and both response examples).
 * Root: `id`, `createdAt` (`YYYY-MM-DD HH:MM:SS`, UTC), `targetEntityType`
 * (always `applicant`), `targetEntityId`, `vendorAttribution`,
 * `ongoingMonitoring.enabled`, `review.reviewAnswer` (`RED`, `YELLOW`,
 * `GREEN`), `riskLabels`, `hits`. Vendor specific blocks (`quantifindInfo`)
 * pass through unparsed.
 */
const amlHitSourceSchema = z.looseObject({
  /** `watchlist`, `media` or `related`. */
  type: z.string().optional(),
  url: z.string().optional(),
  name: z.string().optional(),
  startDate: z.string().optional(),
  endDate: z.string().optional(),
  publishedDate: z.string().optional(),
  title: z.string().optional(),
  annotation: z.string().optional(),
})
const amlHitSchema = z.looseObject({
  /** The hit id (`hitId`), "required for updating the hit review". */
  id: z.string(),
  name: z.string().optional(),
  /** `individual` or `company`. */
  entityType: z.string().optional(),
  birthDates: z.array(z.string()).optional(),
  birthYears: z.array(z.string()).optional(),
  /** "UTC time the ongoing monitoring result was last updated". Present on hits that came from ongoing monitoring. */
  monitoringUpdatedAt: z.string().optional(),
  sources: z.array(amlHitSourceSchema).optional(),
  review: z
    .looseObject({
      /** `unknown`, `potential_match`, `false_positive` or `true_positive`. */
      matchStatus: z.string().optional(),
      whitelisted: z.boolean().optional(),
      modifiedAt: z.string().optional(),
      reviewerName: z.string().optional(),
      ruleId: z.string().optional(),
      rulesChainId: z.string().optional(),
    })
    .optional(),
  riskLabels: z.array(z.string()).optional(),
})
export type SumsubAmlHit = z.infer<typeof amlHitSchema>
const amlCaseSchema = z.looseObject({
  id: z.string(),
  createdAt: z.string().optional(),
  targetEntityType: z.string().optional(),
  targetEntityId: z.string().optional(),
  vendorAttribution: z.string().optional(),
  ongoingMonitoring: z.looseObject({ enabled: z.boolean().optional() }).optional(),
  review: z.looseObject({ reviewAnswer: z.string().optional() }).optional(),
  riskLabels: z.array(z.string()).optional(),
  hits: z.array(amlHitSchema).optional(),
})
export type SumsubAmlCase = z.infer<typeof amlCaseSchema>

/** The success answer of https://docs.sumsub.com/reference/run-aml-check: `{ "ok": 1 }`. */
const okSchema = z.looseObject({ ok: z.number() })

/**
 * Image list, from https://docs.sumsub.com/reference/get-information-about-document-images
 * (read 10 December 2026, "Response explained" and the response example):
 * `items` and `totalItems`; each item has `id`, `previewId`, `addedDate`,
 * `fileMetadata` (`fileName`, `fileType`, `fileSize`, `resolution`),
 * `idDocDef` (`country` alpha-3, `idDocType`, `idDocSubType`), `reviewResult`,
 * `attemptId`, `source` and `deactivated`.
 */
const documentImageSchema = z.looseObject({
  id: z.string(),
  previewId: z.string().optional(),
  addedDate: z.string().optional(),
  fileMetadata: z
    .looseObject({ fileName: z.string().optional(), fileType: z.string().optional(), fileSize: z.number().optional() })
    .optional(),
  idDocDef: z
    .looseObject({ country: z.string().nullish(), idDocType: z.string().nullish(), idDocSubType: z.string().nullish() })
    .optional(),
  reviewResult: reviewResultSchema.optional(),
  attemptId: z.string().optional(),
  source: z.string().optional(),
  deactivated: z.boolean().optional(),
})
export type SumsubDocumentImage = z.infer<typeof documentImageSchema>
const documentImagesSchema = z.looseObject({ items: z.array(documentImageSchema), totalItems: z.number().optional() })
export type SumsubDocumentImages = z.infer<typeof documentImagesSchema>

/** A downloaded image: the bytes as sent and the `Content-Type` header, which "precisely describes the response mime-type". */
export interface SumsubDocumentContent {
  bytes: Uint8Array
  contentType: string | null
}

export interface SumsubClient {
  createApplicant(input: CreateApplicantInput): Promise<SumsubApplicant>
  generateAccessToken(input: GenerateAccessTokenInput): Promise<SumsubAccessToken>
  generateWebSdkLink(input: GenerateWebSdkLinkInput): Promise<SumsubWebSdkLink>
  getApplicantData(applicantId: string): Promise<SumsubApplicant>
  getApplicantReviewStatus(applicantId: string): Promise<SumsubReviewStatus>
  linkBeneficiary(companyApplicantId: string, input: LinkBeneficiaryInput): Promise<SumsubLinkedBeneficiary>
  getAmlCase(applicantId: string): Promise<SumsubAmlCase>
  runAmlCheck(applicantId: string): Promise<{ ok: number }>
  getDocumentImages(applicantId: string): Promise<SumsubDocumentImages>
  downloadDocumentImage(applicantId: string, imageId: string): Promise<SumsubDocumentContent>
}

function withQuery(path: string, query: Record<string, string | undefined>): string {
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined) params.set(key, value)
  }
  const text = params.toString()
  return text.length === 0 ? path : `${path}?${text}`
}

function requireId(value: string, name: string): string {
  if (value.trim().length === 0) throw new Error(`${name} is required`)
  return encodeURIComponent(value)
}

export function createSumsubClient(config: SumsubConfig): SumsubClient {
  const baseUrl = (config.baseUrl ?? SUMSUB_API_BASE_URL).replace(/\/+$/, '')
  /* "All API requests must be sent over HTTPS" (https://docs.sumsub.com/reference/authentication). */
  if (!baseUrl.startsWith('https://')) throw new Error('The Sumsub base URL must use https')
  if (config.appToken.length === 0 || config.secretKey.length === 0) {
    throw new Error('The Sumsub app token and secret key are required')
  }
  const now = config.now ?? Date.now

  async function send(method: SumsubMethod, pathWithQuery: string, body: unknown, accept: string): Promise<SumsubResponse> {
    /* The body is serialised once and the same string is signed and sent. */
    const bodyText = body === undefined ? undefined : JSON.stringify(body)
    const ts = String(Math.floor(now() / 1000))
    const headers: Record<string, string> = {
      Accept: accept,
      [SUMSUB_HEADERS.appToken]: config.appToken,
      [SUMSUB_HEADERS.timestamp]: ts,
      [SUMSUB_HEADERS.signature]: signSumsubRequest({ secretKey: config.secretKey, ts, method, pathWithQuery, body: bodyText }),
    }
    if (bodyText !== undefined) headers['Content-Type'] = 'application/json'
    return config.fetch(baseUrl + pathWithQuery, { method, headers, ...(bodyText !== undefined ? { body: bodyText } : {}) })
  }

  async function failure(response: SumsubResponse): Promise<SumsubApiError> {
    let parsed: unknown = null
    try {
      const text = await response.text()
      parsed = text.length === 0 ? null : JSON.parse(text)
    } catch {
      parsed = null
    }
    const errorBody = errorBodySchema.safeParse(parsed)
    return new SumsubApiError(response.status, errorBody.success ? errorBody.data : null)
  }

  async function request<T>(method: SumsubMethod, pathWithQuery: string, body: unknown, schema: z.ZodType<T>): Promise<T> {
    const response = await send(method, pathWithQuery, body, 'application/json')
    const text = await response.text()
    let parsed: unknown = null
    try {
      parsed = text.length === 0 ? null : JSON.parse(text)
    } catch {
      parsed = null
    }
    if (!response.ok) {
      const errorBody = errorBodySchema.safeParse(parsed)
      throw new SumsubApiError(response.status, errorBody.success ? errorBody.data : null)
    }
    const result = schema.safeParse(parsed)
    if (!result.success) {
      throw new Error(`Sumsub answered ${method} ${pathWithQuery.split('?')[0] ?? ''} with a body that lacks the documented fields`)
    }
    return result.data
  }

  return {
    /**
     * Create applicant: POST /resources/applicants?levelName={levelName}
     * https://docs.sumsub.com/reference/create-applicant
     * `levelName` is a required query parameter. `externalUserId` is the one required body field.
     * A `company` applicant also needs `fixedInfo.companyInfo` with its two
     * required fields, `companyName` and `country` ("ISO 3166-1 alpha-3
     * code", same page, "Specifics of creating company applicants" and the
     * `companyInfo` arguments table, read 11 December 2026). The client
     * refuses to send one without them rather than let Sumsub find out.
     */
    async createApplicant(input) {
      const { levelName, ...body } = input
      if (levelName.length === 0) throw new Error('A level name is required')
      if (body.externalUserId.length === 0) throw new Error('externalUserId is required')
      if (body.type === 'company') {
        const companyInfo = body.fixedInfo?.companyInfo
        if (companyInfo === undefined) throw new Error('A company applicant needs fixedInfo.companyInfo')
        if (typeof companyInfo.companyName !== 'string' || companyInfo.companyName.trim().length === 0) throw new Error('fixedInfo.companyInfo.companyName is required')
        if (typeof companyInfo.country !== 'string' || !/^[A-Z]{3}$/.test(companyInfo.country)) throw new Error('fixedInfo.companyInfo.country must be an ISO 3166-1 alpha-3 code')
      }
      return request('POST', withQuery('/resources/applicants', { levelName }), body, applicantSchema)
    },

    /**
     * Generate access token: POST /resources/accessTokens/sdk
     * https://docs.sumsub.com/reference/generate-access-token
     * Body: `userId` and `levelName` required, `ttlInSecs` and `applicantIdentifiers` optional.
     */
    async generateAccessToken(input) {
      if (input.userId.length === 0 || input.levelName.length === 0) throw new Error('userId and levelName are required')
      if (input.ttlInSecs !== undefined && (!Number.isInteger(input.ttlInSecs) || input.ttlInSecs <= 0)) {
        throw new Error('ttlInSecs must be a positive whole number')
      }
      return request('POST', '/resources/accessTokens/sdk', input, accessTokenSchema)
    },

    /**
     * Generate external WebSDK link: POST /resources/sdkIntegrations/levels/-/websdkLink
     * https://docs.sumsub.com/reference/generate-websdk-external-link
     * Body: `levelName` and `ttlInSecs` required. Query: `lang`, `customizationName`, `translationName`.
     */
    async generateWebSdkLink(input) {
      const { lang, customizationName, translationName, ...body } = input
      if (body.levelName.length === 0) throw new Error('A level name is required')
      if (!Number.isInteger(body.ttlInSecs) || body.ttlInSecs <= 0) throw new Error('ttlInSecs must be a positive whole number')
      const path = withQuery('/resources/sdkIntegrations/levels/-/websdkLink', { lang, customizationName, translationName })
      return request('POST', path, body, webSdkLinkSchema)
    },

    /**
     * Get applicant data: GET /resources/applicants/{applicantId}/one
     * https://docs.sumsub.com/reference/get-applicant-data
     * Returns 404 when the app token may not see the applicant (same page, and "Applicant visibility" on the authentication page).
     */
    async getApplicantData(applicantId) {
      return request('GET', `/resources/applicants/${requireId(applicantId, 'applicantId')}/one`, undefined, applicantSchema)
    },

    /**
     * Get applicant review status: GET /resources/applicants/{applicantId}/status
     * https://docs.sumsub.com/reference/get-applicant-review-status
     * "reviewAnswer affects the applicant only when reviewStatus: completed."
     */
    async getApplicantReviewStatus(applicantId) {
      return request('GET', `/resources/applicants/${requireId(applicantId, 'applicantId')}/status`, undefined, reviewStatusSchema)
    },

    /**
     * Link beneficiary to company: POST /resources/applicants/{applicantId}/fixedInfo/companyInfo/beneficiaries
     * https://docs.sumsub.com/reference/link-beneficiary-to-company-kyb-20
     * For an existing applicant, `applicantId` and `types` are sent and `beneficiaryInfo` must be left out.
     * For a beneficiary with no profile, `types` and `beneficiaryInfo` are sent and `applicantId` must be left out.
     */
    async linkBeneficiary(companyApplicantId, input) {
      if (input.types.length === 0) throw new Error('At least one beneficiary type is required')
      /*
       * `natureOfControl`: "Maximum 255 characters. Required when `subtypes`
       * includes `controlUbo`" (same page, request body schema, read 11
       * December 2026).
       */
      if (input.subtypes?.includes('controlUbo') === true && (input.natureOfControl === undefined || input.natureOfControl.trim().length === 0)) {
        throw new Error('natureOfControl is required when subtypes include controlUbo')
      }
      if (input.natureOfControl !== undefined && input.natureOfControl.length > 255) throw new Error('natureOfControl is at most 255 characters')
      const hasApplicant = input.applicantId !== undefined
      const hasInfo = input.beneficiaryInfo !== undefined
      if (hasApplicant === hasInfo) throw new Error('Give either applicantId or beneficiaryInfo, not both and not neither')
      const path = `/resources/applicants/${requireId(companyApplicantId, 'companyApplicantId')}/fixedInfo/companyInfo/beneficiaries`
      return request('POST', path, input, linkedBeneficiarySchema)
    },

    /**
     * Get AML case data: GET /resources/api/applicants/{applicantId}/amlCase
     * https://docs.sumsub.com/reference/get-aml-case-data
     * "Returns the most recent active AML case for an applicant." Needs the
     * "View AML screening" permission; 100 requests a minute. The page does
     * not say what comes back when the applicant has no case yet (open
     * question 132): a 404 is read as "no case" by the gateway.
     */
    async getAmlCase(applicantId) {
      return request('GET', `/resources/api/applicants/${requireId(applicantId, 'applicantId')}/amlCase`, undefined, amlCaseSchema)
    },

    /**
     * Run AML check: POST /resources/applicants/{applicantId}/recheck/aml
     * https://docs.sumsub.com/reference/run-aml-check
     * No body. Answers `{ "ok": 1 }`. "Call this endpoint for approved
     * applicants only." Each call carries an additional fee, so nothing in
     * the app calls it on its own (open question 133).
     */
    async runAmlCheck(applicantId) {
      return request('POST', `/resources/applicants/${requireId(applicantId, 'applicantId')}/recheck/aml`, undefined, okSchema)
    },

    /**
     * Get information about document images: GET /resources/applicants/{applicantId}/metadata/resources
     * https://docs.sumsub.com/reference/get-information-about-document-images
     * The path is the one in the page's heading and OpenAPI definition. The
     * page's cURL example leaves out `/resources` at the front (open question 134).
     */
    async getDocumentImages(applicantId) {
      return request('GET', `/resources/applicants/${requireId(applicantId, 'applicantId')}/metadata/resources`, undefined, documentImagesSchema)
    },

    /**
     * Get document images: GET /resources/applicants/{applicantId}/resources/{imageId}
     * https://docs.sumsub.com/reference/get-document-images
     * "The response will contain a binary content representing the document.
     * The Content-Type response header precisely describes the response mime-type."
     * The original is asked for: `preview` is left out.
     */
    async downloadDocumentImage(applicantId, imageId) {
      const path = `/resources/applicants/${requireId(applicantId, 'applicantId')}/resources/${requireId(imageId, 'imageId')}`
      const response = await send('GET', path, undefined, '*/*')
      if (!response.ok) throw await failure(response)
      if (typeof response.arrayBuffer !== 'function') throw new Error('The fetch given to the Sumsub client cannot read binary answers')
      const bytes = new Uint8Array(await response.arrayBuffer())
      return { bytes, contentType: response.headers?.get('content-type') ?? null }
    },
  }
}

/**
 * Beneficiaries of a company applicant, read from the profile returned by
 * getApplicantData. The field path `info.companyInfo.beneficiaries` and the
 * item fields `id`, `applicantId`, `shareSize` and `types` are from the
 * "Company applicants (KYB 2.0)" response example on
 * https://docs.sumsub.com/reference/get-applicant-data. The response schema in
 * the OpenAPI definition on the same page lists beneficiaries with `positions`
 * and a single `type` instead of `types`, so both are read.
 */
const beneficiarySchema = z.looseObject({
  id: z.string().optional(),
  applicantId: z.string().nullish(),
  shareSize: z.number().nullish(),
  types: z.array(z.string()).nullish(),
  type: z.string().nullish(),
  positions: z.array(z.string()).nullish(),
})
export type SumsubBeneficiary = z.infer<typeof beneficiarySchema>

const companyProfileSchema = z.looseObject({
  info: z.looseObject({ companyInfo: z.looseObject({ beneficiaries: z.array(beneficiarySchema).nullish() }).nullish() }).nullish(),
})

export function readCompanyBeneficiaries(applicant: unknown): SumsubBeneficiary[] {
  const parsed = companyProfileSchema.safeParse(applicant)
  if (!parsed.success) return []
  return parsed.data.info?.companyInfo?.beneficiaries ?? []
}

/** Hash of a provider result in canonical form, stored as `verifications.result_hash` (brief, section 12). */
export function hashSumsubResult(result: unknown): string {
  return hashCanonical(result)
}

/* Webhooks */

/**
 * Webhook header names from https://docs.sumsub.com/docs/webhook-manager
 * ("Verify webhook sender"): the digest is in `x-payload-digest` and the
 * algorithm in `X-Payload-Digest-Alg`. Header names are compared without regard to case.
 */
export const SUMSUB_WEBHOOK_HEADERS = {
  digest: 'x-payload-digest',
  algorithm: 'x-payload-digest-alg',
} as const

/**
 * Algorithm values from the same section: `HMAC_SHA256_HEX` (default for new
 * webhooks), `HMAC_SHA512_HEX`, and `HMAC_SHA1_HEX` ("legacy, deprecated").
 * SHA-1 is refused unless the caller opts in.
 */
const WEBHOOK_ALGORITHMS: Readonly<Record<string, string | undefined>> = {
  HMAC_SHA256_HEX: 'sha256',
  HMAC_SHA512_HEX: 'sha512',
  HMAC_SHA1_HEX: 'sha1',
}

export type WebhookHeaders = Readonly<Record<string, string | string[] | undefined>> | { get(name: string): string | null }

function readHeader(headers: WebhookHeaders, name: string): string | null {
  const getter = (headers as { get?: unknown }).get
  if (typeof getter === 'function') {
    return (headers as { get(name: string): string | null }).get(name)
  }
  for (const [key, value] of Object.entries(headers as Record<string, string | string[] | undefined>)) {
    if (key.toLowerCase() !== name) continue
    if (typeof value === 'string') return value
    if (Array.isArray(value)) return value[0] ?? null
  }
  return null
}

export type WebhookSignatureCheck =
  | { valid: true; algorithm: string }
  | { valid: false; reason: 'missing_digest' | 'missing_algorithm' | 'unsupported_algorithm' | 'legacy_algorithm_refused' | 'digest_mismatch' }

/**
 * Check that a webhook was sent by Sumsub, following the four steps on
 * https://docs.sumsub.com/docs/webhook-manager ("Verify webhook sender"):
 * take the `x-payload-digest` header and the payload "as it is, without any
 * alteration or conversion to JSON", compute the HMAC of the raw bytes with
 * the webhook's secret key and the algorithm named in `x-payload-digest-alg`,
 * and compare. The comparison is timing-safe.
 *
 * `rawBody` must be the bytes received, not a re-serialised object.
 * Throws when `secretKey` is empty: that is a configuration fault, not a bad webhook.
 */
export function verifySumsubWebhook(input: {
  rawBody: Uint8Array | string
  headers: WebhookHeaders
  /** The secret key set on the webhook in the Sumsub dashboard. Not the API secret key. */
  secretKey: string
  /** Accept HMAC_SHA1_HEX, which the docs call legacy and deprecated. Off by default. */
  allowLegacySha1?: boolean
}): WebhookSignatureCheck {
  /* An empty key still produces a digest, and anyone can compute it. Refuse to run without a secret. */
  if (typeof input.secretKey !== 'string' || input.secretKey.length === 0) {
    throw new Error('The Sumsub webhook secret key is not set')
  }
  const digest = readHeader(input.headers, SUMSUB_WEBHOOK_HEADERS.digest)
  if (digest === null || digest.length === 0) return { valid: false, reason: 'missing_digest' }
  const algorithmName = readHeader(input.headers, SUMSUB_WEBHOOK_HEADERS.algorithm)
  if (algorithmName === null || algorithmName.length === 0) return { valid: false, reason: 'missing_algorithm' }
  /* Own keys only: a header value such as "constructor" must not reach createHmac. */
  const algorithm = Object.hasOwn(WEBHOOK_ALGORITHMS, algorithmName) ? WEBHOOK_ALGORITHMS[algorithmName] : undefined
  if (algorithm === undefined) return { valid: false, reason: 'unsupported_algorithm' }
  if (algorithm === 'sha1' && input.allowLegacySha1 !== true) return { valid: false, reason: 'legacy_algorithm_refused' }
  const hmac = createHmac(algorithm, input.secretKey)
  if (typeof input.rawBody === 'string') hmac.update(input.rawBody, 'utf8')
  else hmac.update(input.rawBody)
  const expected = Buffer.from(hmac.digest('hex'), 'utf8')
  const given = Buffer.from(digest.trim().toLowerCase(), 'utf8')
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return { valid: false, reason: 'digest_mismatch' }
  return { valid: true, algorithm: algorithmName }
}

/**
 * Webhook payload fields shared by the user verification webhooks, from the
 * field tables on https://docs.sumsub.com/docs/user-verification-webhooks
 * (applicantCreated, applicantPending, applicantReviewed). `createdAtMs` is a
 * string in the format `yyyy-MM-dd HH:mm:ss.fff` in UTC. `testMode` is present
 * and true only for webhooks sent by hand from the dashboard.
 * "Personal applicant information is not available in the webhook payload."
 */
const webhookPayloadSchema = z.looseObject({
  applicantId: z.string().optional(),
  inspectionId: z.string().optional(),
  applicantType: z.string().optional(),
  correlationId: z.string().optional(),
  levelName: z.string().optional(),
  externalUserId: z.string().optional(),
  type: z.string(),
  sandboxMode: z.boolean().optional(),
  testMode: z.boolean().optional(),
  reviewStatus: z.string().optional(),
  /**
   * "Optional field that may be present if Ongoing Monitoring is enabled":
   * `ongoingAml` or `ongoingDocExpired` (applicantPending, applicantReviewed
   * and applicantOnHold tables on the same page, read 10 December 2026).
   */
  reviewMode: z.string().optional(),
  reviewResult: reviewResultSchema.optional(),
  createdAtMs: z.string().optional(),
  clientId: z.string().optional(),
  tags: z.array(z.string()).optional(),
})
export type SumsubWebhookPayload = z.infer<typeof webhookPayloadSchema>

/**
 * Remembers which webhook deliveries were already handled.
 * `claim` must be atomic: it returns true the first time a key is seen and
 * false every time after. In the database this is an insert into a table with
 * a unique key that reports whether a row was written.
 */
export interface WebhookSeenStore {
  claim(key: string): boolean | Promise<boolean>
  /** Give a key back when handling failed, so the retry is processed. Optional. */
  forget?(key: string): void | Promise<void>
}

/** In-memory seen-store for tests and the local data mode. */
export function createMemorySeenStore(): WebhookSeenStore & { size(): number } {
  const seen = new Set<string>()
  return {
    claim(key) {
      if (seen.has(key)) return false
      seen.add(key)
      return true
    },
    forget(key) {
      seen.delete(key)
    },
    size: () => seen.size,
  }
}

/**
 * The key a delivery is deduplicated on: the SHA-256 of the raw body.
 *
 * The Sumsub docs do not name a field that is unique per webhook delivery.
 * `correlationId` is described as shared: "Multiple events may share the same
 * correlationId when triggered by the same operation"
 * (https://docs.sumsub.com/docs/user-verification-webhooks). The same page
 * says to "make your webhook handler idempotent". So the key is taken over the
 * exact bytes received: a resent copy of the same payload has the same key,
 * and two different events never share one. If Sumsub ever resends an event
 * with different bytes it is handled twice, which is why the handler behind
 * this must itself be idempotent.
 */
export function webhookDedupeKey(rawBody: Uint8Array | string): string {
  return sha256Hex(rawBody)
}

export type WebhookOutcome =
  | { status: 'rejected'; reason: Exclude<WebhookSignatureCheck, { valid: true }>['reason'] | 'invalid_payload' }
  | { status: 'duplicate'; dedupeKey: string }
  | { status: 'accepted'; dedupeKey: string; payload: SumsubWebhookPayload }

/**
 * Verify the signature, parse the payload and drop duplicates.
 * Order matters: nothing is parsed or remembered before the signature holds.
 * On `accepted`, the caller does its work and answers 2xx. If the work fails,
 * call `seenStore.forget(dedupeKey)` and answer with a 5xx so Sumsub retries.
 * Do not answer a failure of our own with 401, 403 or 404: the "Timing"
 * section of https://docs.sumsub.com/docs/webhook-manager says those three are
 * treated as permanent for HTTP receivers and are not retried. Every other
 * non-2xx answer is retried five times.
 *
 * A valid signature proves the sender, not the freshness: the docs name no
 * signed timestamp or delivery id, so a captured webhook can be sent again
 * once its key has left the seen-store. Treat a webhook as a prompt to fetch
 * the applicant's current state with getApplicantReviewStatus, and take the
 * outcome from that answer, never from the webhook body. Check `sandboxMode`
 * and `testMode` on the payload before acting in production.
 */
export async function receiveSumsubWebhook(input: {
  rawBody: Uint8Array | string
  headers: WebhookHeaders
  secretKey: string
  seenStore: WebhookSeenStore
  allowLegacySha1?: boolean
}): Promise<WebhookOutcome> {
  const check = verifySumsubWebhook(input)
  if (!check.valid) return { status: 'rejected', reason: check.reason }
  const text = typeof input.rawBody === 'string' ? input.rawBody : new TextDecoder('utf-8').decode(input.rawBody)
  let json: unknown
  try {
    json = JSON.parse(text)
  } catch {
    return { status: 'rejected', reason: 'invalid_payload' }
  }
  const payload = webhookPayloadSchema.safeParse(json)
  if (!payload.success) return { status: 'rejected', reason: 'invalid_payload' }
  const dedupeKey = webhookDedupeKey(input.rawBody)
  const first = await input.seenStore.claim(dedupeKey)
  if (!first) return { status: 'duplicate', dedupeKey }
  return { status: 'accepted', dedupeKey, payload: payload.data }
}
