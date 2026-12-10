import { readFileSync } from 'node:fs'
import path from 'node:path'
import { aeAuditors, aeCsp, DPMSR_THRESHOLD_AED, engagementReportingPath, getSectorPack } from '@identlayer/core'
import { describe, expect, it } from 'vitest'
import marketing from '@/messages/en/marketing.json'
import { AVAILABILITY, COMING_NEXT, DEMO_ONLY_WORKSPACES } from '@/config/availability'
import { ROUTES, SECTORS } from '../site/links'
import { PAGES } from '../site/pages'
import { NOTE_NAMES, TRACE } from './cite'
import { AUDITORS_DEMO, CSP_DEMO, DPMS_DEMO, SECRECY_SHOWN, SECTOR_KEYS, SECTOR_PAGES, sum } from './words'

const root = path.resolve(import.meta.dirname, '../../../../../..')
const rows = new Map((JSON.parse(readFileSync(path.join(root, 'docs/regulatory/requirements.json'), 'utf8')) as { id: string; source: string; requirement: string; applies_to: string }[]).map((row) => [row.id, row]))
const sectors = marketing.sectors as unknown as Record<string, unknown>

function message(key: string): unknown {
  return key.split('.').reduce<unknown>((node, part) => (node && typeof node === 'object' ? (node as Record<string, unknown>)[part] : undefined), sectors)
}

const BANNED = [
  'seamless', 'effortless', 'powerful', 'robust', 'streamline', 'empower', 'unlock', 'supercharge', 'peace of mind', 'one click', 'in minutes',
  'built for', 'designed for', 'all-in-one', 'modern', 'next-generation', 'simply', 'just', 'easily', 'solution', 'platform', 'journey',
  'world-class', 'cutting-edge', 'trusted by', 'ensure', 'guarantee',
]

