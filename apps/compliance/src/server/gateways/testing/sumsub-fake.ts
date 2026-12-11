/**
 * A fake Sumsub at the HTTP boundary, for tests: a real HTTP server on the
 * loopback address that checks each request's signature the way
 * https://docs.sumsub.com/reference/authentication describes, and answers the
 * endpoints the gateway calls with bodies shaped as the docs' response
 * examples (read 10 December 2026):
 *
 *   POST /resources/applicants?levelName=                  create-applicant (applicant profile as in get-applicant-data;
 *                                                           a company without fixedInfo.companyInfo is refused)
 *   POST /resources/sdkIntegrations/levels/-/websdkLink     generate-websdk-external-link: { url }
 *   GET  /resources/applicants/{id}/one                     get-applicant-data (a company's info.companyInfo.beneficiaries)
 *   POST /resources/accessTokens/sdk                        generate-access-token: { token, userId }
 *   GET  /resources/applicants/{id}/status                  get-applicant-review-status
 *   POST /resources/applicants/{id}/fixedInfo/companyInfo/beneficiaries
 *                                                           link-beneficiary-to-company-kyb-20
 *   GET  /resources/api/applicants/{id}/amlCase             get-aml-case-data (404 body from its error example when there is no case)
 *   POST /resources/applicants/{id}/recheck/aml             run-aml-check: { ok: 1 }
 *   GET  /resources/applicants/{id}/metadata/resources      get-information-about-document-images
 *   GET  /resources/applicants/{id}/resources/{imageId}     get-document-images (binary, Content-Type set)
 *
 * The client insists on https, so tests pass the gateway `fakeSumsub.fetch`,
 * which sends the same signed request to this server instead of
 * api.sumsub.com. Nothing else about the request changes.
 *
 * Webhooks are built with `signedWebhook`, shaped as the examples on
 * https://docs.sumsub.com/docs/user-verification-webhooks and signed as
 * https://docs.sumsub.com/docs/webhook-manager ("Verify webhook sender") says.
 *
 * `addBeneficiary` and `removeBeneficiary` change a company's beneficiaries as
 * an operator in the dashboard would, and return the `companyStructureChanged`
 * webhook Sumsub sends for that change ("List of beneficiaries for a company
 * applicant changes ... Each beneficiary change triggers the webhook once",
 * same page, read 10 December 2026). The fake does not send it: the test does.
 */
import { createHash, createHmac } from 'node:crypto'
import http from 'node:http'
import type { AddressInfo } from 'node:net'
import { SUMSUB_API_BASE_URL, type SumsubAmlCase, type SumsubFetch } from '@identlayer/core'

export const FAKE_SUMSUB_APP_TOKEN = 'demo-app-token'
export const FAKE_SUMSUB_SECRET_KEY = 'demo-secret-key'
export const FAKE_SUMSUB_WEBHOOK_SECRET = 'demo-webhook-secret'

export interface FakeApplicant {
  id: string
  externalUserId: string
  levelName: string
  type: string | null
  /** The `fixedInfo.companyInfo` the applicant was created with, for a company. */
  companyInfo?: Record<string, unknown> | null
  reviewStatus: string
  reviewResult: { reviewAnswer: string; rejectLabels?: string[]; reviewRejectType?: string } | null
  beneficiaries: Array<Record<string, unknown>>
  amlCase: SumsubAmlCase | null
  images: Array<{ id: string; idDocType: string; idDocSubType: string | null; country: string; contentType: string; bytes: Uint8Array; deactivated?: boolean }>
}

export interface FakeSumsubRequest {
  method: string
  path: string
  body: string
}

