import { readFileSync } from 'node:fs'
import path from 'node:path'
import { REAR_CASH_THRESHOLD_AED } from '@identlayer/core'
import { describe, expect, it } from 'vitest'
import marketing from '@/messages/en/marketing.json'
import { TRACE } from './cite'

const root = path.resolve(import.meta.dirname, '../../../../../..')
const rows = new Map((JSON.parse(readFileSync(path.join(root, 'docs/regulatory/requirements.json'), 'utf8')) as { id: string; requirement: string }[]).map((row) => [row.id, row]))

function message(key: string): unknown {
  return key.split('.').reduce<unknown>((node, part) => (node && typeof node === 'object' ? (node as Record<string, unknown>)[part] : undefined), marketing.home)
}

const BANNED = [
  'seamless', 'effortless', 'powerful', 'robust', 'streamline', 'empower', 'unlock', 'supercharge', 'peace of mind', 'one click', 'in minutes',
  'built for', 'designed for', 'all-in-one', 'modern', 'next-generation', 'simply', 'just', 'easily', 'solution', 'platform', 'journey',
  'world-class', 'cutting-edge', 'trusted by', 'ensure', 'guarantee',
]

describe('home page sources', () => {
  it('every traced statement exists and every row it cites exists', () => {
    for (const [key, ids] of Object.entries(TRACE)) {
      expect(typeof message(key), key).toBe('string')
      for (const id of ids) expect(rows.has(id), `${key} cites ${id}`).toBe(true)
    }
  })

  it('prints the same cash line the real estate pack applies', () => {
    expect(REAR_CASH_THRESHOLD_AED).toBe(55_000)
    expect(rows.get('CR-005')?.requirement).toContain('AED 55,000')
  })

  it('uses none of the banned words, and never lets the software approve, clear or file', () => {
    const text = JSON.stringify({ home: marketing.home, site: marketing.site, meta: marketing.meta }).toLowerCase()
    for (const word of BANNED) expect(text, word).not.toMatch(new RegExp(`\\b${word}\\b`))
    expect(text).not.toMatch(/identlayer (approves|clears|files|decides|guarantees)/)
    expect(text).not.toMatch(/\bapproved by (the )?ministry\b|\bcertified\b|\bcompliant\b/)
  })

  it('says "every" at most once per section', () => {
    for (const [section, words] of Object.entries(marketing.home)) {
      expect((JSON.stringify(words).match(/\bevery\b/gi) ?? []).length, section).toBeLessThanOrEqual(1)
    }
  })
})
