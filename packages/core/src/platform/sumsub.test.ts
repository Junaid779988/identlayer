import { createHmac } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import {
  SUMSUB_API_BASE_URL,
  SumsubApiError,
  createMemorySeenStore,
  createSumsubClient,
  readCompanyBeneficiaries,
  receiveSumsubWebhook,
  resolveLevelName,
  signSumsubRequest,
  verifySumsubWebhook,
  webhookDedupeKey,
  type SumsubFetch,
} from './sumsub'

const SECRET = 'demo-secret-key'
const TOKEN = 'demo-app-token'
const NOW = 1_607_551_635_000
const LEVELS = { individual: { standard: 'demo-individual-level' }, company: { standard: 'demo-company-level' } }

interface Call {
  url: string
  method: string
  headers: Record<string, string>
  body?: string
}

function fakeFetch(respond: (call: Call) => { status: number; body: unknown }) {
  const calls: Call[] = []
  const fetch: SumsubFetch = async (url, init) => {
    const call: Call = { url, method: init.method, headers: init.headers, body: init.body }
    calls.push(call)
    const { status, body } = respond(call)
    return { ok: status >= 200 && status < 300, status, text: async () => (typeof body === 'string' ? body : JSON.stringify(body)) }
  }
  return { fetch, calls }
}

const client = (fetch: SumsubFetch) => createSumsubClient({ appToken: TOKEN, secretKey: SECRET, fetch, now: () => NOW })

function expectSigned(call: Call) {
  const path = call.url.slice(SUMSUB_API_BASE_URL.length)
  const expected = createHmac('sha256', SECRET)
    .update(`1607551635${call.method}${path}${call.body ?? ''}`)
    .digest('hex')
  expect(call.headers['X-App-Access-Sig']).toBe(expected)
  expect(call.headers['X-App-Access-Ts']).toBe('1607551635')
  expect(call.headers['X-App-Token']).toBe(TOKEN)
}

describe('signSumsubRequest', () => {
  it('signs ts + method + path + body with HMAC-SHA256 as lowercase hex', () => {
    const body = '{"ttlInSecs": 600, "userId": "johndoeID", "levelName": "basic-kyc-level"}'
    const signature = signSumsubRequest({ secretKey: SECRET, ts: '1607551635', method: 'POST', pathWithQuery: '/resources/accessTokens/sdk', body })
    const expected = createHmac('sha256', SECRET).update(`1607551635POST/resources/accessTokens/sdk${body}`).digest('hex')
    expect(signature).toBe(expected)
    expect(signature).toMatch(/^[0-9a-f]{64}$/)
  })

  it('leaves the body out for GET and includes the query', () => {
    const signature = signSumsubRequest({ secretKey: SECRET, ts: '1', method: 'GET', pathWithQuery: '/resources/applicants/123?fields=info' })
    expect(signature).toBe(createHmac('sha256', SECRET).update('1GET/resources/applicants/123?fields=info').digest('hex'))
    expect(() => signSumsubRequest({ secretKey: SECRET, ts: '1', method: 'GET', pathWithQuery: 'resources' })).toThrow()
  })
})