describe('sector pages', () => {
  it('traces every regulatory statement to rows that exist, and each footnote names the documents of its rows', () => {
    for (const [key, ids] of Object.entries(TRACE)) {
      expect(typeof message(key), key).toBe('string')
      for (const id of ids) expect(rows.has(id), `${key} cites ${id}`).toBe(true)
      if (!key.includes('.notes.')) continue
      const note = message(key) as string
      for (const id of ids) {
        const name = NOTE_NAMES[rows.get(id)!.source]
        expect(name, `${id} has a document name`).toBeDefined()
        expect(note, `${key} names the document of ${id}`).toContain(name)
      }
    }
  })

  /*
   * A row that binds only part of a sector (its applies_to) must not be
   * printed as a rule for the whole sector. Review of the copy pass: DP-164 is
   * case study 5, about wholesale dealers, and the dealers page stated it for
   * every dealer.
   */
  it('names the narrower group a cited row applies to', () => {
    const NARROW: Array<[RegExp, RegExp]> = [
      [/^wholesale/i, /wholesale/i],
      [/refiner|refineries/i, /refin/i],
    ]
    for (const [key, ids] of Object.entries(TRACE)) {
      if (!key.endsWith('.rule')) continue
      const rule = message(key) as string
      for (const id of ids) {
        const appliesTo = rows.get(id)?.applies_to ?? ''
        for (const [scope, word] of NARROW) if (scope.test(appliesTo)) expect(rule, `${key} cites ${id} (${appliesTo})`).toMatch(word)
      }
    }
  })

  it('traces every rule and footnote each page prints', () => {
    for (const sector of SECTOR_KEYS) {
      const spec = SECTOR_PAGES[sector]
      expect(TRACE, `${sector}.who.p1`).toHaveProperty([`${sector}.who.p1`])
      for (const chapter of spec.chapters) {
        expect(Object.keys(TRACE), `${sector}.${chapter.id}.rule`).toContain(`${sector}.${chapter.id}.rule`)
        for (const n of chapter.notes) expect(Object.keys(TRACE), `${sector}.${chapter.id}.notes.n${n}`).toContain(`${sector}.${chapter.id}.notes.n${n}`)
        const rule = message(`${sector}.${chapter.id}.rule`) as string
        for (const n of chapter.notes) expect(rule, `${sector}.${chapter.id} marks note ${n}`).toContain(`<n>${n}</n>`)
      }
    }
  })

  it('quotes the amounts the sources state', () => {
    expect(DPMSR_THRESHOLD_AED).toBe(55_000)
    expect(rows.get('ER-016')?.requirement).toContain('AED 55,000')
    expect(rows.get('DP-192')?.requirement).toContain('AED 55,000 or more')
    expect(rows.get('DP-196')?.requirement).toContain('in cash or by wire transfer')
    /* The drawn sale reaches the amount with its cash alone. */
    expect(sum(DPMS_DEMO.cash)).toBeGreaterThanOrEqual(DPMSR_THRESHOLD_AED)
  })

  it('draws five services and five kinds of work, and the secrecy statements the officer reads', () => {
    expect(aeCsp.scope[0]?.activities).toHaveLength(5)
    expect(aeAuditors.scope[0]?.activities).toHaveLength(5)
    const statements = engagementReportingPath(aeAuditors).carveOut?.statements.map((statement) => statement.id) ?? []
    for (const id of SECRECY_SHOWN) expect(statements).toContain(id)
  })

  it('says a sector is for demo organisations only while its workspace is, and never that it is open', () => {
    for (const sector of SECTOR_KEYS) {
      const spec = SECTOR_PAGES[sector]
      expect(AVAILABILITY[spec.pack]).toBe('coming_next')
      expect(DEMO_ONLY_WORKSPACES as readonly string[]).toContain(spec.pack)
      expect(spec.ledger.some((row) => row.status === 'demo')).toBe(true)
      expect(spec.ledger.find((row) => row.key === 'signup')?.status).toBe('notOffered')
      expect(spec.ledger.find((row) => row.key === 'checks')?.status).toBe('seam')
      expect(COMING_NEXT.find((entry) => entry.id === spec.pack)?.anchor).toBe(spec.anchor)
      for (const row of spec.ledger) expect(typeof message(`${sector}.status.rows.${row.key}`), `${sector}.status.rows.${row.key}`).toBe('string')
      expect(getSectorPack(spec.pack).redFlags.length).toBeGreaterThan(0)
    }
  })

  it('links each page from the nav list, the menu and the footer, and registers it', () => {
    const paths = SECTORS.map((entry) => entry.href)
    expect(paths).toEqual([ROUTES.realEstate, ...SECTOR_KEYS.map((sector) => SECTOR_PAGES[sector].path)])
    for (const sector of SECTOR_KEYS) expect(PAGES.map((page) => page.path)).toContain(SECTOR_PAGES[sector].path)
  })

  it('uses invented names only', () => {
    const names = [DPMS_DEMO.customer, DPMS_DEMO.supplier, DPMS_DEMO.staff, DPMS_DEMO.officer, ...(Object.values(CSP_DEMO).flat() as unknown[]).filter((value): value is string => typeof value === 'string' && !value.startsWith('DEMO-')), AUDITORS_DEMO.client, AUDITORS_DEMO.staff, AUDITORS_DEMO.officer]
    for (const name of names) expect(name).toContain('Demo')
    for (const ref of [DPMS_DEMO.sale, DPMS_DEMO.supplierFile, DPMS_DEMO.documents.proof, DPMS_DEMO.documents.assay, CSP_DEMO.engagement, AUDITORS_DEMO.engagement]) expect(ref).toMatch(/^DEMO-/)
  })

  it('uses none of the banned words, no dash, and never lets the software approve, clear or file', () => {
    const text = JSON.stringify(marketing.sectors).toLowerCase()
    for (const word of BANNED) expect(text, word).not.toMatch(new RegExp(`\\b${word}\\b`))
    expect(text).not.toMatch(/[\u2013\u2014]/)
    expect(text).not.toMatch(/identlayer (approves|clears|files|decides|guarantees)/)
    expect(text).not.toMatch(/\bapproved by (the )?ministry\b|\bcertified\b|\bcompliant\b/)
  })

  it('says "every" at most once per section', () => {
    for (const sector of SECTOR_KEYS) {
      for (const [section, words] of Object.entries(sectors[sector] as Record<string, unknown>)) {
        expect((JSON.stringify(words).match(/\bevery\b/gi) ?? []).length, `${sector}.${section}`).toBeLessThanOrEqual(1)
      }
    }
  })
})
