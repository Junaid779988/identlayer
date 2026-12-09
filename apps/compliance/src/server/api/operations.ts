/**
 * Every API operation: its method, documented route, scope, and the use-case
 * it runs. The route handlers under src/app/api/v1 and the tests both use
 * this table, so what is tested is what is served.
 */
import type { ApiScope } from '@identlayer/core'
import {
  apiAddParty,
  apiCreateDeal,
  apiGetDeal,
  apiGetParty,
  apiListDeals,
  apiRecordPayment,
  apiSendLink,
  createWebhookEndpoint,
  disableWebhookEndpoint,
  toApiEndpoint,
  webhookEndpointsForClient,
} from '../usecases'
import type { ApiOperation, ApiWork } from './handler'
import type { OperationId } from './openapi'

type Params = Record<string, string>

export interface ApiRoute {
  operation: ApiOperation
  work: (params: Params) => ApiWork
}

function pageQuery(query: URLSearchParams): { limit?: number; cursor?: string } {
  return {
    ...(query.has('limit') ? { limit: query.get('limit') as unknown as number } : {}),
    ...(query.has('cursor') ? { cursor: query.get('cursor') ?? '' } : {}),
  }
}

const op = (method: ApiOperation['method'], route: string, scope: ApiScope, extra: Partial<ApiOperation> = {}): ApiOperation => ({ method, route, scope, ...extra })

export const API_ROUTES: Record<OperationId, ApiRoute> = {
  listDeals: {
    operation: op('GET', '/v1/deals', 'deals:read'),
    work: () => async (ctx, { query }) => ({ status: 200, body: await apiListDeals(ctx, pageQuery(query)) }),
  },
  createDeal: {
    operation: op('POST', '/v1/deals', 'deals:write'),
    work: () => async (ctx, { body }) => ({ status: 201, body: await apiCreateDeal(ctx, body as never) }),
  },
  getDeal: {
    operation: op('GET', '/v1/deals/{dealId}', 'deals:read'),
    work: (params) => async (ctx) => ({ status: 200, body: await apiGetDeal(ctx, { dealId: params['dealId'] ?? '' }) }),
  },
  addParty: {
    operation: op('POST', '/v1/deals/{dealId}/parties', 'parties:write'),
    work: (params) => async (ctx, { body }) => ({ status: 201, body: await apiAddParty(ctx, { ...body, dealId: params['dealId'] ?? '' } as never) }),
  },
  recordPayment: {
    operation: op('POST', '/v1/deals/{dealId}/payments', 'deals:write'),
    work: (params) => async (ctx, { body }) => ({ status: 201, body: await apiRecordPayment(ctx, { ...body, dealId: params['dealId'] ?? '' } as never) }),
  },
  getParty: {
    operation: op('GET', '/v1/parties/{partyId}', 'deals:read'),
    work: (params) => async (ctx) => ({ status: 200, body: await apiGetParty(ctx, { partyId: params['partyId'] ?? '' }) }),
  },
  sendLink: {
    /* The answer holds the link's address, shown once: it is not kept for an idempotent replay. */
    operation: op('POST', '/v1/parties/{partyId}/links', 'links:write', { secretAnswer: true }),
    work: (params) => async (ctx, { body }) => ({ status: 201, body: await apiSendLink(ctx, { ...body, partyId: params['partyId'] ?? '' } as never) }),
  },
  listWebhookEndpoints: {
    operation: op('GET', '/v1/webhook-endpoints', 'webhooks:manage'),
    work: () => async (ctx, { query, deps }) => ({ status: 200, body: await webhookEndpointsForClient(ctx, pageQuery(query), deps) }),
  },
  createWebhookEndpoint: {
    /* The answer holds the signing secret, shown once: it is not kept for an idempotent replay. */
    operation: op('POST', '/v1/webhook-endpoints', 'webhooks:manage', { secretAnswer: true }),
    work: () => async (ctx, { body, deps }) => {
      const { endpoint, secret } = await createWebhookEndpoint(ctx, body as never, deps)
      return { status: 201, body: { ...toApiEndpoint(endpoint), secret } }
    },
  },
  disableWebhookEndpoint: {
    operation: op('DELETE', '/v1/webhook-endpoints/{endpointId}', 'webhooks:manage'),
    work: (params) => async (ctx, { deps }) => {
      const { endpoint } = await disableWebhookEndpoint(ctx, { endpointId: params['endpointId'] ?? '' }, deps)
      return { status: 200, body: toApiEndpoint(endpoint) }
    },
  },
}