describe('client', () => {
  it('creates an applicant with the level from config in the query', async () => {
    const { fetch, calls } = fakeFetch(() => ({ status: 201, body: { id: 'demo-applicant-1', externalUserId: 'party-1' } }))
    const levelName = resolveLevelName(LEVELS, 'individual', 'standard')
    const applicant = await client(fetch).createApplicant({ levelName, externalUserId: 'party-1', type: 'individual' })
    expect(applicant.id).toBe('demo-applicant-1')
    const call = calls[0] as Call
    expect(call.method).toBe('POST')
    expect(call.url).toBe('https://api.sumsub.com/resources/applicants?levelName=demo-individual-level')
    expect(JSON.parse(call.body ?? '')).toEqual({ externalUserId: 'party-1', type: 'individual' })
    expect(call.headers['Content-Type']).toBe('application/json')
    expectSigned(call)
  })

  it('sends a company applicant with fixedInfo.companyInfo and refuses one without it (create-applicant)', async () => {
    const { fetch, calls } = fakeFetch(() => ({ status: 200, body: { id: 'demo-company-1', externalUserId: 'party-2' } }))
    const sumsub = client(fetch)
    await sumsub.createApplicant({ levelName: 'demo-company-level', externalUserId: 'party-2', type: 'company', fixedInfo: { companyInfo: { companyName: 'Demo Holdings LLC', country: 'ARE' } } })
    expect(JSON.parse(calls[0]?.body ?? '')).toEqual({ externalUserId: 'party-2', type: 'company', fixedInfo: { companyInfo: { companyName: 'Demo Holdings LLC', country: 'ARE' } } })
    await expect(sumsub.createApplicant({ levelName: 'demo-company-level', externalUserId: 'party-2', type: 'company' })).rejects.toThrow(/fixedInfo.companyInfo/)
    await expect(sumsub.createApplicant({ levelName: 'demo-company-level', externalUserId: 'party-2', type: 'company', fixedInfo: { companyInfo: { companyName: ' ', country: 'ARE' } } })).rejects.toThrow(/companyName/)
    await expect(sumsub.createApplicant({ levelName: 'demo-company-level', externalUserId: 'party-2', type: 'company', fixedInfo: { companyInfo: { companyName: 'Demo Holdings LLC', country: 'AE' } } })).rejects.toThrow(/alpha-3/)
    expect(calls).toHaveLength(1)
  })

  it('encodes a level name with spaces and signs the encoded path', async () => {
    const { fetch, calls } = fakeFetch(() => ({ status: 200, body: { id: 'a' } }))
    await client(fetch).createApplicant({ levelName: 'demo level & co', externalUserId: 'party-1' })
    expect(calls[0]?.url).toBe('https://api.sumsub.com/resources/applicants?levelName=demo+level+%26+co')
    expectSigned(calls[0] as Call)
  })

  it('generates an access token', async () => {
    const { fetch, calls } = fakeFetch(() => ({ status: 200, body: { token: '_act-demo', userId: 'party-1' } }))
    const result = await client(fetch).generateAccessToken({ userId: 'party-1', levelName: 'demo-individual-level', ttlInSecs: 600 })
    expect(result.token).toBe('_act-demo')
    expect(calls[0]?.url).toBe('https://api.sumsub.com/resources/accessTokens/sdk')
    expect(calls[0]?.method).toBe('POST')
    expect(JSON.parse(calls[0]?.body ?? '')).toEqual({ userId: 'party-1', levelName: 'demo-individual-level', ttlInSecs: 600 })
    expectSigned(calls[0] as Call)
  })

  it('generates an external WebSDK link with query parameters outside the body', async () => {
    const { fetch, calls } = fakeFetch(() => ({ status: 200, body: { url: 'https://example.invalid/websdk/p/demo' } }))
    const result = await client(fetch).generateWebSdkLink({ levelName: 'demo-individual-level', userId: 'party-1', ttlInSecs: 1800, lang: 'ar' })
    expect(result.url).toContain('/websdk/p/')
    expect(calls[0]?.url).toBe('https://api.sumsub.com/resources/sdkIntegrations/levels/-/websdkLink?lang=ar')
    expect(JSON.parse(calls[0]?.body ?? '')).toEqual({ levelName: 'demo-individual-level', userId: 'party-1', ttlInSecs: 1800 })
    expectSigned(calls[0] as Call)
    await expect(client(fetch).generateWebSdkLink({ levelName: 'x', ttlInSecs: 0 })).rejects.toThrow(/ttlInSecs/)
  })

  it('gets applicant data and review status with GET and no body', async () => {
    const { fetch, calls } = fakeFetch((call) =>
      call.url.endsWith('/status')
        ? { status: 200, body: { reviewStatus: 'completed', reviewResult: { reviewAnswer: 'GREEN' }, levelName: 'demo-individual-level' } }
        : { status: 200, body: { id: 'demo-applicant-1', externalUserId: 'party-1', info: { country: 'XXA' } } },
    )
    const sumsub = client(fetch)
    const data = await sumsub.getApplicantData('demo-applicant-1')
    const status = await sumsub.getApplicantReviewStatus('demo-applicant-1')
    expect(data.id).toBe('demo-applicant-1')
    expect((data as { info?: unknown }).info).toEqual({ country: 'XXA' })
    expect(status.reviewStatus).toBe('completed')
    expect(status.reviewResult?.reviewAnswer).toBe('GREEN')
    expect(calls[0]?.url).toBe('https://api.sumsub.com/resources/applicants/demo-applicant-1/one')
    expect(calls[1]?.url).toBe('https://api.sumsub.com/resources/applicants/demo-applicant-1/status')
    for (const call of calls) {
      expect(call.method).toBe('GET')
      expect(call.body).toBeUndefined()
      expect(call.headers['Content-Type']).toBeUndefined()
      expectSigned(call)
    }
  })

  it('escapes ids in the path', async () => {
    const { fetch, calls } = fakeFetch(() => ({ status: 200, body: { id: 'x' } }))
    await client(fetch).getApplicantData('a/b?c')
    expect(calls[0]?.url).toBe('https://api.sumsub.com/resources/applicants/a%2Fb%3Fc/one')
    expectSigned(calls[0] as Call)
    await expect(client(fetch).getApplicantData(' ')).rejects.toThrow(/required/)
  })

  it('links a beneficiary to a company applicant', async () => {
    const { fetch, calls } = fakeFetch(() => ({ status: 200, body: { id: 'demo-beneficiary-1', applicantId: 'demo-applicant-2' } }))
    const sumsub = client(fetch)
    const linked = await sumsub.linkBeneficiary('demo-company-1', { applicantId: 'demo-applicant-2', types: ['shareholder'], shareSize: 42.52 })
    expect(linked.id).toBe('demo-beneficiary-1')
    expect(calls[0]?.url).toBe('https://api.sumsub.com/resources/applicants/demo-company-1/fixedInfo/companyInfo/beneficiaries')
    expect(JSON.parse(calls[0]?.body ?? '')).toEqual({ applicantId: 'demo-applicant-2', types: ['shareholder'], shareSize: 42.52 })
    expectSigned(calls[0] as Call)
    await expect(sumsub.linkBeneficiary('demo-company-1', { types: ['ubo'] })).rejects.toThrow(/either/)
    await expect(sumsub.linkBeneficiary('demo-company-1', { types: ['ubo'], applicantId: 'a', beneficiaryInfo: {} })).rejects.toThrow(/either/)
    await expect(sumsub.linkBeneficiary('demo-company-1', { types: [], applicantId: 'a' })).rejects.toThrow(/type/)
  })

  it('refuses a control UBO without natureOfControl, or with one over 255 characters (link-beneficiary-to-company-kyb-20)', async () => {
    const { fetch, calls } = fakeFetch(() => ({ status: 200, body: { id: 'demo-beneficiary-1' } }))
    const sumsub = client(fetch)
    await expect(sumsub.linkBeneficiary('demo-company-1', { applicantId: 'a', types: ['ubo'], subtypes: ['controlUbo'] })).rejects.toThrow(/natureOfControl/)
    await expect(sumsub.linkBeneficiary('demo-company-1', { applicantId: 'a', types: ['ubo'], subtypes: ['controlUbo'], natureOfControl: ' ' })).rejects.toThrow(/natureOfControl/)
    await expect(sumsub.linkBeneficiary('demo-company-1', { applicantId: 'a', types: ['ubo'], subtypes: ['controlUbo'], natureOfControl: 'x'.repeat(256) })).rejects.toThrow(/255/)
    expect(calls).toHaveLength(0)
    await sumsub.linkBeneficiary('demo-company-1', { applicantId: 'a', types: ['ubo'], subtypes: ['controlUbo'], natureOfControl: 'Voting rights' })
    expect(calls).toHaveLength(1)
  })

  it('throws an error without the description in its message', async () => {
    const { fetch } = fakeFetch(() => ({
      status: 401,
      body: { description: 'Request signature mismatch for demo.buyer@example.com', code: 401, correlationId: 'corr-1', errorCode: 4003, errorName: 'app-token-signature mismatch' },
    }))
    const error = await client(fetch).getApplicantData('x').catch((e: unknown) => e)
    expect(error).toBeInstanceOf(SumsubApiError)
    const apiError = error as SumsubApiError
    expect(apiError.status).toBe(401)
    expect(apiError.errorCode).toBe(4003)
    expect(apiError.correlationId).toBe('corr-1')
    expect(apiError.message).not.toContain('example.com')
    expect(apiError.message).toContain('app-token-signature mismatch')
  })

  it('handles an error with a body that is not JSON, and a success without the documented fields', async () => {
    const bad = fakeFetch(() => ({ status: 502, body: '<html>bad gateway</html>' }))
    await expect(client(bad.fetch).getApplicantData('x')).rejects.toMatchObject({ status: 502, errorName: null })
    const odd = fakeFetch(() => ({ status: 200, body: { unexpected: true } }))
    await expect(client(odd.fetch).getApplicantData('x')).rejects.toThrow(/documented fields/)
  })

  it('refuses plain http and missing credentials', () => {
    const { fetch } = fakeFetch(() => ({ status: 200, body: {} }))
    expect(() => createSumsubClient({ appToken: TOKEN, secretKey: SECRET, fetch, baseUrl: 'http://api.sumsub.com' })).toThrow(/https/)
    expect(() => createSumsubClient({ appToken: '', secretKey: SECRET, fetch })).toThrow()
  })
})

