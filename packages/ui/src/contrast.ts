/**
 * Contrast helpers for brokerage accent colours (brief 6.3).
 * A brokerage accent carries white text on the buyer flow, so it must reach
 * WCAG AA for normal text: 4.5:1 against white.
 */

export const WHITE = '#ffffff'
export const AA_NORMAL_TEXT = 4.5

export type Rgb = { r: number; g: number; b: number }

/** Parses #rgb or #rrggbb (the leading # is optional). Returns null when the input is not a hex colour. */
export function parseHex(hex: string): Rgb | null {
  const raw = hex.trim().replace(/^#/, '')
  if (!/^(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(raw)) return null
  const full =
    raw.length === 3
      ? raw
          .split('')
          .map((c) => c + c)
          .join('')
      : raw
  return {
    r: parseInt(full.slice(0, 2), 16),
    g: parseInt(full.slice(2, 4), 16),
    b: parseInt(full.slice(4, 6), 16),
  }
}

function channel(value: number): number {
  const s = value / 255
  return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
}

/** WCAG relative luminance, 0 (black) to 1 (white). */
export function relativeLuminance(rgb: Rgb): number {
  return 0.2126 * channel(rgb.r) + 0.7152 * channel(rgb.g) + 0.0722 * channel(rgb.b)
}

/** WCAG contrast ratio between two hex colours, or null when either is invalid. */
export function contrastRatio(a: string, b: string): number | null {
  const ra = parseHex(a)
  const rb = parseHex(b)
  if (!ra || !rb) return null
  const la = relativeLuminance(ra)
  const lb = relativeLuminance(rb)
  const lighter = Math.max(la, lb)
  const darker = Math.min(la, lb)
  return (lighter + 0.05) / (darker + 0.05)
}

/** True when white text on this colour reaches 4.5:1. Invalid input is never ok. */
export function contrastOk(hex: string): boolean {
  const ratio = contrastRatio(hex, WHITE)
  return ratio !== null && ratio >= AA_NORMAL_TEXT
}

export type BrandAccentResult =
  | { status: 'applied'; accent: string; ratio: number }
  | { status: 'fallback'; reason: 'invalid' | 'low-contrast'; requested: string; ratio: number | null }
  | { status: 'default' }

/**
 * Decides which accent the buyer flow uses. The caller turns a fallback into
 * the message shown to the brokerage owner in settings.
 */
export function resolveBrandAccent(hex: string | null | undefined): BrandAccentResult {
  if (hex === null || hex === undefined || hex.trim() === '') return { status: 'default' }
  const rgb = parseHex(hex)
  if (!rgb) return { status: 'fallback', reason: 'invalid', requested: hex, ratio: null }
  const ratio = contrastRatio(hex, WHITE) ?? 0
  if (ratio < AA_NORMAL_TEXT) return { status: 'fallback', reason: 'low-contrast', requested: hex, ratio }
  const raw = hex.trim().replace(/^#/, '').toLowerCase()
  const full =
    raw.length === 3
      ? raw
          .split('')
          .map((c) => c + c)
          .join('')
      : raw
  return { status: 'applied', accent: `#${full}`, ratio }
}
