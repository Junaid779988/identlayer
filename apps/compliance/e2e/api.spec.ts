/**
 * The public API and webhooks (M14), through the running app.
 *
 * It runs on its own server, port and data directory, so it never touches the
 * shared build or another surface's run:
 *
 *   E2E_PORT=3114 E2E_DATA_NAME=api-e2e NEXT_DIST_DIR=.next-api-e2e \
 *   E2E_SERVER_COMMAND='node_modules/.bin/jiti scripts/seed-reset.ts && node_modules/.bin/next dev -p 3114' \
 *   node_modules/.bin/playwright test --project=api
 *
 * Acceptance:
 *  - The owner makes keys in settings; each key is shown once.
 *  - A key without the scope an operation needs is refused; a revoked key is refused.
 *  - Sending the same POST again with the same Idempotency-Key does not start a second deal.
 *  - A party whose deal has a REAR draft reads exactly like an identical party
 *    without one, in every API answer and every webhook message.
 *  - Webhook signatures verify with the endpoint's secret.
 *  - An agent sees the page read-only; the reference renders from the OpenAPI document.
 */
import { expect, test, type APIRequestContext, type Page } from '@playwright/test'
import crypto from 'node:crypto'
import http from 'node:http'
import type { AddressInfo } from 'node:net'
import { holdsDesktopLayout, signInAs, streamed } from './helpers'

test.describe.configure({ mode: 'serial' })

const OFFICER_WORDS = /\b(REAR|DPMSR|STR|SAR|PNMR|CNMR|goAML)\b|suspici|report|screening result|match|risk|red flag|\bhold\b/i
const TWINS = 'Demo Api Twins'

interface Received {
  headers: http.IncomingHttpHeaders
  body: string
}

const received: Received[] = []
let receiver: http.Server
let receiverUrl = ''
let fullKey = ''
let readKey = ''
let secret = ''

test.beforeAll(async () => {
  receiver = http.createServer((request, response) => {
    const chunks: Buffer[] = []
    request.on('data', (chunk: Buffer) => chunks.push(chunk))
    request.on('end', () => {
      received.push({ headers: request.headers, body: Buffer.concat(chunks).toString('utf8') })
      response.writeHead(204).end()
    })
  })
  await new Promise<void>((resolve) => receiver.listen(0, '127.0.0.1', resolve))
  receiverUrl = `http://127.0.0.1:${String((receiver.address() as AddressInfo).port)}/hooks`
})

test.afterAll(async () => {
  await new Promise<void>((resolve) => receiver.close(() => resolve()))
})

/** The check a CRM makes: HMAC SHA-256 of "t.body" with the secret, compared in constant time, within 5 minutes. */
function signatureVerifies(message: Received, key: string): boolean {
  const header = String(message.headers['identlayer-signature'] ?? '')
  const parts = Object.fromEntries(header.split(',').map((part) => part.split('=') as [string, string]))
  const t = Number(parts['t'])
  const v1 = parts['v1'] ?? ''
  const expected = crypto.createHmac('sha256', key).update(`${String(t)}.${message.body}`).digest('hex')
  if (!Number.isFinite(t) || expected.length !== v1.length) return false
  return crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(v1))
}

function shape(value: unknown, ids: readonly string[]): unknown {
  let text = JSON.stringify(value)
  for (const id of ids) text = text.split(id).join('ID')
  return JSON.parse(text.replace(/"\d{4}-\d{2}-\d{2}T[^"]+"/g, '"TIME"').replace(/https?:\/\/[^"]+/g, 'URL'))
}

async function api(request: APIRequestContext, method: 'GET' | 'POST' | 'DELETE', path: string, key: string, body?: unknown, idempotencyKey?: string) {
  const headers: Record<string, string> = { authorization: `Bearer ${key}` }
  if (idempotencyKey !== undefined) headers['idempotency-key'] = idempotencyKey
  const response = await request.fetch(`/api/v1${path}`, { method, headers, ...(body !== undefined ? { data: body } : {}) })
  return { status: response.status(), headers: response.headers(), body: (await response.json()) as Record<string, any> }
}

