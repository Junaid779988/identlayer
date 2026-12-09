/**
 * The colour tokens as /design shows them. tokens.css in packages/ui is the
 * source of truth; tokens.test.ts fails when this list drifts from it.
 */

export type CheckKind = 'text' | 'graphic' | 'hint'

export type ContrastCheck = {
  /** The other colour in the pair. */
  other: string
  /** Whether this token is the foreground or the background of the pair. */
  as: 'fg' | 'bg'
  kind: CheckKind
}

export type ColourToken = {
  name: string
  hex: string
  checks: readonly ContrastCheck[]
  /** Set when the shipped value differs from the brief so a contrast check passes. */
  briefHex?: string
}

export type FamilyKey =
  | 'neutral'
  | 'cobalt'
  | 'lagoon'
  | 'saffron'
  | 'iris'
  | 'rose'
  | 'cleared'
  | 'hold'
  | 'declined'
  | 'onInk'

export type ColourFamily = { key: FamilyKey; tokens: readonly ColourToken[] }

export const WHITE = '#ffffff'
export const MIN_RATIO: Record<CheckKind, number> = { text: 4.5, graphic: 3, hint: 0 }

const fg = (other: string, kind: CheckKind = 'text'): ContrastCheck => ({ other, as: 'fg', kind })

function tintFamily(
  key: Exclude<FamilyKey, 'neutral' | 'cobalt'>,
  shades: { 50: string; 100?: string; 500: string; 700: string },
  briefHex?: string,
): ColourFamily {
  const tokens: ColourToken[] = [{ name: `${key}-50`, hex: shades[50], checks: [] }]
  if (shades[100]) tokens.push({ name: `${key}-100`, hex: shades[100], checks: [] })
  tokens.push({
    name: `${key}-500`,
    hex: shades[500],
    checks: [fg('canvas', 'graphic'), fg(`${key}-50`, 'graphic')],
    ...(briefHex ? { briefHex } : {}),
  })
  tokens.push({
    name: `${key}-700`,
    hex: shades[700],
    checks: [fg(`${key}-50`), ...(shades[100] ? [fg(`${key}-100`)] : []), fg('canvas')],
  })
  return { key, tokens }
}

export const COLOUR_FAMILIES: readonly ColourFamily[] = [
  {
    key: 'neutral',
    tokens: [
      { name: 'canvas', hex: '#ffffff', checks: [] },
      { name: 'mist', hex: '#f5f7fa', checks: [] },
      { name: 'line', hex: '#e6e9ef', checks: [] },
      { name: 'ink', hex: '#15203a', checks: [fg('canvas'), fg('mist'), fg('cobalt-50')] },
      { name: 'ink-2', hex: '#56607a', checks: [fg('canvas'), fg('mist'), fg('cobalt-50')] },
      { name: 'ink-3', hex: '#8a93a8', checks: [fg('canvas', 'hint')] },
    ],
  },
  {
    key: 'cobalt',
    tokens: [
      { name: 'cobalt-50', hex: '#eef2ff', checks: [] },
      { name: 'cobalt-100', hex: '#dde5ff', checks: [] },
      { name: 'cobalt-500', hex: '#3b5bfd', checks: [fg('canvas', 'graphic'), fg('mist', 'graphic'), fg('cobalt-50', 'graphic')] },
      { name: 'cobalt-600', hex: '#2e48d6', checks: [{ other: 'white', as: 'bg', kind: 'text' }] },
      {
        name: 'cobalt-700',
        hex: '#2238b8',
        checks: [fg('canvas'), fg('mist'), fg('cobalt-50'), fg('cobalt-100'), { other: 'white', as: 'bg', kind: 'text' }],
      },
    ],
  },
  tintFamily('lagoon', { 50: '#e7f8f5', 100: '#c8eee7', 500: '#0e9d8a', 700: '#0a6b5e' }, '#0fa38f'),
  tintFamily('saffron', { 50: '#fff8df', 100: '#ffebb3', 500: '#b48800', 700: '#7a5c00' }, '#d9a400'),
  tintFamily('iris', { 50: '#f3f0ff', 100: '#e4dbff', 500: '#7b5cf5', 700: '#4b32b3' }),
  tintFamily('rose', { 50: '#ffeef4', 100: '#ffd6e2', 500: '#e64980', 700: '#a3264f' }),
  tintFamily('cleared', { 50: '#eaf8ef', 500: '#1f9d55', 700: '#13693a' }),
  tintFamily('hold', { 50: '#fff1e6', 500: '#e96107', 700: '#a8460a' }, '#f76707'),
  tintFamily('declined', { 50: '#ffeded', 500: '#e03131', 700: '#a51d1d' }),
  {
    key: 'onInk',
    tokens: [
      { name: 'on-ink-body', hex: '#d6dbe6', checks: [{ other: 'ink', as: 'fg', kind: 'text' }] },
      { name: 'on-ink-2', hex: '#b4bccd', checks: [{ other: 'ink', as: 'fg', kind: 'text' }] },
      { name: 'on-ink-3', hex: '#8f99b0', checks: [{ other: 'ink', as: 'fg', kind: 'text' }] },
      { name: 'on-ink-link', hex: '#b9c6ff', checks: [{ other: 'ink', as: 'fg', kind: 'text' }] },
      { name: 'on-ink-ok', hex: '#8fd6a8', checks: [{ other: 'ink', as: 'fg', kind: 'text' }] },
      { name: 'on-ink-changed', hex: '#ff9c9c', checks: [{ other: 'ink', as: 'fg', kind: 'text' }] },
      { name: 'on-ink-rule', hex: '#2c3858', checks: [] },
      { name: 'sheet-edge', hex: '#d5d9e2', checks: [] },
    ],
  },
]

const byName = new Map<string, string>(
  COLOUR_FAMILIES.flatMap((family) => family.tokens.map((token) => [token.name, token.hex] as const)),
)

export function hexOf(name: string): string {
  if (name === 'white') return WHITE
  const hex = byName.get(name)
  if (!hex) throw new Error(`Unknown colour token: ${name}`)
  return hex
}

/** Spacing scale in px (brief 6.5). */
export const SPACE_STEPS = [4, 8, 12, 16, 24, 32, 48, 64, 96, 128] as const

export const RADII = [
  { token: 'evidence', px: 12 },
  { token: 'row', px: 14 },
  { token: 'floating', px: 16 },
  { token: 'index', px: 20 },
  { token: 'summary', px: 24 },
  { token: 'tab', px: 10 },
  { token: 'control', px: 10 },
] as const

export const TYPE_STYLES = [
  { key: 'display', className: 'text-display', size: 61, weight: 600, leading: '1.05' },
  { key: 'page', className: 'text-page', size: 39, weight: 600, leading: '1.15' },
  { key: 'section', className: 'text-section', size: 25, weight: 600, leading: '1.25' },
  { key: 'card', className: 'text-card', size: 20, weight: 600, leading: '1.3' },
  { key: 'body', className: 'text-body', size: 16, weight: 400, leading: '1.6' },
  { key: 'label', className: 'text-label', size: 14, weight: 500, leading: '1.4' },
  { key: 'caption', className: 'text-caption', size: 12, weight: 500, leading: '1.4' },
] as const
