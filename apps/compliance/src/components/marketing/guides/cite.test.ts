import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import marketing from '@/messages/en/marketing.json'
import { cited } from './Article'
import { TRACE } from './cite'
import { GUIDES, holding, OWNER_LINE, OWNERS_BUYER, SALES } from './guides'
import { SOURCES } from './sources'

type Row = { id: string; source: string; section: string; page?: number; requirement: string }
type Item = { answer: string; rule: string; handles: string; notes: Record<string, string>; sections: Record<string, Record<string, string>> }

const root = path.resolve(import.meta.dirname, '../../../../../..')
const rows = new Map((JSON.parse(readFileSync(path.join(root, 'docs/regulatory/requirements.json'), 'utf8')) as Row[]).map((row) => [row.id, row]))
const sources = (JSON.parse(readFileSync(path.join(root, 'docs/regulatory/sources.json'), 'utf8')) as { documents: { id: string; url: string }[] }).documents
const items = marketing.guides.items as unknown as Record<string, Item>

const paragraphs = (item: Item) => Object.values(item.sections).flatMap((block) => Object.entries(block).filter(([key]) => key !== 'title').map(([, text]) => text))
const reading = (item: Item) => [item.answer, item.rule, ...paragraphs(item)]
const words = (item: Item) => [item.answer, item.rule, item.handles, ...Object.values(item.sections).flatMap((b) => Object.values(b))].join(' ').replace(/<n>\d+<\/n>/g, '').split(/\s+/).filter(Boolean).length

const BANNED = [
  'seamless', 'effortless', 'powerful', 'robust', 'streamline', 'empower', 'unlock', 'supercharge', 'peace of mind', 'one click', 'in minutes',
  'built for', 'designed for', 'all-in-one', 'modern', 'next-generation', 'simply', 'just', 'easily', 'solution', 'platform', 'journey',
  'world-class', 'cutting-edge', 'trusted by', 'ensure', 'guarantee', 'compliant', 'certified',
]

/** The document a row comes from, as a key of SOURCES. */
const DOC_OF_SOURCE: Record<string, string> = Object.fromEntries(Object.entries(SOURCES).map(([key, doc]) => [doc.id, key]))

describe('guides', () => {
  it('has one copy block, one trace and a reading length of 700 to 1,200 words for each guide', () => {
    expect(Object.keys(items).sort()).toEqual(GUIDES.map((g) => g.key).sort())
    for (const guide of GUIDES) {
      expect(TRACE[guide.key], guide.key).toBeDefined()
      const n = words(items[guide.key]!)
      expect(n, `${guide.key} has ${n} words`).toBeGreaterThanOrEqual(700)
      expect(n, `${guide.key} has ${n} words`).toBeLessThanOrEqual(1200)
    }
  })

  it('numbers notes in the order they are first cited, prints each one, and traces each to rows that exist', () => {
    for (const guide of GUIDES) {
      const item = items[guide.key]!
      const order = cited(reading(item))
      expect(order, guide.key).toEqual(order.map((_, i) => String(i + 1)))
      expect(Object.keys(item.notes).sort(), guide.key).toEqual(order.map((n) => `n${n}`).sort())
      expect(Object.keys(TRACE[guide.key]).sort(), guide.key).toEqual(Object.keys(item.notes).sort())
      for (const [note, ids] of Object.entries(TRACE[guide.key])) for (const id of ids) expect(rows.has(id), `${guide.key}.${note} cites ${id}`).toBe(true)
    }
  })

  it('prints the section, page or article of each row a note rests on', () => {
    for (const guide of GUIDES) {
      for (const [note, ids] of Object.entries(TRACE[guide.key])) {
        const text = items[guide.key]!.notes[note]!
        for (const id of ids) {
          const row = rows.get(id)!
          const article = /^Article \((\d+)\)/.exec(row.section)
          const section = /^([\d.]*\d)/.exec(row.section)
          if (article) expect(text, `${guide.key}.${note} for ${id}`).toMatch(new RegExp(`Articles? ([\\d(), a-z]+ and )?${article[1]}\\b`))
          else if (section && /^(DG|RE)-/.test(id)) {
            expect(text, `${guide.key}.${note} for ${id}`).toContain(`section ${section[1]}`)
            expect(text, `${guide.key}.${note} for ${id}`).toMatch(new RegExp(`pages? (\\d+ (and|to) )?${row.page}\\b|and ${row.page}\\b`))
          }
        }
      }
    }
  })

  it('lists under Sources exactly the documents its notes rest on, with the URLs sources.json records', () => {
    for (const doc of Object.values(SOURCES)) expect(sources.find((s) => s.id === doc.id)?.url, doc.id).toBe(doc.url)
    for (const guide of GUIDES) {
      const used = new Set(Object.values(TRACE[guide.key]).flatMap((ids) => (ids as readonly string[]).map((id: string) => DOC_OF_SOURCE[rows.get(id)!.source])))
      expect([...guide.docs].sort(), guide.key).toEqual([...used].sort())
    }
  })

  it('draws the 25% line and the cash line the rows state, and invented names', () => {
    expect(rows.get('DG-177')?.requirement).toContain(`${OWNER_LINE}% or more`)
    expect(rows.get('RE-112')?.requirement).toContain('AED 55,000 or more')
    const totals = OWNERS_BUYER.people.map((p) => holding(p).total)
    expect(totals.reduce((a, b) => a + b, 0)).toBe(100)
    expect(OWNERS_BUYER.people.reduce((a, p) => a + p.ofFamily, 0)).toBe(100)
    for (const name of [OWNERS_BUYER.buyer, OWNERS_BUYER.family, ...OWNERS_BUYER.people.map((p) => p.name), ...SALES.map((s) => s.buyer)]) expect(name).toContain('Demo')
  })

  it('uses none of the banned words, says "every" at most once a section, and never lets the software approve, clear or file', () => {
    const text = JSON.stringify(marketing.guides).toLowerCase()
    for (const word of BANNED) expect(text, word).not.toMatch(new RegExp(`\\b${word}\\b`))
    expect(text).not.toMatch(/identlayer (approves|clears|files|decides|guarantees)/)
    for (const guide of GUIDES) {
      for (const [sid, block] of Object.entries(items[guide.key]!.sections)) {
        expect((JSON.stringify(block).match(/\bevery\b/gi) ?? []).length, `${guide.key}.${sid}`).toBeLessThanOrEqual(1)
      }
    }
  })
})