async function makeKey(page: Page, name: string, scopes: readonly string[]): Promise<string> {
  const disclosure = page.getByTestId('create-key-disclosure')
  if (!(await disclosure.evaluate((node) => (node as HTMLDetailsElement).open))) await disclosure.locator('summary').click()
  const form = page.getByTestId('create-key')
  await form.getByLabel('Name').fill(name)
  for (const scope of scopes) await form.getByRole('checkbox', { name: new RegExp(scope.replace(':', '.')) }).check()
  await form.getByRole('button', { name: 'Make key' }).click()
  const value = page.getByTestId('new-key-value')
  await expect(value).toHaveValue(/^il_test_/)
  const token = await value.inputValue()
  await page.getByTestId('new-key').getByRole('button', { name: 'I have copied it' }).click()
  await expect(page.getByTestId('new-key')).toHaveCount(0)
  return token
}

test('the owner makes keys and a webhook endpoint; each secret is shown once', async ({ page }) => {
  await signInAs(page, 'owner')
  await page.goto('/app/settings/api')
  await streamed(page)
  await expect(page.getByRole('heading', { level: 1, name: 'API and webhooks' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'API and webhooks' }).first()).toHaveAttribute('aria-current', 'page')
  await expect(page.getByText('No API keys yet.')).toBeVisible()
  await expect(page.getByText('No webhook endpoints yet.')).toBeVisible()
  /* The summary row is in the real estate colour, lagoon, like the rest of the page: no card in another sector's colour. */
  const summary = page.getByTestId('api-summary').locator(':scope > div')
  await expect(summary).toHaveCount(3)
  for (const card of await summary.all()) {
    await expect(card).toHaveClass(/\bbg-lagoon-50\b/)
    await expect(card).not.toHaveClass(/\bbg-(cobalt|iris|saffron|rose)-50\b/)
  }

  fullKey = await makeKey(page, 'Demo CRM full', ['deals:read', 'deals:write', 'parties:write', 'links:write', 'webhooks:manage'])
  readKey = await makeKey(page, 'Demo CRM read only', ['deals:read'])
  await expect(page.getByTestId('api-key')).toHaveCount(2)
  /* After the reload the full key is nowhere on the page: only its prefix. */
  await page.reload()
  await streamed(page)
  await expect(page.locator('#main-content')).not.toContainText(fullKey)
  await expect(page.locator('#main-content')).toContainText(fullKey.slice(0, 12))

  await page.getByTestId('create-endpoint-disclosure').locator('summary').click()
  const form = page.getByTestId('create-endpoint')
  await form.getByLabel('Address').fill('http://user:pass@example.com/x')
  await form.getByRole('button', { name: 'Add endpoint' }).click()
  await expect(form).toContainText(/user name and password/)
  await form.getByLabel('Address').fill(receiverUrl)
  await form.getByRole('button', { name: 'Add endpoint' }).click()
  const value = page.getByTestId('new-secret-value')
  await expect(value).toHaveValue(/^whsec_/)
  secret = await value.inputValue()
  await page.getByTestId('new-secret').getByRole('button', { name: 'I have copied it' }).click()
  await expect(page.getByTestId('webhook-endpoint')).toHaveCount(1)
  await expect(page.locator('#main-content')).not.toContainText(secret)
})

test('a key without the scope is refused, and a bad or missing key is refused', async ({ request }) => {
  const refused = await api(request, 'POST', '/deals', readKey, { type: 'purchase', emirate: 'Dubai', community: 'Demo Scope', unit: '1' })
  expect(refused.status).toBe(403)
  expect(refused.body['error']).toMatchObject({ code: 'insufficient_scope', details: ['scope: this operation needs deals:write'] })
  expect(typeof refused.body['error'].requestId).toBe('string')
  expect((await api(request, 'GET', '/deals', readKey)).status).toBe(200)
  expect((await api(request, 'GET', '/deals', 'il_test_not-a-real-key-at-all-not-a-real-key-at-al')).body['error'].code).toBe('unauthorized')
  const none = await request.get('/api/v1/deals')
  expect(none.status()).toBe(401)
  expect((await api(request, 'GET', '/nothing-here', fullKey)).status).toBe(404)
})

