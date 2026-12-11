import { readFileSync, readdirSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { contrastRatio } from '@identlayer/ui'
import { describe, expect, it } from 'vitest'
import { HASHES, QUEUE } from './data'
import { en } from './en'
import { fill, flatten, messages } from './messages'
import { COLOUR_FAMILIES, MIN_RATIO, SPACE_STEPS, hexOf } from './tokens'

const here = dirname(fileURLToPath(import.meta.url))
const repo = resolve(here, '../../../..')

describe('colour tokens on /design', () => {
  const css = readFileSync(join(repo, 'packages/ui/tokens.css'), 'utf8')
  const inCss = new Map(
    [...css.matchAll(/--([a-z0-9-]+):\s*(#[0-9a-fA-F]{6})\b/g)]
      .map((m) => [m[1] ?? '', (m[2] ?? '').toLowerCase()] as const)
      .filter(([name]) => name !== 'action-text'),
  )
  const shown = new Map(COLOUR_FAMILIES.flatMap((family) => family.tokens.map((token) => [token.name, token.hex] as const)))

  it('shows every colour in tokens.css with the same hex', () => {
    expect([...shown.keys()].sort()).toEqual([...inCss.keys()].sort())
    for (const [name, hex] of shown) expect(hex, name).toBe(inCss.get(name))
  })

  it('lists only pairs that meet their minimum ratio', () => {
    for (const family of COLOUR_FAMILIES) {
      for (const token of family.tokens) {
        for (const check of token.checks) {
          const ratio = contrastRatio(token.hex, hexOf(check.other)) ?? 0
          expect(ratio, `${token.name} with ${check.other}`).toBeGreaterThanOrEqual(MIN_RATIO[check.kind])
        }
      }
    }
  })

  it('shows the spacing scale from tokens.css', () => {
    const steps = [...css.matchAll(/--space-\d+:\s*(\d+)px/g)].map((m) => Number(m[1]))
    expect([...SPACE_STEPS]).toEqual(steps)
  })
})

describe('copy on /design', () => {
  const enFlat = flatten(en)

  it('has no empty strings and no em dashes', () => {
    for (const [key, value] of enFlat) {
      expect(value.trim(), key).not.toBe('')
      expect(value, key).not.toMatch(/[—–]/)
    }
  })

  it('is written in English only', () => {
    expect(messages).toBe(en)
    for (const [key, value] of enFlat) expect(value, key).not.toMatch(/[\u0590-\u08ff]/)
  })

  it('marks demo people, companies and ids as demo data', () => {
    for (const item of QUEUE) {
      expect(item.party).toContain('Demo')
      expect(item.ref.startsWith('DEMO-')).toBe(true)
    }
    expect(en.controls.idNumber.value.startsWith('DEMO-')).toBe(true)
    expect(en.controls.passport.value.startsWith('DEMO')).toBe(true)
    for (const name of [en.cards.buyer.name, en.cards.seller.name, en.buyer.brokerage, en.shell.user, en.controls.name.value, en.controls.agent.value, ...Object.values(en.cards.client)]) {
      expect(name).toContain('Demo')
    }
  })
})

describe('helpers', () => {
  it('fills placeholders and leaves unknown ones', () => {
    expect(fill('Step {n} of 4', { n: 2 })).toBe('Step 2 of 4')
    expect(fill('{a} {b}', { a: 'x' })).toBe('x {b}')
  })

  it('uses full length hashes that start differently', () => {
    const values = Object.values(HASHES)
    for (const hash of values) expect(hash).toMatch(/^[0-9a-f]{64}$/)
    expect(new Set(values.map((hash) => hash.slice(0, 8))).size).toBe(values.length)
  })
})

describe('source rules for the style guide', () => {
  const files = [...readdirSync(here).map((name) => join(here, name)), join(here, '../app/design/page.tsx')].filter((file) => /\.tsx?$/.test(file) && !file.endsWith('.test.ts'))

  it('uses logical properties only and no em dashes', () => {
    const physical = /(?<![\w-])(?:ml|mr|pl|pr|left|right|border-l|border-r|rounded-l|rounded-r|text-left|text-right)-(?:\[|\d|px|auto|full)|\btext-(?:left|right)\b/
    for (const file of files) {
      const source = readFileSync(file, 'utf8')
      expect(source, file).not.toMatch(physical)
      expect(source, file).not.toMatch(/—/)
    }
  })
})

/*
 * Copy pass (11 December 2026): /design drew the buyer flow with "Verified with identlayer" under the button
 * (brief 7.3) while no identity check runs (Sumsub is not connected, 132; local mode runs a simulator), after the
 * link itself had been made true ("Runs on identlayer", 366). The sample now draws the link's own footer from
 * link.json, so the two cannot drift; whether the brief's words come back once checks run is 366.
 */
describe('the buyer flow sample on /design', () => {
  it('draws the link footer in link.json\'s words, not words of its own', async () => {
    const { claimsToday } = await import('@/test/claims-gate')
    const link = (await import('@/messages/en/link.json')).default
    const demo = readFileSync(join(here, 'BuyerFlowDemo.tsx'), 'utf8')
    expect(demo).toContain('{b.footer}')
    expect(en.buyer.footer).toBe(link.shell.footer)
    expect(demo).toContain('<BrandMark size={16} tone="ink" />')
    expect(en.buyer).not.toHaveProperty('verified')
    expect(claimsToday(link.shell.footer)).toBe(false)
    for (const [key, value] of Object.entries(en.buyer)) if (typeof value === 'string') expect(claimsToday(value), `buyer.${key}: ${value}`).toBe(false)
    expect(readFileSync(join(here, 'en.ts'), 'utf8')).not.toContain('Verified with identlayer')
  })
})