describe('level names', () => {
  it('come from config and fail loudly when missing', () => {
    expect(resolveLevelName(LEVELS, 'company', 'standard')).toBe('demo-company-level')
    expect(() => resolveLevelName(LEVELS, 'company', 'enhanced')).toThrow(/No Sumsub level/)
    expect(() => resolveLevelName({}, 'individual', 'standard')).toThrow(/No Sumsub level/)
  })
})

describe('company beneficiaries', () => {
  it('reads the documented path and tolerates other shapes', () => {
    const profile = {
      id: 'demo-company-1',
      info: { companyInfo: { beneficiaries: [{ id: 'b1', applicantId: 'demo-applicant-2', shareSize: 100, types: ['ubo', 'director'] }] } },
    }
    expect(readCompanyBeneficiaries(profile)).toEqual([{ id: 'b1', applicantId: 'demo-applicant-2', shareSize: 100, types: ['ubo', 'director'] }])
    expect(readCompanyBeneficiaries({ id: 'x' })).toEqual([])
    expect(readCompanyBeneficiaries(null)).toEqual([])
  })
})

describe('webhooks', () => {
  const WEBHOOK_SECRET = 'demo-webhook-secret'
  const body = JSON.stringify({
    applicantId: 'demo-applicant-1',
    correlationId: 'req-demo-1',
    externalUserId: 'party-1',
    type: 'applicantReviewed',
    reviewResult: { reviewAnswer: 'GREEN' },
    reviewStatus: 'completed',
    createdAtMs: '2026-12-08 09:00:00.000',
  })
  const digest = (algorithm: string, text = body) => createHmac(algorithm, WEBHOOK_SECRET).update(text).digest('hex')
  const headers = (alg: string, value: string) => ({ 'X-Payload-Digest': value, 'X-Payload-Digest-Alg': alg })

  it('accepts a correct SHA-256 and SHA-512 digest over the raw bytes', () => {
    expect(verifySumsubWebhook({ rawBody: body, headers: headers('HMAC_SHA256_HEX', digest('sha256')), secretKey: WEBHOOK_SECRET })).toEqual({
      valid: true,
      algorithm: 'HMAC_SHA256_HEX',
    })
    const bytes = new TextEncoder().encode(body)
    expect(verifySumsubWebhook({ rawBody: bytes, headers: headers('HMAC_SHA512_HEX', digest('sha512')), secretKey: WEBHOOK_SECRET }).valid).toBe(true)
  })

  it('reads headers from a Headers object and without regard to case', () => {
    const h = new Headers({ 'x-payload-digest': digest('sha256'), 'x-payload-digest-alg': 'HMAC_SHA256_HEX' })
    expect(verifySumsubWebhook({ rawBody: body, headers: h, secretKey: WEBHOOK_SECRET }).valid).toBe(true)
    const upper = { 'X-PAYLOAD-DIGEST': digest('sha256'), 'X-PAYLOAD-DIGEST-ALG': 'HMAC_SHA256_HEX' }
    expect(verifySumsubWebhook({ rawBody: body, headers: upper, secretKey: WEBHOOK_SECRET }).valid).toBe(true)
  })

  it('refuses a changed body, a wrong secret, a short digest and missing headers', () => {
    const good = headers('HMAC_SHA256_HEX', digest('sha256'))
    expect(verifySumsubWebhook({ rawBody: body + ' ', headers: good, secretKey: WEBHOOK_SECRET })).toEqual({ valid: false, reason: 'digest_mismatch' })
    expect(verifySumsubWebhook({ rawBody: body, headers: good, secretKey: 'other' })).toEqual({ valid: false, reason: 'digest_mismatch' })
    expect(verifySumsubWebhook({ rawBody: body, headers: headers('HMAC_SHA256_HEX', 'abc'), secretKey: WEBHOOK_SECRET })).toEqual({ valid: false, reason: 'digest_mismatch' })
    expect(verifySumsubWebhook({ rawBody: body, headers: { 'x-payload-digest-alg': 'HMAC_SHA256_HEX' }, secretKey: WEBHOOK_SECRET })).toEqual({ valid: false, reason: 'missing_digest' })
    expect(verifySumsubWebhook({ rawBody: body, headers: { 'x-payload-digest': digest('sha256') }, secretKey: WEBHOOK_SECRET })).toEqual({ valid: false, reason: 'missing_algorithm' })
    expect(verifySumsubWebhook({ rawBody: body, headers: headers('HMAC_MD5_HEX', digest('md5')), secretKey: WEBHOOK_SECRET })).toEqual({ valid: false, reason: 'unsupported_algorithm' })
  })

  it('refuses a digest made with another algorithm than the header names', () => {
    expect(verifySumsubWebhook({ rawBody: body, headers: headers('HMAC_SHA512_HEX', digest('sha256')), secretKey: WEBHOOK_SECRET }).valid).toBe(false)
  })

  it('refuses legacy SHA-1 unless allowed', () => {
    const h = headers('HMAC_SHA1_HEX', digest('sha1'))
    expect(verifySumsubWebhook({ rawBody: body, headers: h, secretKey: WEBHOOK_SECRET })).toEqual({ valid: false, reason: 'legacy_algorithm_refused' })
    expect(verifySumsubWebhook({ rawBody: body, headers: h, secretKey: WEBHOOK_SECRET, allowLegacySha1: true }).valid).toBe(true)
  })

  it('accepts once, then drops the duplicate', async () => {
    const seenStore = createMemorySeenStore()
    const input = { rawBody: body, headers: headers('HMAC_SHA256_HEX', digest('sha256')), secretKey: WEBHOOK_SECRET, seenStore }
    const first = await receiveSumsubWebhook(input)
    expect(first.status).toBe('accepted')
    if (first.status === 'accepted') {
      expect(first.payload.type).toBe('applicantReviewed')
      expect(first.payload.reviewResult?.reviewAnswer).toBe('GREEN')
      expect(first.dedupeKey).toBe(webhookDedupeKey(body))
    }
    expect(await receiveSumsubWebhook(input)).toEqual({ status: 'duplicate', dedupeKey: webhookDedupeKey(body) })
    expect(seenStore.size()).toBe(1)
  })

  it('handles a different event with the same correlation id', async () => {
    const seenStore = createMemorySeenStore()
    const other = body.replace('applicantReviewed', 'applicantPending')
    const a = await receiveSumsubWebhook({ rawBody: body, headers: headers('HMAC_SHA256_HEX', digest('sha256')), secretKey: WEBHOOK_SECRET, seenStore })
    const b = await receiveSumsubWebhook({ rawBody: other, headers: headers('HMAC_SHA256_HEX', digest('sha256', other)), secretKey: WEBHOOK_SECRET, seenStore })
    expect(a.status).toBe('accepted')
    expect(b.status).toBe('accepted')
  })

  it('processes a retry after the key was given back', async () => {
    const seenStore = createMemorySeenStore()
    const input = { rawBody: body, headers: headers('HMAC_SHA256_HEX', digest('sha256')), secretKey: WEBHOOK_SECRET, seenStore }
    const first = await receiveSumsubWebhook(input)
    if (first.status !== 'accepted') throw new Error('expected accepted')
    await seenStore.forget?.(first.dedupeKey)
    expect((await receiveSumsubWebhook(input)).status).toBe('accepted')
  })

  it('remembers nothing when the signature is wrong or the payload is not a webhook', async () => {
    const seenStore = createMemorySeenStore()
    const forged = await receiveSumsubWebhook({ rawBody: body, headers: headers('HMAC_SHA256_HEX', 'f'.repeat(64)), secretKey: WEBHOOK_SECRET, seenStore })
    expect(forged).toEqual({ status: 'rejected', reason: 'digest_mismatch' })
    const notJson = 'someText'
    const odd = await receiveSumsubWebhook({ rawBody: notJson, headers: headers('HMAC_SHA256_HEX', digest('sha256', notJson)), secretKey: WEBHOOK_SECRET, seenStore })
    expect(odd).toEqual({ status: 'rejected', reason: 'invalid_payload' })
    expect(seenStore.size()).toBe(0)
  })
})

