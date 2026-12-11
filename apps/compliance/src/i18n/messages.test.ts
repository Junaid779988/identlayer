import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { NAV, navItemFor, SURFACE_BASE, type ShellSurface } from '../config/nav'
import { PLANS } from '../config/plans'
import { SURFACES } from '../server/access'
import { formatAmount, formatDate, formatDateTime, formatNumber, plural } from './format'
import { clientMessages, linkClientMessages, MESSAGE_SURFACES, messages } from './messages'

const dir = path.resolve(import.meta.dirname, '../messages/en')

function leaves(value: unknown, prefix = ''): [string, unknown][] {
  if (typeof value !== 'object' || value === null) return [[prefix, value]]
  return Object.entries(value).flatMap(([key, child]) => leaves(child, prefix === '' ? key : `${prefix}.${key}`))
}
const all = MESSAGE_SURFACES.flatMap((surface) => leaves(messages[surface], surface)) as [string, string][]

/** The names inside `{...}` at the top level of an ICU message. */
function placeholders(message: string): string[] {
  const names: string[] = []
  let depth = 0
  for (let index = 0; index < message.length; index += 1) {
    const char = message[index]
    if (char === '{') {
      if (depth === 0) names.push(/^\s*([A-Za-z0-9_]+)/.exec(message.slice(index + 1))?.[1] ?? '')
      depth += 1
    } else if (char === '}') depth -= 1
  }
  return names
}