test('the same POST sent again with the same Idempotency-Key starts one deal', async ({ request }) => {
  const body = { type: 'purchase', emirate: 'Dubai', community: 'Demo Retry', unit: '7', tenure: 'freehold' }
  const first = await api(request, 'POST', '/deals', fullKey, body, 'e2e-retry-1')
  const again = await api(request, 'POST', '/deals', fullKey, body, 'e2e-retry-1')
  expect(first.status).toBe(201)
  expect(again.status).toBe(201)
  expect(again.body['id']).toBe(first.body['id'])
  expect(again.headers['idempotent-replayed']).toBe('true')
  const reused = await api(request, 'POST', '/deals', fullKey, { ...body, unit: '8' }, 'e2e-retry-1')
  expect(reused.body['error'].code).toBe('idempotency_key_reused')
  const list = await api(request, 'GET', '/deals?limit=100', fullKey)
  expect((list.body['data'] as Array<{ community: string }>).filter((deal) => deal.community === 'Demo Retry')).toHaveLength(1)
})

test('a party with a REAR draft reads exactly like an identical party without one, in answers and webhooks', async ({ page, request }) => {
  const make = async (unit: string, method: 'cash' | 'bank_transfer') => {
    const deal = await api(request, 'POST', '/deals', fullKey, { type: 'purchase', emirate: 'Dubai', community: TWINS, unit, tenure: 'freehold', priceAed: 2_100_000 }, `twin-deal-${unit}`)
    const party = await api(request, 'POST', `/deals/${String(deal.body['id'])}/parties`, fullKey, { side: 'buyer', kind: 'individual', displayName: 'Demo Buyer Twin' }, `twin-party-${unit}`)
    await api(request, 'POST', `/parties/${String(party.body['id'])}/links`, fullKey, {}, `twin-link-${unit}`)
    const payment = await api(request, 'POST', `/deals/${String(deal.body['id'])}/payments`, fullKey, { method, amountAed: 60_000, paidOn: '2026-12-09', payerPartyId: party.body['id'] }, `twin-pay-${unit}`)
    expect(payment.status).toBe(201)
    return { unit, dealId: String(deal.body['id']), partyId: String(party.body['id']), paymentId: String(payment.body['id']), answers: [deal.body, party.body, payment.body] }
  }
  const withDraft = await make('TWIN-ONE', 'cash')
  const without = await make('TWIN-TWO', 'bank_transfer')

  /* The precondition, seen by the officer: a REAR draft for the cash deal only. */
  await signInAs(page, 'officer')
  await page.goto('/console/reports')
  await streamed(page)
  const drafts = page.getByTestId('report-drafts').locator('> li[data-report-type="REAR"]', { hasText: TWINS })
  await expect(drafts).toHaveCount(1)
  await expect(drafts).toContainText('TWIN-ONE')

  const read = async (twin: typeof withDraft) => ({
    deal: (await api(request, 'GET', `/deals/${twin.dealId}`, fullKey)).body,
    party: (await api(request, 'GET', `/parties/${twin.partyId}`, fullKey)).body,
  })
  const a = await read(withDraft)
  const b = await read(without)
  expect(a.party['status']).toBe('with_party')
  expect(shape(a, [withDraft.dealId, withDraft.partyId, 'TWIN-ONE'])).toEqual(shape(b, [without.dealId, without.partyId, 'TWIN-TWO']))
  const list = (await api(request, 'GET', '/deals?limit=100', fullKey)).body['data'] as Array<{ id: string }>
  const listed = (twin: typeof withDraft) => shape(list.find((deal) => deal.id === twin.dealId), [twin.dealId, twin.partyId, twin.unit])
  expect(listed(withDraft)).toEqual(listed(without))

  /* Every webhook about the two parties says the same, apart from ids, times and the method the brokerage entered. */
  await expect.poll(() => received.filter((message) => message.body.includes(without.paymentId)).length).toBeGreaterThan(0)
  const about = (twin: typeof withDraft) =>
    received
      .filter((message) => message.body.includes(twin.dealId))
      .map((message) => JSON.parse(message.body) as { type: string; data: unknown })
      .map((event) => shape({ type: event.type, data: event.data }, [twin.dealId, twin.partyId, twin.paymentId, twin.unit]))
      .map((event) => JSON.parse(JSON.stringify(event).replace(/"method":"(cash|bank_transfer)"/, '"method":"M"')))
  expect(about(withDraft).length).toBeGreaterThanOrEqual(3)
  expect(about(withDraft)).toEqual(about(without))

  const everything = JSON.stringify([a, b, list, withDraft.answers, without.answers, received.map((message) => message.body)])
  const found = OFFICER_WORDS.exec(everything)
  expect(found === null ? null : everything.slice(Math.max(0, found.index - 40), found.index + 20)).toBeNull()
})

