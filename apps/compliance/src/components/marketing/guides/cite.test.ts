import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import marketing from '@/messages/en/marketing.json'
import { cited } from './Article'
import { TRACE } from './cite'
import { aeRealEstate, getSectorPack, listSourcedRules, type RuleSource } from '@identlayer/core'
import { GUIDE_WORDS } from './guides'
import { GUIDES, guideForSector, holding, OWNER_LINE, OWNERS_BUYER, PACK_RULES, RELATED, SALES, SECTOR_PACK_RULES, TABLES } from './guides'
import { SOURCES } from './sources'

type Row = { id: string; source: string; section: string; page?: number; requirement: string; quote: string }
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
          else if (/\bitem (\d+)/.test(row.section)) {
            /* A circular's numbered item (Circular 08/AML/2021, checks pass): the note names the item and the page. */
            const item = /\bitem (\d+)/.exec(row.section)![1]!
            const items = /\bitems? ([\d, and]+)/.exec(text)?.[1]?.match(/\d+/g) ?? []
            expect(items, `${guide.key}.${note} for ${id}: item ${item}`).toContain(item)
            expect(text, `${guide.key}.${note} for ${id}`).toMatch(new RegExp(`pages? (\\d+ (and|to) )?${row.page}\\b|and ${row.page}\\b`))
          } else if (section && /^(DG|RE|DP|TC|AA)-/.test(id)) {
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

  it('cites only documents and rows of the regulatory map, in every guide', () => {
    /* docs/regulatory/sources.json lists the documents; docs/regulatory/requirements.json, the rows read from them. */
    const mapped = new Set(sources.map((doc) => doc.id))
    for (const guide of GUIDES) {
      for (const doc of guide.docs) expect(mapped.has(SOURCES[doc].id), `${guide.key} lists ${doc}`).toBe(true)
      for (const [note, ids] of Object.entries(TRACE[guide.key])) {
        for (const id of ids as readonly string[]) {
          const row = rows.get(id)
          expect(row, `${guide.key}.${note} cites ${id}`).toBeDefined()
          expect(mapped.has(row!.source), `${guide.key}.${note}: ${id} comes from ${row!.source}`).toBe(true)
          expect(guide.docs as readonly string[], `${guide.key}.${note}: ${id} is not listed under Sources`).toContain(DOC_OF_SOURCE[row!.source])
        }
      }
    }
  })

  it('explains rules that exist in the real estate pack, each sourced from a row of the regulatory map', () => {
    const pack = aeRealEstate
    const rules = new Map<string, RuleSource>([
      ...Object.values(pack.requiredChecks).flat().map((check) => [check.id, check.source] as const),
      ...pack.riskFactors.map((factor) => [factor.id, factor.source] as const),
      ...pack.reportTypes.map((report) => [report.code, report.source] as const),
      ...pack.triggers.map((trigger) => [trigger.id, trigger.source] as const),
      ...pack.proceedRules.map((rule) => [rule.id, rule.source] as const),
    ])
    for (const [guide, ids] of Object.entries(PACK_RULES)) {
      for (const id of ids) {
        const source = rules.get(id)
        expect(source, `${guide} explains ${id}`).toBeDefined()
        expect(source!.kind, `${guide}: ${id}`).toBe('guidance')
        if (source?.kind === 'guidance') expect(rows.has(source.requirementId), `${guide}: ${id} rests on ${source.requirementId}`).toBe(true)
      }
    }
  })

  it('links each guide to others, and each new guide from one of the first six', () => {
    const keys = GUIDES.map((guide) => guide.key) as string[]
    for (const [guide, others] of Object.entries(RELATED)) {
      expect(others.length, guide).toBeGreaterThan(0)
      for (const other of others) {
        expect(keys).toContain(other)
        expect(other).not.toBe(guide)
      }
    }
    for (const added of Object.keys(PACK_RULES)) expect(keys.slice(0, 6).some((first) => (RELATED[first as keyof typeof RELATED] as readonly string[]).includes(added)), added).toBe(true)
  })

  it('gives each table drawing a word for every cell it marks, and invents no names', () => {
    for (const [key, table] of Object.entries(TABLES)) {
      const drawing = (items[key] as unknown as { drawing: { cols: Record<string, string>; rows: Record<string, Record<string, string>> } }).drawing
      expect(Object.keys(drawing.cols).sort(), key).toEqual([...table.cols].sort())
      for (const row of table.rows) {
        expect(row.marks.length, `${key}.${row.key}`).toBe(table.cols.length)
        for (const col of table.cols) expect(drawing.rows[row.key]?.[col], `${key}.${row.key}.${col}`).toBeTruthy()
      }
    }
  })

  it('quotes the rule of each guide added in the buyer and checks passes word for word from a row it cites', () => {
    const fill = (text: string) => text.replace(/\{(\w+)\}/g, (_, name: string) => (GUIDE_WORDS as Record<string, string>)[name] ?? `{${name}}`)
    const flat = (text: string) => text.replace(/\s+/g, ' ').trim()
    for (const key of [...Object.keys(PACK_RULES), ...Object.keys(SECTOR_PACK_RULES)]) {
      const item = items[key]!
      const quoted = /\u201c(.+?)\u201d/.exec(item.rule)?.[1]
      expect(quoted, key).toBeTruthy()
      const note = cited([item.rule])[0]!
      const ids = (TRACE as Record<string, Record<string, readonly string[]>>)[key]![`n${note}`]!
      expect(ids.some((id) => flat(rows.get(id)!.quote).includes(flat(fill(quoted!).replace(/[.]$/, '')))), `${key} quotes ${ids.join(', ')}`).toBe(true)
    }
  })

  /*
   * Checks pass (11 December 2026, brief 7.5): one guide each for the dealer,
   * corporate services and auditors sector pages, built only from rules their
   * sector packs already cite. Each rule id named in SECTOR_PACK_RULES is a
   * rule of that pack, and every row any note of the guide rests on is the
   * source or a supporting source of one of those rules: a guide may add no
   * fact its pack does not hold.
   */
  it('builds each sector guide only from rows its sector pack cites for the rules it names', () => {
    for (const [key, spec] of Object.entries(SECTOR_PACK_RULES)) {
      const pack = getSectorPack(spec.pack)
      const sourced = listSourcedRules(pack)
      const behind = new Set<string>()
      for (const rule of spec.rules) {
        const id = rule === 'compliance_officer' || rule === 'retention' ? `${pack.id}.${rule}` : rule
        const own = sourced.filter((entry) => entry.id === id || entry.id.endsWith(`:${id}`))
        expect(own.length, `${key} names ${rule}, a rule of ${pack.id}`).toBeGreaterThan(0)
        for (const entry of sourced) {
          const of = entry.supports ?? entry.id
          if (of === id || of.endsWith(`:${id}`)) if (entry.source.kind === 'guidance') behind.add(entry.source.requirementId)
        }
      }
      expect(GUIDES.some((guide) => guide.key === key), key).toBe(true)
      for (const [note, ids] of Object.entries(TRACE[key as keyof typeof TRACE])) {
        for (const id of ids as readonly string[]) expect(behind.has(id), `${key}.${note} rests on ${id}, which none of ${spec.rules.join(', ')} in ${pack.id} cites`).toBe(true)
      }
    }
  })

  it('links each sector guide from its sector page', () => {
    expect(guideForSector('dpms')?.key).toBe('dealer')
    expect(guideForSector('csp')?.key).toBe('provider')
    expect(guideForSector('auditors')?.key).toBe('accountant')
    const page = readFileSync(path.join(root, 'apps/compliance/src/components/marketing/sectors/SectorPage.tsx'), 'utf8')
    expect(page).toContain('guideForSector(sector)')
    expect(page).toContain('data-testid="sector-guide"')
  })

  it('names in the index lede how many guides there are, and says none is legal advice', () => {
    const lede = marketing.guides.index.lede
    expect(lede).toMatch(/^Thirteen questions/)
    expect(GUIDES).toHaveLength(13)
    expect(lede).toContain('None of it is legal advice')
    expect(marketing.guides.article.advice).toContain('Not legal advice')
  })
})
