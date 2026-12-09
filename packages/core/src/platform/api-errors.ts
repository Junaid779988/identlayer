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

export function apiErrorBody(code: ApiErrorCode, requestId: string, options: { message?: string; details?: readonly string[] } = {}): ApiErrorBody {
  return { error: { code, message: options.message ?? API_ERROR_MESSAGE[code], details: [...(options.details ?? [])], requestId } }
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