/* AML case, document images and their download (read 10 December 2026). */

/** The first response example on https://docs.sumsub.com/reference/get-aml-case-data, comments removed. */
const AML_CASE_EXAMPLE = {
  id: '67ee727396ecd60b9d001461',
  createdAt: '2025-04-03 11:35:16',
  targetEntityType: 'applicant',
  targetEntityId: '67ee726a96ecd60b9d001439',
  vendorAttribution: 'Powered by ComplyAdvantage CSOM',
  ongoingMonitoring: { enabled: false },
  review: { reviewAnswer: 'GREEN' },
  riskLabels: ['crime', 'adverseMedia', 'terrorism', 'fitnessProbity', 'pep'],
  hits: [
    {
      id: '8BX9MTAENC6WJOI',
      name: 'John Doe',
      entityType: 'individual',
      birthDates: ['1961-09-16'],
      birthYears: ['1961'],
      sources: [
        { type: 'watchlist', name: 'United States New York Department of Corrections Most Wanted', url: 'https://doccs.ny.gov/osi-most-wanted', startDate: '2019-09-11 00:00:00', endDate: '2020-06-03 00:00:00' },
      ],
      review: { matchStatus: 'false_positive', whitelisted: false, modifiedAt: '2025-04-03 11:35:27', ruleId: 'dismissLowScoreHits', rulesChainId: '68d1f2a3b4c5d6e7f8a9b0c1' },
      riskLabels: ['crime'],
    },
  ],
}

