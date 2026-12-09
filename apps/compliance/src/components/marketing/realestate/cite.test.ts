import { readFileSync } from 'node:fs'
import path from 'node:path'
import { REAR_CASH_THRESHOLD_AED } from '@identlayer/core'
import { describe, expect, it } from 'vitest'
import marketing from '@/messages/en/marketing.json'
import { AVAILABILITY, COMING_NEXT } from '@/config/availability'
import { TRACE } from './cite'
import { ANOTHER_BUYER, OWNER_THRESHOLD } from './words'

const root = path.resolve(import.meta.dirname, '../../../../../..')
const rows = new Map((JSON.parse(readFileSync(path.join(root, 'docs/regulatory/requirements.json'), 'utf8')) as { id: string; requirement: string }[]).map((row) => [row.id, row]))

function message(key: string): unknown {
  return key.split('.').reduce<unknown>((node, part) => (node && typeof node === 'object' ? (node as Record<string, unknown>)[part] : undefined), marketing.realEstate)
}

const BANNED = [
  'seamless', 'effortless', 'powerful', 'robust', 'streamline', 'empower', 'unlock', 'supercharge', 'peace of mind', 'one click', 'in minutes',
  'built for', 'designed for', 'all-in-one', 'modern', 'next-generation', 'simply', 'just', 'easily', 'solution', 'platform', 'journey',
  'world-class', 'cutting-edge', 'trusted by', 'ensure', 'guarantee',
]

describe('real estate and coming next pages', () => {
  it('every traced statement exists and every row it cites exists', () => {
    for (const [key, ids] of Object.entries(TRACE)) {
      expect(typeof message(key), key).toBe('string')
      for (const id of ids) expect(rows.has(id), `${key} cites ${id}`).toBe(true)
    }
  })

  it('draws the ownership threshold and the cash line the sources state', () => {
    expect(rows.get('DG-177')?.requirement).toContain(`${OWNER_THRESHOLD}% or more`)
    expect(REAR_CASH_THRESHOLD_AED).toBe(55_000)
    expect(rows.get('RE-112')?.requirement).toContain('AED 55,000 or more')
  })

  it('gives the second buyer invented names and shares that add up', () => {
    const names = [ANOTHER_BUYER.buyer, ANOTHER_BUYER.capital, ANOTHER_BUYER.nominee, ...ANOTHER_BUYER.owners.map((owner) => owner.name)]
    for (const name of names) expect(name).toContain('Demo')
    expect(ANOTHER_BUYER.owners.reduce((sum, owner) => sum + owner.share, 0)).toBe(100)
  })

  it('uses none of the banned words, and never lets the software approve, clear or file', () => {
    const text = JSON.stringify({ realEstate: marketing.realEstate, comingNext: marketing.comingNext }).toLowerCase()
    for (const word of BANNED) expect(text, word).not.toMatch(new RegExp(`\\b${word}\\b`))
    expect(text).not.toMatch(/identlayer (approves|clears|files|decides|guarantees)/)
    expect(text).not.toMatch(/\bapproved by (the )?ministry\b|\bcertified\b|\bcompliant\b/)
  })

  it('says "every" at most once per section', () => {
    for (const [section, words] of Object.entries(marketing.realEstate)) {
      expect((JSON.stringify(words).match(/\bevery\b/gi) ?? []).length, section).toBeLessThanOrEqual(1)
    }
  })

  it('lists as coming next exactly the kinds of business that are not open', () => {
    const coming = Object.entries(AVAILABILITY).filter(([, state]) => state === 'coming_next').map(([id]) => id).sort()
    expect(COMING_NEXT.map((entry) => entry.id).sort()).toEqual(coming)
    for (const entry of COMING_NEXT) expect(marketing.comingNext.sectors[entry.key].name.length).toBeGreaterThan(0)
  })
})