export interface FakeSumsub {
  /** Use as the gateway's `fetch`: the request is signed for api.sumsub.com and delivered here. */
  fetch: SumsubFetch
  requests: FakeSumsubRequest[]
  applicants: Map<string, FakeApplicant>
  byExternalUserId(externalUserId: string): FakeApplicant | undefined
  /**
   * Finish the review as Sumsub would. A RED review is FINAL unless
   * `rejectType` says RETRY, with the label `FORGERY` unless others are given
   * (labels from https://docs.sumsub.com/docs/rejection-labels).
   */
  review(applicantId: string, answer: 'GREEN' | 'RED', rejectType?: 'RETRY' | 'FINAL', rejectLabels?: string[]): void
  /**
   * Answer the next `times` requests whose method and path match with
   * `status` and an error body shaped as the docs' error example, before any
   * other handling: to test retries and failures.
   */
  failNext(method: string, path: RegExp, status: number, times?: number): void
  /** Hold every answer back by this many milliseconds (0 to stop): to test two requests that overlap. */
  delayNext(method: string, path: RegExp, ms: number, times?: number): void
  /**
   * An operator links an existing applicant to a company in the dashboard:
   * the beneficiary is added (fields as link-beneficiary-to-company-kyb-20's
   * response) and the `companyStructureChanged` payload for it is returned.
   */
  addBeneficiary(companyApplicantId: string, beneficiaryApplicantId: string, types?: string[]): Record<string, unknown>
  /** An operator removes a beneficiary: it leaves the list and the `companyStructureChanged` payload is returned. */
  removeBeneficiary(companyApplicantId: string, beneficiaryApplicantId: string): Record<string, unknown>
  close(): Promise<void>
}

function hexId(seed: string): string {
  /* "a random combination of 24 digits and lowercase Latin characters" */
  return createHash('sha256').update(seed).digest('hex').slice(0, 24)
}

const NOT_FOUND = { code: 404, correlationId: '43251cefe02b3ea2484df0a10e364a12', errorCode: 0, description: 'HTTP 404 Not Found' }
const SIGNATURE_MISMATCH = { description: 'Request signature mismatch', code: 401, correlationId: 'req-demo', errorCode: 4003, errorName: 'app-token-signature mismatch' }

