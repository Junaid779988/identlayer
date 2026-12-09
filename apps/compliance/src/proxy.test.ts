import { NextRequest } from 'next/server'
import { describe, expect, it } from 'vitest'
import { BAD_ADDRESS_PATH, config, isUnreadablePath, proxy } from './proxy'

describe('the proxy for addresses Next cannot decode', () => {
  it('knows a broken percent escape from a good one', () => {
    for (const path of ['/%E0%A4%A', '/app/deals/%E0%A4%A', '/%', '/a%zz', '/console/parties/%E0%A4']) expect(isUnreadablePath(path), path).toBe(true)
    for (const path of ['/', '/no%20such%20page', '/app/deals/DEMO-1', '/console/parties/%25', '/%E0%A4%A4']) expect(isUnreadablePath(path), path).toBe(false)
  })

  it('answers a broken address with our own page and status 400, and lets every other request through', () => {
    const bad = proxy(new NextRequest('http://localhost/app/deals/%E0%A4%A?x=1'))
    expect(bad.status).toBe(400)
    const rewrite = new URL(bad.headers.get('x-middleware-rewrite') ?? '')
    expect(rewrite.pathname).toBe(BAD_ADDRESS_PATH)
    /* Nothing from the address travels on. */
    expect(rewrite.search).toBe('')
    const good = proxy(new NextRequest('http://localhost/app/deals/DEMO-1'))
    expect(good.headers.get('x-middleware-rewrite')).toBeNull()
    expect(good.headers.get('x-middleware-next')).toBe('1')
  })

  it('runs only on paths with a percent sign, and never on Next\'s own files', () => {
    const [matcher] = config.matcher
    const pattern = new RegExp(`^${(matcher ?? '').replace('/(', '/(?:')}$`)
    expect(pattern.test('/%E0%A4%A')).toBe(true)
    expect(pattern.test('/app/deals/%25')).toBe(true)
    expect(pattern.test('/app/deals/DEMO-1')).toBe(false)
    expect(pattern.test('/_next/static/chunks/a%20b.js')).toBe(false)
  })

  it('answers a broken address under the public API with the API\'s own JSON error, never an HTML page', async () => {
    const response = proxy(new NextRequest('http://localhost/api/v1/deals/%E0%A4%A?limit=5'))
    expect(response.status).toBe(400)
    expect(response.headers.get('content-type')).toMatch(/^application\/json/)
    expect(response.headers.get('cache-control')).toBe('no-store')
    expect(response.headers.get('x-middleware-rewrite')).toBeNull()
    const body = (await response.json()) as { error: { code: string; requestId: string; details: string[] } }
    expect(body.error.code).toBe('invalid_request')
    expect(body.error.requestId).toBe(response.headers.get('x-request-id'))
    /* Nothing from the address is echoed back. */
    expect(JSON.stringify(body)).not.toMatch(/E0|A4|deals|limit/)
    /* Only the public API: a page under /app is still our calm page. */
    expect(proxy(new NextRequest('http://localhost/apiary/%E0')).headers.get('content-type') ?? '').not.toMatch(/json/)
  })
})