describe('message files', () => {
  it('has one file per surface, and nothing else, in src/messages/en', () => {
    expect(fs.readdirSync(dir).sort()).toEqual(MESSAGE_SURFACES.map((surface) => `${surface}.json`).sort())
    /* English only: no other language directory exists. */
    expect(fs.readdirSync(path.dirname(dir))).toEqual(['en'])
  })

  it('writes no key twice in one object, which JSON.parse would hide by keeping the last', () => {
    /* A small scanner over the raw text: JSON.parse keeps the last of two equal keys without a word. */
    function duplicates(text: string, file: string): string[] {
      const found: string[] = []
      const stack: { keys: Set<string>; path: string; expectKey: boolean; lastKey: string; array: boolean }[] = []
      let index = 0
      const readString = (): string => {
        let out = ''
        index += 1
        while (text[index] !== '"') {
          if (text[index] === '\\') {
            out += text.slice(index, index + 2)
            index += 2
          } else {
            out += text[index]
            index += 1
          }
        }
        index += 1
        return out
      }
      while (index < text.length) {
        const char = text[index]
        const top = stack[stack.length - 1]
        if (char === '{') {
          stack.push({ keys: new Set(), path: top === undefined ? file : `${top.path}.${top.lastKey}`, expectKey: true, lastKey: '', array: false })
          index += 1
        } else if (char === '[') {
          stack.push({ keys: new Set(), path: top === undefined ? file : `${top.path}.${top.lastKey}`, expectKey: false, lastKey: '', array: true })
          index += 1
        } else if (char === '}' || char === ']') {
          stack.pop()
          index += 1
        } else if (char === ',') {
          if (top !== undefined && !top.array) top.expectKey = true
          index += 1
        } else if (char === '"') {
          const value = readString()
          if (top !== undefined && top.expectKey) {
            if (top.keys.has(value)) found.push(`${top.path}.${value}`)
            top.keys.add(value)
            top.lastKey = value
            top.expectKey = false
          }
        } else index += 1
      }
      return found
    }
    expect(duplicates('{"a":{"b":"x","b":"y"},"c":"{\\"d\\":1}","e":["c","c"]}', 't')).toEqual(['t.a.b'])
    const problems = MESSAGE_SURFACES.flatMap((surface) => duplicates(fs.readFileSync(path.join(dir, `${surface}.json`), 'utf8'), surface))
    expect(problems).toEqual([])
  })

  it('has no dot inside a key, because a dot is the path separator', () => {
    const keys = (value: unknown): string[] =>
      typeof value !== 'object' || value === null ? [] : Object.entries(value).flatMap(([key, child]) => [key, ...keys(child)])
    expect(keys(messages).filter((key) => key.includes('.'))).toEqual([])
  })

  it('has only non-empty strings', () => {
    expect(all.length).toBeGreaterThan(150)
    for (const [key, value] of all) {
      expect(typeof value, key).toBe('string')
      expect(value.trim().length, key).toBeGreaterThan(0)
    }
  })

  it('follows the copy rules: no em or en dashes, no Arabic, no exclamation marks, sentence case', () => {
    for (const [key, value] of all) {
      expect(value, key).not.toMatch(/[\u2013\u2014]/)
      expect(value, key).not.toMatch(/[\u0600-\u06FF]/)
      expect(value, key).not.toContain('!')
      /* Sentence case: no Title Case Run Of Three Words. Product and place names are short enough to pass. */
      expect(value, key).not.toMatch(/\b[A-Z][a-z]+ [A-Z][a-z]+ [A-Z][a-z]+\b/)
    }
  })

  it('formats no number inside a message: digits come from format.ts', () => {
    for (const [key, value] of all) {
      expect(value, key).not.toMatch(/, ?number|, ?date|, ?time|#/)
      const balance = [...value].reduce((depth, char) => depth + (char === '{' ? 1 : char === '}' ? -1 : 0), 0)
      expect(balance, `${key} has unbalanced braces`).toBe(0)
    }
  })

  it('gives every plural message the {count} it switches on and the {n} it prints', () => {
    const plurals = all.filter(([, value]) => value.includes(', plural,'))
    expect(plurals.length).toBeGreaterThan(10)
    for (const [key, value] of plurals) {
      expect(placeholders(value), key).toEqual(['count'])
      expect(value, key).toMatch(/other \{[^}]*\{n\}/)
    }
  })

  it('never tells a buyer, an agent or a developer about reports', () => {
    for (const [key, value] of all.filter(([name]) => /^(buyer|link|workspace|developer|marketing\.hero)\./.test(name))) {
      expect(value, key).not.toMatch(/\b(REAR|STR|SAR|PNMR|CNMR|goAML)\b|suspici|sanction/i)
    }
  })
})

describe('messages sent to the browser', () => {
  /* Every client component that reads words, with the keys it reads (payloads pass). */
  const src = path.resolve(import.meta.dirname, '..')
  function clientFiles(at: string, found: string[] = []): string[] {
    for (const entry of fs.readdirSync(at, { withFileTypes: true })) {
      const full = path.join(at, entry.name)
      if (entry.isDirectory()) clientFiles(full, found)
      else if (/\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name)) {
        const text = fs.readFileSync(full, 'utf8')
        if (/^['"]use client['"]/m.test(text) && /from 'next-intl'/.test(text)) found.push(full)
      }
    }
    return found
  }
  const used = clientFiles(src).map((file) => {
    const text = fs.readFileSync(file, 'utf8')
    const namespace = /useTranslations\('([^']+)'\)/.exec(text)?.[1]
    const keys = [...text.matchAll(/\bt\('([^']+)'/g)].map((match) => `${namespace}.${match[1]}`)
    return { file: path.relative(src, file), link: file.includes(`${path.sep}app${path.sep}l${path.sep}`), keys }
  })
  const keysOf = (tree: unknown) => leaves(tree).map(([key]) => key)

  it('finds the client components that read words', () => {
    expect(used.length).toBeGreaterThan(10)
    for (const item of used) expect(item.keys.length, item.file).toBeGreaterThan(0)
  })

  it("are exactly the keys the client components read: the root's for every page, the link's own for the party link", () => {
    const root = new Set(used.filter((item) => !item.link).flatMap((item) => item.keys))
    const link = new Set(used.filter((item) => item.link).flatMap((item) => item.keys))
    expect(keysOf(clientMessages).sort()).toEqual([...root].sort())
    expect(keysOf(linkClientMessages).sort()).toEqual([...link].sort())
    /* Each is the message file's own text. */
    for (const [key, value] of leaves({ ...clientMessages, ...linkClientMessages })) {
      expect(value, key).toBe(key.split('.').reduce<unknown>((at, part) => (at as Record<string, unknown>)[part], messages))
    }
  })

  it('carry no report wording, no staff shell word and no real estate word', () => {
    const text = JSON.stringify([clientMessages, linkClientMessages])
    expect(text).not.toMatch(/\b(REAR|STR|SAR|PNMR|CNMR|goAML)\b|suspici|sanction|report/i)
    expect(text).not.toMatch(/\b(brokers?|brokerages?|propert(y|ies)|real estate|developers?|buyers?|sellers?)\b/i)
    expect(text).not.toMatch(/sign(ed)? (in|out)|officer|platform team/i)
  })

  it('reach the browser through the root layout and the link layout only', () => {
    const layout = fs.readFileSync(path.resolve(import.meta.dirname, '../app/layout.tsx'), 'utf8')
    expect(layout).toContain('<NextIntlClientProvider messages={clientMessages}>')
    const linkLayout = fs.readFileSync(path.resolve(import.meta.dirname, '../app/l/[token]/layout.tsx'), 'utf8')
    expect(linkLayout).toContain('<NextIntlClientProvider messages={linkClientMessages}>')
  })
})

describe('navigation', () => {
  const surfaces = Object.keys(NAV) as ShellSurface[]

  it('has a label for every rail item and every named section', () => {
    for (const surface of surfaces) {
      const nav = messages[surface].nav as Record<string, string>
      for (const group of NAV[surface]) {
        if (group.labelled) expect(nav[group.id], `${surface}.nav.${group.id}`).toBeTruthy()
        for (const item of group.items) expect(nav[item.id], `${surface}.nav.${item.id}`).toBeTruthy()
      }
    }
  })

  it('keeps every rail link inside its surface, apart from links marked for another surface', () => {
    for (const surface of surfaces) {
      const hrefs = NAV[surface].flatMap((group) => group.items.map((item) => item.href))
      expect(new Set(hrefs).size, surface).toBe(hrefs.length)
      for (const group of NAV[surface]) {
        for (const item of group.items) {
          const inside = item.href === SURFACE_BASE[surface] || item.href.startsWith(`${SURFACE_BASE[surface]}/`)
          expect(inside || ('requires' in item && item.requires !== undefined), item.href).toBe(true)
        }
      }
      expect(navItemFor(surface, SURFACE_BASE[surface])?.built, surface).toBe(true)
      expect(navItemFor(surface, `${SURFACE_BASE[surface]}/no-such-page`)).toBeNull()
    }
  })

  it('shows a sector dot on the real estate sections', () => {
    expect(NAV.workspace.find((group) => group.id === 'sectionRealEstate')).toMatchObject({ sector: 'lagoon' })
    expect(NAV.console.find((group) => group.id === 'sectionReview')).toMatchObject({ sector: 'lagoon' })
    expect(NAV.developer.find((group) => group.id === 'sectionRealEstate')).toMatchObject({ sector: 'lagoon' })
  })

  it('has a "This area is for ..." line for every surface, and a name for every plan', () => {
    for (const surface of SURFACES) expect(messages.common.notForYou[surface]).toMatch(/^This area is for /)
    for (const plan of PLANS) expect(messages.billing.plans[plan.nameKey]).toBeTruthy()
  })
})

describe('format', () => {
  it('writes numbers with Western digits and grouping', () => {
    expect(formatNumber(1790000)).toBe('1,790,000')
    expect(formatNumber(0)).toBe('0')
    expect(formatAmount(60000)).toBe('60,000')
    expect(formatAmount(null)).toBeNull()
    expect(plural(1234)).toEqual({ count: 1234, n: '1,234' })
  })

  it('writes a calendar day without shifting it, and a time in Dubai', () => {
    expect(formatDate('2026-12-16')).toBe('16 December 2026')
    expect(formatDate('2026-12-09T22:30:00.000Z')).toBe('10 December 2026')
    expect(formatDateTime('2026-12-09T06:00:00.000Z')).toMatch(/^9 December 2026.*10:00$/)
  })
})