export async function startFakeSumsub(options: { now?: () => number } = {}): Promise<FakeSumsub> {
  const now = options.now ?? Date.now
  const applicants = new Map<string, FakeApplicant>()
  const requests: FakeSumsubRequest[] = []
  const failures: Array<{ method: string; path: RegExp; status: number; left: number }> = []
  const delays: Array<{ method: string; path: RegExp; ms: number; left: number }> = []
  /* Each structure change is its own operation: its own correlationId, so two changes never share a body. */
  let structureChanges = 0

  const server = http.createServer((req, res) => {
    const chunks: Buffer[] = []
    req.on('data', (chunk: Buffer) => chunks.push(chunk))
    req.on('end', () => {
      const body = Buffer.concat(chunks).toString('utf8')
      const url = req.url ?? '/'
      const method = req.method ?? 'GET'
      requests.push({ method, path: url, body })
      const json = (status: number, value: unknown) => {
        res.writeHead(status, { 'content-type': 'application/json' })
        res.end(JSON.stringify(value))
      }
      /* Signature check: ts + METHOD + path with query + body, HMAC-SHA256 hex with the secret key. */
      const ts = String(req.headers['x-app-access-ts'] ?? '')
      const expected = createHmac('sha256', FAKE_SUMSUB_SECRET_KEY).update(ts + method + url + body).digest('hex')
      if (req.headers['x-app-token'] !== FAKE_SUMSUB_APP_TOKEN || req.headers['x-app-access-sig'] !== expected) return json(401, SIGNATURE_MISMATCH)
      /* "within 1 minute of server time" */
      if (Math.abs(Number(ts) - Math.floor(now() / 1000)) > 60) return json(401, SIGNATURE_MISMATCH)

      const failure = failures.find((item) => item.left > 0 && item.method === method && item.path.test(url))
      if (failure !== undefined) {
        failure.left -= 1
        return json(failure.status, { description: 'Demo failure', code: failure.status, correlationId: 'req-demo-failure', errorCode: 0 })
      }
      const delay = delays.find((item) => item.left > 0 && item.method === method && item.path.test(url))
      if (delay !== undefined) {
        delay.left -= 1
        const original = res.end.bind(res) as (...args: unknown[]) => unknown
        res.end = ((...args: unknown[]) => {
          setTimeout(() => original(...args), delay.ms)
          return res
        }) as typeof res.end
      }

      const [pathname, queryText] = url.split('?')
      const query = new URLSearchParams(queryText ?? '')
      const parsed = body.length > 0 ? (JSON.parse(body) as Record<string, unknown>) : {}
      let match: RegExpMatchArray | null

      if (method === 'POST' && pathname === '/resources/applicants') {
        const externalUserId = String(parsed['externalUserId'] ?? '')
        const id = hexId(`applicant:${externalUserId}`)
        if (applicants.has(id)) return json(409, { description: `Applicant with external user id '${externalUserId}' already exists: ${id}`, code: 409, correlationId: 'req-demo' })
        /*
         * "When creating a company applicant, make sure to provide a
         * `fixedInfo.companyInfo` object within the request", with
         * `companyName` and `country` (ISO 3166-1 alpha-3) marked required
         * (https://docs.sumsub.com/reference/create-applicant, read 11
         * December 2026). The page does not say how Sumsub answers a request
         * without them (open question 378): the fake answers 400 with a body
         * shaped as the docs' error example, so a test fails loudly.
         */
        const fixedInfo = typeof parsed['fixedInfo'] === 'object' && parsed['fixedInfo'] !== null ? (parsed['fixedInfo'] as Record<string, unknown>) : null
        const companyInfo = fixedInfo !== null && typeof fixedInfo['companyInfo'] === 'object' && fixedInfo['companyInfo'] !== null ? (fixedInfo['companyInfo'] as Record<string, unknown>) : null
        if (parsed['type'] === 'company') {
          const name = companyInfo?.['companyName']
          const country = companyInfo?.['country']
          if (companyInfo === null || typeof name !== 'string' || name.trim().length === 0 || typeof country !== 'string' || !/^[A-Z]{3}$/.test(country)) {
            return json(400, { description: 'Demo refusal: a company applicant needs fixedInfo.companyInfo with companyName and an alpha-3 country', code: 400, correlationId: 'req-demo-company-info', errorCode: 0 })
          }
        }
        const applicant: FakeApplicant = {
          id,
          externalUserId,
          levelName: query.get('levelName') ?? '',
          type: typeof parsed['type'] === 'string' ? parsed['type'] : null,
          companyInfo,
          reviewStatus: 'init',
          reviewResult: null,
          beneficiaries: [],
          amlCase: null,
          images: [],
        }
        applicants.set(id, applicant)
        return json(200, { id, createdAt: '2026-12-10 08:00:00', clientId: 'demo_client', inspectionId: id, externalUserId, info: {}, applicantPlatform: 'API', type: applicant.type ?? 'individual', review: { reviewStatus: 'init' } })
      }
      if (method === 'POST' && pathname === '/resources/sdkIntegrations/levels/-/websdkLink') {
        return json(200, { url: `https://in.sumsub.com/websdk/p/demo${hexId(String(parsed['userId'] ?? '')).slice(0, 12)}` })
      }
      if (method === 'POST' && pathname === '/resources/accessTokens/sdk') {
        if (typeof parsed['userId'] !== 'string' || typeof parsed['levelName'] !== 'string') return json(400, { description: 'userId and levelName are required', code: 400, correlationId: 'req-demo' })
        return json(200, { token: `_act-sbx-demo-${hexId(String(parsed['userId'])).slice(0, 16)}`, userId: parsed['userId'] })
      }
      if ((match = /^\/resources\/applicants\/([0-9a-z]+)\/one$/.exec(pathname ?? '')) && method === 'GET') {
        const applicant = applicants.get(match[1] ?? '')
        if (!applicant) return json(404, NOT_FOUND)
        return json(200, {
          id: applicant.id,
          createdAt: '2026-12-10 08:00:00',
          clientId: 'demo_client',
          inspectionId: applicant.id,
          externalUserId: applicant.externalUserId,
          type: applicant.type ?? 'individual',
          info: applicant.type === 'company' ? { companyInfo: { companyName: 'Demo Holdings Ltd', beneficiaries: applicant.beneficiaries } } : {},
          review: { reviewStatus: applicant.reviewStatus },
        })
      }
      if ((match = /^\/resources\/applicants\/([0-9a-z]+)\/status$/.exec(pathname ?? '')) && method === 'GET') {
        const applicant = applicants.get(match[1] ?? '')
        if (!applicant) return json(404, NOT_FOUND)
        return json(200, {
          reviewId: 'anGLu',
          attemptId: 'MAnCa',
          attemptCnt: 0,
          levelName: applicant.levelName,
          createDate: '2026-12-10 08:00:00+0000',
          ...(applicant.reviewResult ? { reviewDate: '2026-12-10 08:05:00+0000', reviewResult: applicant.reviewResult } : {}),
          reviewStatus: applicant.reviewStatus,
          priority: 0,
        })
      }
      if ((match = /^\/resources\/applicants\/([0-9a-z]+)\/fixedInfo\/companyInfo\/beneficiaries$/.exec(pathname ?? '')) && method === 'POST') {
        const company = applicants.get(match[1] ?? '')
        if (!company) return json(404, NOT_FOUND)
        if (!Array.isArray(parsed['types']) || parsed['types'].length === 0) return json(400, { description: 'types is required', code: 400, correlationId: 'req-demo' })
        if (('applicantId' in parsed) === ('beneficiaryInfo' in parsed)) return json(400, { description: 'Give applicantId or beneficiaryInfo', code: 400, correlationId: 'req-demo' })
        const beneficiary = { id: `ben-${hexId(JSON.stringify(parsed)).slice(0, 8)}`, ...parsed }
        company.beneficiaries.push(beneficiary)
        return json(200, beneficiary)
      }
      if ((match = /^\/resources\/api\/applicants\/([0-9a-z]+)\/amlCase$/.exec(pathname ?? '')) && method === 'GET') {
        const applicant = applicants.get(match[1] ?? '')
        if (!applicant || applicant.amlCase === null) return json(404, NOT_FOUND)
        return json(200, applicant.amlCase)
      }
      if ((match = /^\/resources\/applicants\/([0-9a-z]+)\/recheck\/aml$/.exec(pathname ?? '')) && method === 'POST') {
        return applicants.has(match[1] ?? '') ? json(200, { ok: 1 }) : json(404, NOT_FOUND)
      }
      if ((match = /^\/resources\/applicants\/([0-9a-z]+)\/metadata\/resources$/.exec(pathname ?? '')) && method === 'GET') {
        const applicant = applicants.get(match[1] ?? '')
        if (!applicant) return json(404, NOT_FOUND)
        const items = applicant.images.map((image) => ({
          id: image.id,
          previewId: `${image.id}0`,
          addedDate: '2026-12-10 08:02:00',
          fileMetadata: { fileName: `${image.idDocType.toLowerCase()}.jpg`, fileType: image.contentType.split('/')[1] ?? 'jpeg', fileSize: image.bytes.byteLength, resolution: { width: 1280, height: 720 } },
          idDocDef: { country: image.country, idDocType: image.idDocType, idDocSubType: image.idDocSubType },
          reviewResult: { reviewAnswer: 'GREEN' },
          attemptId: 'eaHEj',
          source: 'docapture',
          ...(image.deactivated === true ? { deactivated: true } : {}),
        }))
        return json(200, { items, totalItems: items.length })
      }
      if ((match = /^\/resources\/applicants\/([0-9a-z]+)\/resources\/([0-9]+)$/.exec(pathname ?? '')) && method === 'GET') {
        const image = applicants.get(match[1] ?? '')?.images.find((item) => item.id === match?.[2])
        if (!image) return json(404, NOT_FOUND)
        res.writeHead(200, { 'content-type': image.contentType })
        res.end(Buffer.from(image.bytes))
        return
      }
      return json(404, NOT_FOUND)
    })
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address() as AddressInfo
  const origin = `http://127.0.0.1:${port}`

  const fetchHere: SumsubFetch = async (url, init) => {
    if (!url.startsWith(SUMSUB_API_BASE_URL)) throw new Error(`The fake Sumsub only answers ${SUMSUB_API_BASE_URL}`)
    return fetch(origin + url.slice(SUMSUB_API_BASE_URL.length), init)
  }

  return {
    fetch: fetchHere,
    requests,
    applicants,
    byExternalUserId: (externalUserId) => [...applicants.values()].find((item) => item.externalUserId === externalUserId),
    review(applicantId, answer, rejectType = 'FINAL', rejectLabels = ['FORGERY']) {
      const applicant = applicants.get(applicantId)
      if (!applicant) throw new Error('No such fake applicant')
      applicant.reviewStatus = 'completed'
      applicant.reviewResult = answer === 'GREEN' ? { reviewAnswer: 'GREEN' } : { reviewAnswer: 'RED', rejectLabels, reviewRejectType: rejectType }
    },
    failNext(method, path, status, times = 1) {
      failures.push({ method, path, status, left: times })
    },
    delayNext(method, path, ms, times = 1) {
      delays.push({ method, path, ms, left: times })
    },
    addBeneficiary(companyApplicantId, beneficiaryApplicantId, types = ['ubo']) {
      const company = applicants.get(companyApplicantId)
      if (!company) throw new Error('No such fake applicant')
      const beneficiary = { id: `ben-${hexId(`${companyApplicantId}:${beneficiaryApplicantId}:${company.beneficiaries.length}`).slice(0, 8)}`, applicantId: beneficiaryApplicantId, types }
      company.beneficiaries.push(beneficiary)
      return webhookFor(company, 'companyStructureChanged', { correlationId: `req-${hexId(`add:${beneficiary.id}:${(structureChanges += 1)}`).slice(0, 12)}` })
    },
    removeBeneficiary(companyApplicantId, beneficiaryApplicantId) {
      const company = applicants.get(companyApplicantId)
      if (!company) throw new Error('No such fake applicant')
      company.beneficiaries = company.beneficiaries.filter((item) => item['applicantId'] !== beneficiaryApplicantId)
      return webhookFor(company, 'companyStructureChanged', { correlationId: `req-${hexId(`remove:${beneficiaryApplicantId}:${(structureChanges += 1)}`).slice(0, 12)}` })
    },
    close: () => new Promise<void>((resolve, reject) => server.close((error) => (error ? reject(error) : resolve()))),
  }
}

/** A webhook as Sumsub sends it: raw JSON body, `x-payload-digest` and `x-payload-digest-alg`. */
export function signedWebhook(payload: Record<string, unknown>, secret = FAKE_SUMSUB_WEBHOOK_SECRET): { rawBody: string; headers: Record<string, string> } {
  const rawBody = JSON.stringify(payload)
  return { rawBody, headers: { 'x-payload-digest': createHmac('sha256', secret).update(rawBody).digest('hex'), 'x-payload-digest-alg': 'HMAC_SHA256_HEX' } }
}

/** The fields every user verification webhook carries, from the examples on user-verification-webhooks. */
export function webhookFor(applicant: FakeApplicant, type: string, extra: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    applicantId: applicant.id,
    inspectionId: applicant.id,
    applicantType: applicant.type ?? 'individual',
    correlationId: `req-${hexId(type + applicant.id + JSON.stringify(extra)).slice(0, 12)}`,
    levelName: applicant.levelName,
    externalUserId: applicant.externalUserId,
    type,
    sandboxMode: false,
    reviewStatus: applicant.reviewStatus,
    createdAtMs: '2026-12-10 08:05:00.000',
    clientId: 'demo_client',
    ...extra,
  }
}
