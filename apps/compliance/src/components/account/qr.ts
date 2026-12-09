/**
 * The image source for the QR code of a new authenticator app
 * (SecondFactorEnrolment.tsx).
 *
 * supabase-js (@supabase/auth-js 2.120, mfa.enroll) already returns the QR
 * code as a data address, `data:image/svg+xml;utf-8,<svg ...>`, with the SVG
 * not encoded. Wrapping it again gave a broken image. The SVG is taken out
 * and encoded once, because a `#` left in a data address ends the image
 * there. A base64 data address is shown as it is. Anything that is not an
 * SVG image is not shown: the person can still type the key.
 */
const SVG_DATA = /^data:image\/svg\+xml(;[a-z0-9=-]+)*,/i

export function qrImageSource(qrCode: string): string | null {
  const value = qrCode.trim()
  const prefix = SVG_DATA.exec(value)
  if (prefix !== null) {
    if (/;base64,$/i.test(prefix[0])) return value
    const payload = value.slice(prefix[0].length)
    return payload.trimStart().startsWith('<') ? svgSource(payload) : value
  }
  if (value.startsWith('<svg') || value.startsWith('<?xml')) return svgSource(value)
  return null
}

function svgSource(svg: string): string {
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`
}
