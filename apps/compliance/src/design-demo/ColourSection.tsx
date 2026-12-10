import { ICON_SIZE, contrastRatio, cx } from '@identlayer/ui'
import { Check, X } from 'lucide-react'
import type { Messages } from './messages'
import { Filled, Mono, Section } from './parts'
import { COLOUR_FAMILIES, MIN_RATIO, hexOf, type ColourToken, type ContrastCheck, type FamilyKey } from './tokens'

/* Written out in full so Tailwind can find them. */
const swatch: Record<string, string> = {
  canvas: 'bg-canvas',
  mist: 'bg-mist',
  line: 'bg-line',
  ink: 'bg-ink',
  'ink-2': 'bg-ink-2',
  'ink-3': 'bg-ink-3',
  'cobalt-50': 'bg-cobalt-50',
  'cobalt-100': 'bg-cobalt-100',
  'cobalt-500': 'bg-cobalt-500',
  'cobalt-600': 'bg-cobalt-600',
  'cobalt-700': 'bg-cobalt-700',
  'lagoon-50': 'bg-lagoon-50',
  'lagoon-100': 'bg-lagoon-100',
  'lagoon-500': 'bg-lagoon-500',
  'lagoon-700': 'bg-lagoon-700',
  'saffron-50': 'bg-saffron-50',
  'saffron-100': 'bg-saffron-100',
  'saffron-500': 'bg-saffron-500',
  'saffron-700': 'bg-saffron-700',
  'iris-50': 'bg-iris-50',
  'iris-100': 'bg-iris-100',
  'iris-500': 'bg-iris-500',
  'iris-700': 'bg-iris-700',
  'rose-50': 'bg-rose-50',
  'rose-100': 'bg-rose-100',
  'rose-500': 'bg-rose-500',
  'rose-700': 'bg-rose-700',
  'cleared-50': 'bg-cleared-50',
  'cleared-500': 'bg-cleared-500',
  'cleared-700': 'bg-cleared-700',
  'hold-50': 'bg-hold-50',
  'hold-500': 'bg-hold-500',
  'hold-700': 'bg-hold-700',
  'declined-50': 'bg-declined-50',
  'declined-500': 'bg-declined-500',
  'declined-700': 'bg-declined-700',
  'on-ink-body': 'bg-on-ink-body',
  'on-ink-2': 'bg-on-ink-2',
  'on-ink-3': 'bg-on-ink-3',
  'on-ink-link': 'bg-on-ink-link',
  'on-ink-ok': 'bg-on-ink-ok',
  'on-ink-changed': 'bg-on-ink-changed',
  'on-ink-rule': 'bg-on-ink-rule',
  'sheet-edge': 'bg-sheet-edge',
}

const PALE = new Set(['canvas', 'mist', 'line'])

function useOf(t: Messages, family: FamilyKey, token: ColourToken): string {
  const use = t.colour.use
  if (family === 'neutral' || family === 'cobalt' || family === 'onInk') return use[token.name as keyof typeof use] ?? ''
  if (token.name.endsWith('-50')) return use.shade50
  if (token.name.endsWith('-100')) return use.shade100
  if (token.name.endsWith('-500')) return use.shade500
  return use.shade700
}

function CheckLine({ t, token, check }: { t: Messages; token: ColourToken; check: ContrastCheck }) {
  const other = hexOf(check.other)
  const ratio = contrastRatio(token.hex, other) ?? 0
  const ok = ratio >= MIN_RATIO[check.kind]
  const Icon = ok ? Check : X
  const template = check.as === 'fg' ? t.colour.on : t.colour.under
  const [before, after] = template.split('{name}')
  return (
    <li className="flex items-start gap-1 text-caption font-normal text-ink-2">
      <Icon
        aria-hidden
        size={ICON_SIZE.inline}
        strokeWidth={1.75}
        className={cx('mt-px shrink-0', check.kind === 'hint' ? 'text-ink-3' : ok ? 'text-cleared-700' : 'text-declined-700')}
      />
      <span className="min-w-0">
        <span className="sr-only">{ok ? t.colour.passes : t.colour.fails}: </span>
        {before}
        <Mono>{check.other}</Mono>
        {after}{' '}
        {/* The ratio and what it is for stay on one line. */}
        <span className="whitespace-nowrap">
          <Mono className="font-medium text-ink">{ratio.toFixed(2)}:1</Mono> {t.colour.kind[check.kind]}
        </span>
      </span>
    </li>
  )
}

function Swatch({ t, family, token }: { t: Messages; family: FamilyKey; token: ColourToken }) {
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <div
        className={cx(
          'h-16 rounded-evidence',
          swatch[token.name],
          (PALE.has(token.name) || token.name.endsWith('-50')) && 'border border-line',
        )}
      />
      <div className="flex flex-col items-start">
        <Mono className="text-label text-ink">{token.name}</Mono>
        <Mono className="text-caption font-normal text-ink-2">{token.hex.toUpperCase()}</Mono>
        <span className="text-caption font-normal text-ink-2">{useOf(t, family, token)}</span>
      </div>
      {token.checks.length > 0 ? (
        <ul className="flex flex-col gap-1">
          {token.checks.map((check) => (
            <CheckLine key={`${check.as}-${check.other}`} t={t} token={token} check={check} />
          ))}
        </ul>
      ) : null}
      {token.briefHex ? (
        <p className="text-caption font-normal text-ink-2">
          <Filled template={t.colour.adjusted} values={{ hex: <Mono>{token.briefHex.toUpperCase()}</Mono> }} />
        </p>
      ) : null}
    </div>
  )
}

const columns: Record<number, string> = {
  3: 'grid-cols-1 sm:grid-cols-3',
  4: 'grid-cols-2 sm:grid-cols-4',
  5: 'grid-cols-2 sm:grid-cols-5',
  6: 'grid-cols-2 sm:grid-cols-3 xl:grid-cols-6',
  8: 'grid-cols-2 sm:grid-cols-4',
}

export function ColourSection({ t }: { t: Messages }) {
  return (
    <Section id="colour" title={t.colour.title} intro={t.colour.intro}>
      <p className="text-label font-normal text-ink-2">{t.colour.rule}</p>
      <div className="flex flex-col gap-12">
        {COLOUR_FAMILIES.map((family) => {
          const name = t.colour.family[family.key]
          return (
            <div key={family.key} className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              <div className="flex flex-col gap-1 lg:col-span-3">
                <h3 className="text-card text-ink">{name.name}</h3>
                <p className="text-label font-normal text-ink-2">{name.use}</p>
              </div>
              <div className={cx('grid gap-x-6 gap-y-8 lg:col-span-9', columns[family.tokens.length])}>
                {family.tokens.map((token) => (
                  <Swatch key={token.name} t={t} family={family.key} token={token} />
                ))}
              </div>
            </div>
          )
        })}
      </div>
    </Section>
  )
}
