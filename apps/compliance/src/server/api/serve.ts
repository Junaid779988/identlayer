/**
 * What a route handler under src/app/api/v1 calls. It answers through
 * handleApiRequest with the app's own store, rate limiter and webhook sender.
 */
import 'server-only'
import { apiErrorBody, API_ERROR_STATUS } from '@identlayer/core'
import { randomUUID } from 'node:crypto'
import { apiCtxBase, apiRateLimiter, getApiDeps } from './deps'
import { handleApiRequest, type ApiOperation, type ApiWork } from './handler'
import { API_ROUTES } from './operations'
import type { OperationId } from './openapi'

export type { ApiOperation, ApiWork } from './handler'

export function serveApi(request: Request, operation: ApiOperation, work: ApiWork): Promise<Response> {
  return handleApiRequest(request, operation, work, { base: apiCtxBase, deps: getApiDeps, limiter: apiRateLimiter })
}

/** Serve one documented operation. Path parameters come from the route's own folder names. */
export async function serveOperation(request: Request, id: OperationId, params: Promise<Record<string, string | string[] | undefined>> | Record<string, string> = {}): Promise<Response> {
  const resolved = await params
  const values = Object.fromEntries(Object.entries(resolved).map(([key, value]) => [key, param(value)]))
  const route = API_ROUTES[id]
  return serveApi(request, route.operation, route.work(values))
}

/** For an address under /api/v1 that does not exist, or a method it does not take. Same error shape as everything else. */
export function apiNotFound(code: 'not_found' | 'method_not_allowed' = 'not_found'): Response {
  const requestId = `req_${randomUUID()}`
  return new Response(JSON.stringify(apiErrorBody(code, requestId)), {
    status: API_ERROR_STATUS[code],
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-request-id': requestId },
  })
}

/** Path parameters arrive as strings; anything too long is refused by the use-case's own schema. */
export function param(value: string | string[] | undefined): string {
  return typeof value === 'string' ? value : ''
}

/** For a method an existing address does not take: 405 with the usual error object, never an empty body. */
export function methodNotAllowed(): Response {
  return apiNotFound('method_not_allowed')
}
