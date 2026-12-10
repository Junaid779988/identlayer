/**
 * One error shape for every API answer that is not a success:
 *
 *   { "error": { "code": "insufficient_scope", "message": "...", "details": [], "requestId": "req_..." } }
 *
 * `code` is stable and documented. `message` is plain English for a
 * developer. `details` lists field problems for `invalid_request`. Nothing
 * in an error ever names a record the key may not see: a deal of another
 * client reads as `not_found`, exactly like a deal that does not exist.
 */

import { tippingOffWords } from './email'

export const API_ERROR_CODES = [
  'invalid_request',
  'unauthorized',
  'key_revoked',
  'insufficient_scope',
  'not_permitted',
  'not_found',
  'method_not_allowed',
  'conflict',
  'idempotency_key_reused',
  'idempotency_in_progress',
  'blocked',
  'payload_too_large',
  'rate_limited',
  'not_configured',
  'internal_error',
] as const
export type ApiErrorCode = (typeof API_ERROR_CODES)[number]

export const API_ERROR_STATUS: Record<ApiErrorCode, number> = {
  invalid_request: 400,
  unauthorized: 401,
  key_revoked: 401,
  insufficient_scope: 403,
  not_permitted: 403,
  not_found: 404,
  method_not_allowed: 405,
  conflict: 409,
  idempotency_key_reused: 422,
  idempotency_in_progress: 409,
  blocked: 422,
  payload_too_large: 413,
  rate_limited: 429,
  not_configured: 503,
  internal_error: 500,
}

export const API_ERROR_MESSAGE: Record<ApiErrorCode, string> = {
  invalid_request: 'The request is not valid. See details for each field.',
  unauthorized: 'Send a valid API key as a bearer token in the Authorization header.',
  key_revoked: 'This API key was revoked. Ask an admin of the brokerage for a new one.',
  insufficient_scope: 'This API key does not have the scope this operation needs.',
  not_permitted: 'This API key may not do this.',
  not_found: 'Nothing was found at this address for this API key.',
  method_not_allowed: 'This address does not accept that method.',
  conflict: 'The request conflicts with the current state of the record.',
  idempotency_key_reused: 'This idempotency key was already used for a different request. Use a new key.',
  idempotency_in_progress: 'A request with this idempotency key is still running. Retry in a few seconds.',
  blocked: 'The request cannot go ahead yet. See details.',
  payload_too_large: 'The request body is too large.',
  rate_limited: 'Too many requests for this key. Wait and retry after the time in Retry-After.',
  not_configured: 'This part of the service is not configured yet.',
  internal_error: 'Something went wrong on our side. Retry with the same idempotency key.',
}

export interface ApiErrorBody {
  error: { code: ApiErrorCode; message: string; details: string[]; requestId: string }
}

/** Said in place of a detail that would carry a refused word: the field, if it is named, and nothing more. */
export const API_NEUTRAL_DETAIL = 'this value is not accepted'

/**
 * A detail as an API client may read it. An API client is the brokerage's
 * own system, read by its agents, so no answer may carry a word the
 * tipping-off check refuses (CLAUDE.md rule 3; tippingOffWords, the same
 * check every email passes). A detail that carries one is replaced by its
 * field and API_NEUTRAL_DETAIL (words pass, 10 December 2026). The use-cases
 * write their refusals without such words; this is the last line.
 */
export function apiSafeDetail(detail: string): string {
  if (tippingOffWords(detail).length === 0) return detail
  const colon = detail.indexOf(': ')
  const field = colon > 0 ? detail.slice(0, colon) : ''
  return field !== '' && tippingOffWords(field).length === 0 ? `${field}: ${API_NEUTRAL_DETAIL}` : API_NEUTRAL_DETAIL
}

/** Every API error answer. Its message and details pass the tipping-off word check (apiSafeDetail). */
export function apiErrorBody(code: ApiErrorCode, requestId: string, options: { message?: string; details?: readonly string[] } = {}): ApiErrorBody {
  const message = options.message !== undefined && tippingOffWords(options.message).length === 0 ? options.message : API_ERROR_MESSAGE[code]
  return { error: { code, message, details: (options.details ?? []).map(apiSafeDetail), requestId } }
}

/** The API code for a use-case error code (apps/compliance, UseCaseError). Unknown codes are an internal error. */
export function apiCodeForUseCase(code: string): ApiErrorCode {
  switch (code) {
    case 'invalid_input':
      return 'invalid_request'
    case 'not_permitted':
      return 'not_permitted'
    case 'not_found':
      return 'not_found'
    case 'conflict':
      return 'conflict'
    case 'blocked':
      return 'blocked'
    case 'not_configured':
      return 'not_configured'
    default:
      return 'internal_error'
  }
}
