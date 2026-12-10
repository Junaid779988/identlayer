/**
 * A fake Stripe at the HTTP boundary, for tests: passed to the SDK as its
 * `httpClient` (`StripeConfig.httpClient`, the `HttpClientInterface` of
 * node_modules/stripe/esm/net/HttpClient.d.ts), so every request goes through
 * the real SDK (paths, form encoding, headers, retries, errors) and only the
 * network is replaced. Answers are built from the shapes in the SDK's types
 * (esm/resources/*.d.ts) and hold only the fields the gateway reads plus each
 * object's `id` and `object`.
 */
import type { StripeHttpClient } from '../billing-stripe'

export interface FakeStripeRequest {
  method: string
  path: string
  query: URLSearchParams
  /** The form body the SDK sent, decoded. */
  form: URLSearchParams
  headers: Record<string, string>
}

export type FakeStripeRoute = (request: FakeStripeRequest) => { status?: number; body: unknown } | null

export interface FakeStripe {
  client: StripeHttpClient
  requests: FakeStripeRequest[]
  /** Routes are tried newest first; the first that answers wins. */
  on(route: FakeStripeRoute): void
}

/** Answers a method and exact path (no query) with a body. */
export const answer =
  (method: string, path: string, body: unknown, status = 200): FakeStripeRoute =>
  (request) =>
    request.method === method && request.path === path ? { status, body } : null

export function createFakeStripe(): FakeStripe {
  const routes: FakeStripeRoute[] = []
  const requests: FakeStripeRequest[] = []
  const client: StripeHttpClient = {
    getClientName: () => 'fake',
    async makeRequest(_host, _port, fullPath, method, headers, requestData) {
      const [pathOnly = '', search = ''] = fullPath.split('?')
      const request: FakeStripeRequest = {
        method,
        path: pathOnly,
        query: new URLSearchParams(search),
        form: new URLSearchParams(requestData),
        headers: Object.fromEntries(Object.entries(headers).map(([key, value]) => [key.toLowerCase(), String(value)])),
      }
      requests.push(request)
      let found: { status?: number; body: unknown } | null = null
      for (const route of [...routes].reverse()) {
        found = route(request)
        if (found !== null) break
      }
      const status = found?.status ?? 404
      const body = found?.body ?? { error: { type: 'invalid_request_error', message: `No fake for ${method} ${pathOnly}` } }
      return {
        getStatusCode: () => status,
        getHeaders: () => ({ 'request-id': `req_fake_${String(requests.length)}` }),
        getRawResponse: () => null,
        toStream: () => null,
        /* A fresh copy each time: the SDK marks every answer it reads (`lastResponse`). */
        toJSON: async () => structuredClone(body),
      }
    },
  }
  return { client, requests, on: (route) => routes.push(route) }
}

/** A subscription as `GET /v1/subscriptions/:id` returns it (`Subscription`, esm/resources/Subscriptions.d.ts). */
export function fakeSubscription(input: {
  id: string
  customer: string
  status: string
  priceId: string
  quantity: number
  periodStart: Date
  periodEnd: Date
  orgId?: string
  overagePriceId?: string
}) {
  const item = (id: string, priceId: string, quantity: number | undefined) => ({
    id,
    object: 'subscription_item',
    price: { id: priceId, object: 'price' },
    ...(quantity !== undefined ? { quantity } : {}),
    current_period_start: Math.floor(input.periodStart.getTime() / 1000),
    current_period_end: Math.floor(input.periodEnd.getTime() / 1000),
  })
  return {
    id: input.id,
    object: 'subscription',
    customer: input.customer,
    status: input.status,
    metadata: input.orgId !== undefined ? { orgId: input.orgId } : {},
    items: {
      object: 'list',
      data: [item('si_base', input.priceId, input.quantity), ...(input.overagePriceId !== undefined ? [item('si_overage', input.overagePriceId, undefined)] : [])],
      has_more: false,
    },
  }
}