test('every webhook message carries a signature that verifies with the secret, and a wrong secret fails', async () => {
  expect(received.length).toBeGreaterThan(0)
  const types = new Set(received.map((message) => (JSON.parse(message.body) as { type: string }).type))
  expect([...types].sort()).toEqual(expect.arrayContaining(['deal.created', 'party.status_changed', 'payment.recorded']))
  for (const message of received) {
    expect(signatureVerifies(message, secret)).toBe(true)
    expect(signatureVerifies(message, `${secret}x`)).toBe(false)
    expect(signatureVerifies({ ...message, body: `${message.body} ` }, secret)).toBe(false)
    expect(message.headers['identlayer-event-type']).toBe((JSON.parse(message.body) as { type: string }).type)
  }
})

test('the owner sees deliveries and calls, revokes a key, and the revoked key is refused', async ({ page, request }) => {
  await signInAs(page, 'owner')
  await page.goto('/app/settings/api')
  await streamed(page)
  await expect(page.getByTestId('webhook-delivery').first()).toHaveAttribute('data-state', 'delivered')
  await expect(page.getByTestId('api-request').first()).toBeVisible()
  await expect(page.getByTestId('api-requests')).toContainText('POST /api/v1/deals')
  await expect(page.locator('[data-testid="api-key"][data-name="Demo CRM read only"] [data-testid="last-used"]')).toContainText('Last used')

  /* Send again: a manual attempt, delivered to the same receiver. */
  const before = received.length
  await page.getByTestId('webhook-delivery').first().getByTestId('redeliver').click()
  await expect(page.getByText('Sent again', { exact: true })).toBeVisible()
  expect(received.length).toBe(before + 1)
  expect(signatureVerifies(received[received.length - 1] as Received, secret)).toBe(true)

  const row = page.locator('[data-testid="api-key"][data-name="Demo CRM read only"]')
  await row.getByTestId('revoke-key').click()
  await expect(page.getByRole('dialog')).toContainText('Revoke Demo CRM read only')
  await page.getByTestId('revoke-key-confirm').click()
  await expect(row).toHaveAttribute('data-state', 'revoked')

  const refused = await api(request, 'GET', '/deals', readKey)
  expect(refused.status).toBe(401)
  expect(refused.body['error'].code).toBe('key_revoked')
  expect((await api(request, 'GET', '/deals', fullKey)).status).toBe(200)

  /* The refused call is in the log too. */
  await page.reload()
  await streamed(page)
  await expect(page.locator('[data-testid="api-request"][data-status="401"]').first()).toBeVisible()
})

test('an agent sees the page read-only, with no keys, endpoints or calls', async ({ page }) => {
  await signInAs(page, 'agent')
  await page.goto('/app/settings/api')
  await streamed(page)
  await expect(page.getByTestId('read-only')).toBeVisible()
  await expect(page.getByTestId('api-key')).toHaveCount(0)
  await expect(page.getByTestId('create-key')).toHaveCount(0)
  await expect(page.getByTestId('api-requests')).toHaveCount(0)
  await expect(page.locator('#main-content')).not.toContainText(fullKey.slice(0, 12))
})

