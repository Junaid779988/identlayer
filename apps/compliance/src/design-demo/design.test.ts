import { readFileSync, readdirSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { contrastRatio } from '@identlayer/ui'
import { describe, expect, it } from 'vitest'
import { ar } from './ar'
import { HASHES, QUEUE } from './data'
import { en } from './en'
import { dirOf, fill, flatten, parseLang } from './messages'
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
  const arFlat = flatten(ar)

  it('has the same keys in both languages', () => {
    expect(arFlat.map(([key]) => key)).toEqual(enFlat.map(([key]) => key))
  })

  it('has no empty strings and no em dashes', () => {
    for (const [key, value] of [...enFlat, ...arFlat]) {
      expect(value.trim(), key).not.toBe('')
      expect(value, key).not.toMatch(/[—–]/)
    }
  })

  it('keeps the same placeholders in both languages', () => {
    const marks = (value: string) => (value.match(/\{\w+\}/g) ?? []).sort()
    const arByKey = new Map(arFlat)
    for (const [key, value] of enFlat) expect(marks(arByKey.get(key) ?? ''), key).toEqual(marks(value))
  })

  it('writes Arabic in Arabic script, apart from names and identifiers', () => {
    const latinOnly = new Set(['meta.english', 'cards.buyer.name', 'type.role.card.sample', 'cards.seller.name', 'buyer.brokerage', 'shell.brand', 'shell.user'])
    for (const [key, value] of arFlat) {
      if (latinOnly.has(key) || /\.value$/.test(key) || key.startsWith('cards.client.') || key === 'record.actor.system' || key === 'record.actor.agent') continue
      expect(value, key).toMatch(/[؀-ۿ]/)
    }
  })

  it('marks demo people, companies and ids as demo data', () => {
    for (const item of QUEUE) {
      expect(item.party).toContain('Demo')
      expect(item.ref.startsWith('DEMO-')).toBe(true)
    }
    for (const tree of [en, ar]) {
      expect(tree.controls.idNumber.value.startsWith('DEMO-')).toBe(true)
      expect(tree.controls.passport.value.startsWith('DEMO')).toBe(true)
      for (const name of [tree.cards.buyer.name, tree.cards.seller.name, tree.buyer.brokerage, tree.shell.user, tree.controls.name.value, tree.controls.agent.value, ...Object.values(tree.cards.client)]) {
        expect(name).toContain('Demo')
      }
    }
  })

  it('lists every Arabic string in docs/COPY_REVIEW.md as needing native review', () => {
    const review = readFileSync(join(repo, 'docs/COPY_REVIEW.md'), 'utf8')
    for (const [key, value] of arFlat) {
      expect(review, key).toContain(`| \`design.${key}\` |`)
      expect(review, key).toContain(value.replaceAll('|', '\\|'))
    }
    expect(review).toContain('needs native review')
  })
})

describe('helpers', () => {
  it('reads the language from the query', () => {
    expect(parseLang('ar')).toBe('ar')
    expect(parseLang(['ar', 'en'])).toBe('ar')
    expect(parseLang('fr')).toBe('en')
    expect(parseLang(undefined)).toBe('en')
    expect(dirOf('ar')).toBe('rtl')
    expect(dirOf('en')).toBe('ltr')
  })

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
