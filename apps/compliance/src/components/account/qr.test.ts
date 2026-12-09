import { describe, expect, it } from 'vitest'
import { qrImageSource } from './qr'

describe('the QR code of a new authenticator app', () => {
  it('shows the image supabase-js returns as it is: auth-js 2.120 already makes it a data address', () => {
    /* @supabase/auth-js mfa.enroll: data.totp.qr_code = `data:image/svg+xml;utf-8,${qr_code}` */
    const svg = '<svg xmlns="http://www.w3.org/2000/svg"><rect fill="#000"/></svg>'
    const source = qrImageSource(`data:image/svg+xml;utf-8,${svg}`)
    /* One data prefix, and the SVG encoded once, so its `#` does not cut the image short. */
    expect(source).toBe(`data:image/svg+xml;utf8,${encodeURIComponent(svg)}`)
    expect(source?.match(/data:image/g)).toHaveLength(1)
    expect(decodeURIComponent(source?.slice('data:image/svg+xml;utf8,'.length) ?? '')).toBe(svg)
    const base64 = `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`
    expect(qrImageSource(base64)).toBe(base64)
  })

  it('makes a bare SVG into a data address, once', () => {
    const source = qrImageSource('<svg xmlns="http://www.w3.org/2000/svg"><rect/></svg>')
    expect(source).toBe(`data:image/svg+xml;utf8,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg"><rect/></svg>')}`)
  })

  it('shows nothing for anything that is not an SVG image', () => {
    for (const value of ['', 'javascript:alert(1)', 'https://example.com/qr.png', 'data:text/html,<script></script>']) expect(qrImageSource(value)).toBeNull()
  })
})