describe('client: AML and documents', () => {
  it('reads the AML case at the documented path, signed', async () => {
    const { fetch, calls } = fakeFetch(() => ({ status: 200, body: AML_CASE_EXAMPLE }))
    const amlCase = await client(fetch).getAmlCase('67ee726a96ecd60b9d001439')
    expect(amlCase.hits?.[0]?.id).toBe('8BX9MTAENC6WJOI')
    expect(amlCase.review?.reviewAnswer).toBe('GREEN')
    const call = calls[0] as Call
    expect(call.method).toBe('GET')
    expect(call.url).toBe('https://api.sumsub.com/resources/api/applicants/67ee726a96ecd60b9d001439/amlCase')
    expect(call.body).toBeUndefined()
    expectSigned(call)
  })

  it('throws a SumsubApiError for the documented 404 answer', async () => {
    const { fetch } = fakeFetch(() => ({ status: 404, body: { code: 404, correlationId: '43251cefe02b3ea2484df0a10e364a12', errorCode: 0, description: 'HTTP 404 Not Found' } }))
    const error = await client(fetch).getAmlCase('demo-applicant').catch((caught: unknown) => caught)
    expect(error).toBeInstanceOf(SumsubApiError)
    expect((error as SumsubApiError).status).toBe(404)
  })

  it('runs an AML check with no body and reads { ok: 1 }', async () => {
    const { fetch, calls } = fakeFetch(() => ({ status: 200, body: { ok: 1 } }))
    expect(await client(fetch).runAmlCheck('demo-applicant')).toEqual({ ok: 1 })
    const call = calls[0] as Call
    expect(call.method).toBe('POST')
    expect(call.url).toBe('https://api.sumsub.com/resources/applicants/demo-applicant/recheck/aml')
    expect(call.body).toBeUndefined()
    expectSigned(call)
  })

  it('lists document images at the path in the page heading', async () => {
    const items = [{ id: '393800000', previewId: '1264200000', addedDate: '2024-10-01 16:31:51', fileMetadata: { fileName: 'docapture_manual_front_side.jpg', fileType: 'jpeg', fileSize: 255588, resolution: { width: 1280, height: 720 } }, idDocDef: { country: 'PRT', idDocType: 'DRIVERS', idDocSubType: 'FRONT_SIDE' }, attemptId: 'eaHEj', source: 'docapture' }]
    const { fetch, calls } = fakeFetch(() => ({ status: 200, body: { items, totalItems: 1 } }))
    const answer = await client(fetch).getDocumentImages('demo-applicant')
    expect(answer.items[0]?.idDocDef?.idDocType).toBe('DRIVERS')
    expect((calls[0] as Call).url).toBe('https://api.sumsub.com/resources/applicants/demo-applicant/metadata/resources')
    expectSigned(calls[0] as Call)
  })

  it('downloads an image as bytes with its content type', async () => {
    const calls: Call[] = []
    const bytes = new Uint8Array([0xff, 0xd8, 0xff, 0x00])
    const fetch: SumsubFetch = async (url, init) => {
      calls.push({ url, method: init.method, headers: init.headers })
      return { ok: true, status: 200, text: async () => '', arrayBuffer: async () => bytes.buffer.slice(0), headers: { get: (name: string) => (name.toLowerCase() === 'content-type' ? 'image/jpeg' : null) } }
    }
    const content = await client(fetch).downloadDocumentImage('5f649369aee05c75ea500000', '1045510331')
    expect([...content.bytes]).toEqual([...bytes])
    expect(content.contentType).toBe('image/jpeg')
    expect((calls[0] as Call).url).toBe('https://api.sumsub.com/resources/applicants/5f649369aee05c75ea500000/resources/1045510331')
    expectSigned(calls[0] as Call)
  })

  it('refuses a download when the fetch cannot read bytes, and reports a failed download as an API error', async () => {
    const { fetch } = fakeFetch(() => ({ status: 200, body: '' }))
    await expect(client(fetch).downloadDocumentImage('a', 'b')).rejects.toThrow(/binary/)
    const { fetch: failing } = fakeFetch(() => ({ status: 404, body: { code: 404, description: 'HTTP 404 Not Found' } }))
    await expect(client(failing).downloadDocumentImage('a', 'b')).rejects.toBeInstanceOf(SumsubApiError)
  })
})
