import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import marketing from '@/messages/en/marketing.json'
import { TRACE } from './cite'

const root = path.resolve(import.meta.dirname, '../../../../../..')
const rows = new Set((JSON.parse(readFileSync(path.join(root, 'docs/regulatory/requirements.json'), 'utf8')) as { id: string }[]).map((row) => row.id))

function message(key: string): unknown {
  return key.split('.').reduce<unknown>((node, part) => (node && typeof node === 'object' ? (node as Record<string, unknown>)[part] : undefined), marketing)
}

const BANNED = [
  'seamless', 'effortless', 'powerful', 'robust', 'streamline', 'empower', 'unlock', 'supercharge', 'peace of mind', 'one click', 'in minutes',
  'built for', 'designed for', 'all-in-one', 'modern', 'next-generation', 'simply', 'just', 'easily', 'solution', 'platform', 'journey',
  'world-class', 'cutting-edge', 'trusted by', 'ensure', 'guarantee',
]

const PAGES = { pricing: marketing.pricing, about: marketing.about, contact: marketing.contact, legal: marketing.legal, notFound: marketing.notFound }

describe('pricing, about, contact, legal and 404 sources', () => {
  it('every traced statement exists and every row it cites exists', () => {
    for (const [key, ids] of Object.entries(TRACE)) {
      expect(typeof message(key), key).toBe('string')
      for (const id of ids) expect(rows.has(id), `${key} cites ${id}`).toBe(true)
    }
  })

  it('prints a footnote marker only where the statement is traced', () => {
    const walk = (node: unknown, key: string): void => {
      if (typeof node === 'string') {
        if (/<n>/.test(node)) expect(Object.keys(TRACE), key).toContain(key)
      } else if (node && typeof node === 'object') for (const [k, v] of Object.entries(node)) walk(v, `${key}.${k}`)
    }
    for (const [page, words] of Object.entries(PAGES)) walk(words, page)
  })

  it('uses none of the banned words, and never lets the software approve, clear, file or decide', () => {
    const text = JSON.stringify(PAGES).toLowerCase()
    for (const word of BANNED) expect(text, word).not.toMatch(new RegExp(`\\b${word}\\b`))
    expect(text).not.toMatch(/identlayer (approves|clears|files|decides|guarantees)/)
    expect(text).not.toMatch(/\bapproved by (the )?ministry\b|\bcertified\b|\bcompliant\b/)
  })

  it('names no price', () => {
    expect(JSON.stringify(marketing.pricing)).not.toMatch(/AED \d|\d+ a month|per month|\bfree\b/i)
  })

  it('says "every" at most once per page', () => {
    for (const [page, words] of Object.entries({ pricing: marketing.pricing, about: marketing.about, contact: marketing.contact, notFound: marketing.notFound })) {
      expect((JSON.stringify(words).match(/\bevery\b/gi) ?? []).length, page).toBeLessThanOrEqual(1)
    }
  })
})