test('the reference renders every operation, and the OpenAPI document is 3.1', async ({ page, request }) => {
  const document = (await (await request.get('/api/v1/openapi.json')).json()) as { openapi: string; paths: Record<string, unknown>; webhooks: Record<string, unknown> }
  expect(document.openapi).toBe('3.1.0')
  expect(Object.keys(document.webhooks).sort()).toEqual(['deal.created', 'party.link_completed', 'party.status_changed', 'payment.recorded'])
  expect(JSON.stringify(document)).not.toMatch(/\b(REAR|STR|SAR|goAML)\b|suspici|screening result|risk rating/i)

  await signInAs(page, 'owner')
  await page.goto('/app/settings/api/reference')
  await streamed(page)
  await expect(page.getByRole('heading', { level: 1, name: 'API reference' })).toBeVisible()
  await expect(page.getByTestId('operation')).toHaveCount(10)
  await expect(page.getByTestId('base-url')).toContainText('/api/v1')
  await page.keyboard.press('Tab')
  await expect(page.locator(':focus')).toBeVisible()
})

/* Review of M14: secrets shown once stay shown once, every refusal has the error shape, and nobody but the owner or an admin gets the lists. */
test('a retried "add endpoint" does not show the signing secret again, and a wrong method answers with the error object', async ({ request }) => {
  const body = { url: 'https://crm.example.com/review-hooks', events: ['deal.created'] }
  const first = await api(request, 'POST', '/webhook-endpoints', fullKey, body, 'e2e-endpoint-1')
  expect(first.status).toBe(201)
  expect(String(first.body['secret'])).toMatch(/^whsec_/)
  const again = await api(request, 'POST', '/webhook-endpoints', fullKey, body, 'e2e-endpoint-1')
  expect(again.status).toBe(409)
  expect(JSON.stringify(again.body)).not.toMatch(/whsec_/)
  const listed = await api(request, 'GET', '/webhook-endpoints?limit=100', fullKey)
  expect((listed.body['data'] as Array<{ url: string }>).filter((row) => row.url === body.url)).toHaveLength(1)
  expect(JSON.stringify(listed.body)).not.toMatch(/whsec_/)
  await api(request, 'DELETE', `/webhook-endpoints/${String(first.body['id'])}`, fullKey)

  for (const [method, path] of [['PUT', '/deals'], ['GET', '/deals/x/parties'], ['DELETE', '/parties/x'], ['GET', '/webhook-endpoints/x']] as const) {
    const response = await request.fetch(`/api/v1${path}`, { method, headers: { authorization: `Bearer ${fullKey}` } })
    expect(response.status(), `${method} ${path}`).toBe(405)
    expect(((await response.json()) as { error: { code: string } }).error.code).toBe('method_not_allowed')
  }
  const bad = await api(request, 'GET', '/deals?limit=abc', fullKey)
  expect(bad.body['error'].details).toEqual(['limit: use a whole number from 1 to 100'])
})

test('nobody but the owner or an admin receives keys, endpoints or calls, in the page or its data', async ({ page }) => {
  for (const persona of ['officer', 'deputy', 'agent-2', 'viewer', 'developer-owner', 'managed-officer', 'platform-admin'] as const) {
    await signInAs(page, persona)
    const response = await page.request.get('/app/settings/api')
    const html = await response.text()
    expect(html, persona).not.toContain(fullKey.slice(0, 12))
    expect(html, persona).not.toContain('Demo CRM full')
    expect(html, persona).not.toContain(receiverUrl)
    expect(html, persona).not.toMatch(/whsec_[A-Za-z0-9_-]{10}/)
    await page.context().clearCookies()
  }
})

for (const width of [390, 1440]) {
  test(`the settings page and reference fit at ${String(width)}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 })
    await signInAs(page, 'owner')
    for (const path of ['/app/settings/api', '/app/settings/api/reference']) {
      await page.goto(path)
      await streamed(page)
      await expect(page.locator('#main-content h1')).toBeVisible()
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
      expect(overflow, path).toBeLessThanOrEqual(0)
      if (width === 1440) await holdsDesktopLayout(page, path)
    }
  })
}
