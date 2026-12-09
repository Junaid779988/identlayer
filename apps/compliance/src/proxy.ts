import { apiErrorBody, API_ERROR_STATUS } from '@identlayer/core/platform/api-errors'
import { NextResponse, type NextRequest } from 'next/server'

/** The page a broken address is shown, with status 400 (src/app/address-not-readable). */
export const BAD_ADDRESS_PATH = '/address-not-readable'

/** True when the path holds a percent escape that does not decode, such as "%E0%A4%A" or a lone "%". */
export function isUnreadablePath(pathname: string): boolean {
  try {
    decodeURIComponent(pathname)
    return false
  } catch {
    return true
  }
}

/**
 * Next decodes the path before it finds a page, and a broken percent escape
 * makes that throw, so the visitor got Next's raw error page with status 500
 * on every address, before any of our code ran. The proxy runs before that
 * step and sees the path as it was sent, so it can answer such an address
 * with our own calm page and a 400 instead. Every other request passes
 * through untouched; the matcher keeps the proxy off any path with no "%".
 */
export function proxy(request: NextRequest): NextResponse {
  if (!isUnreadablePath(request.nextUrl.pathname)) return NextResponse.next()
  /* The public API answers in its own JSON error shape (docs/API.md), never with a page. */
  if (request.nextUrl.pathname.startsWith('/api/v1/')) {
    const requestId = `req_${crypto.randomUUID()}`
    return NextResponse.json(apiErrorBody('invalid_request', requestId), {
      status: API_ERROR_STATUS.invalid_request,
      headers: { 'cache-control': 'no-store', 'x-request-id': requestId },
    })
  }
  const url = request.nextUrl.clone()
  url.pathname = BAD_ADDRESS_PATH
  url.search = ''
  return NextResponse.rewrite(url, { status: 400 })
}

export const config = {
  /* Only paths with a "%" in them, and never Next's own files. */
  matcher: ['/((?!_next/).*%.*)'],
}
