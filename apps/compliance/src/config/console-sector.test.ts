/**
 * The console for every sector (sector pass, 10 December 2026): every console
 * route has a decision for the dealer and provider officers, every page acts
 * on it, no rail drawn for a dealer or provider officer holds a brokerage-only
 * item, and the pages shared by every sector name their records in the
 * sector's own nouns.
 */
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { messages } from '../i18n/messages'
import { DEMO_ORGS } from '../server/personas'
import { CONSOLE_ROUTES, consoleListsFor, consoleSectorFor, sectorColourOf, sectorHomeFor, sectorRouteFor, type ConsoleRoute, type ConsoleSectorKind } from './console-sector'
import { BROKERAGE_ONLY_HREFS, consoleRail, CONSOLE_RAILS } from './nav'

const appDir = path.resolve(import.meta.dirname, '../app')
const consoleDir = path.join(appDir, 'console')
const SECTORS = ['dealer', 'provider'] as const satisfies readonly ConsoleSectorKind[]
/** Words that name the brokerage's own things. A dealer or provider officer must not read them on a shared page or a rail. */
const BROKERAGE_NOUNS = /\b(deals?|brokers?|brokerage|buyers?|sellers?|property|properties|unit|emirate|tenure)\b/i

/** Every page.tsx under a folder, as its address pattern (route groups dropped) and its file. */
function pages(dir: string, prefix: string): { route: string; file: string }[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (entry.isDirectory()) return pages(path.join(dir, entry.name), /^\(.*\)$/.test(entry.name) ? prefix : `${prefix}/${entry.name}`)
    return entry.name === 'page.tsx' ? [{ route: prefix, file: path.join(dir, entry.name) }] : []
  })
}

/** Whether an address pattern (with `[name]` parts) is answered by a page.tsx, through route groups and dynamic folders. */
function isPage(address: string, dir = appDir, segments = address.split('/').filter(Boolean)): boolean {
  const entries = fs.readdirSync(dir, { withFileTypes: true })
  if (segments.length === 0) return entries.some((entry) => entry.isFile() && entry.name === 'page.tsx') || entries.some((entry) => entry.isDirectory() && /^\(.*\)$/.test(entry.name) && isPage(address, path.join(dir, entry.name), []))
  const [head, ...rest] = segments as [string, ...string[]]
  return entries.some((entry) => {
    if (!entry.isDirectory()) return false
    if (/^\(.*\)$/.test(entry.name)) return isPage(address, path.join(dir, entry.name), segments)
    if (entry.name === head) return isPage(address, path.join(dir, entry.name), rest)
    return /^\[[A-Za-z]+\]$/.test(entry.name) && /^\[[A-Za-z]+\]$/.test(head) && isPage(address, path.join(dir, entry.name), rest)
  })
}

const railItems = (kind: ConsoleSectorKind) => (consoleRail(kind) as readonly { items: readonly { id: string; href: string }[] }[]).flatMap((group) => group.items)

function leaves(value: unknown, prefix = ''): [string, string][] {
  if (typeof value !== 'object' || value === null) return [[prefix, String(value)]]
  return Object.entries(value).flatMap(([key, child]) => leaves(child, prefix === '' ? key : `${prefix}.${key}`))
}

describe('console routes by sector', () => {
  const found = pages(consoleDir, '/console')

  it('decides every console page for a dealer and a provider officer, and holds no route that is gone', () => {
    expect(found.length).toBeGreaterThanOrEqual(22)
    expect(found.map((page) => page.route).sort()).toEqual(Object.keys(CONSOLE_ROUTES).sort())
  })

  it('acts on the decision first on every console page', () => {
    for (const { route, file } of found) {
      const source = fs.readFileSync(file, 'utf8')
      const body = source.slice(source.indexOf('export default async function'))
      const firstStatement = body.split('\n')[1]?.trim() ?? ''
      expect(firstStatement, file).toMatch(new RegExp(`^await sectorPage\\('${route.replace(/[[\]./]/g, (char) => `\\${char}`)}'`))
      /* A page whose target needs the record's id passes its params. */
      const decision = CONSOLE_ROUTES[route as ConsoleRoute]
      if (/\[/.test(decision.dealer) || /\[/.test(decision.provider)) expect(firstStatement, file).toContain('await params')
    }
  })

  it('sends a dealer or provider officer only to a page of their own sector, never to a brokerage page', () => {
    const homes = { dealer: '/dealer/officer', provider: '/provider/officer' } as const
    for (const route of Object.keys(CONSOLE_ROUTES) as ConsoleRoute[]) {
      for (const kind of SECTORS) {
        const decision = CONSOLE_ROUTES[route][kind]
        if (decision === 'shared') continue
        expect(decision.startsWith(homes[kind]), `${route} ${kind}`).toBe(true)
        expect(isPage(decision), `${route} ${kind}: ${decision}`).toBe(true)
        expect(BROKERAGE_ONLY_HREFS, `${route} ${kind}`).not.toContain(decision)
      }
      /* A brokerage always stays on the console's own page. */
      expect(sectorRouteFor(route, 'brokerage', { id: 'x', dealId: 'x' })).toBeNull()
    }
    expect(sectorRouteFor('/console/decisions/[dealId]', 'dealer', { dealId: 'deal demo/1' })).toBe('/dealer/officer/sales/deal%20demo%2F1')
    expect(sectorRouteFor('/console/decisions/[dealId]', 'provider', { dealId: 'deal-demo-1' })).toBe('/provider/officer/deal-demo-1')
    expect(sectorRouteFor('/console/parties/[id]', 'dealer', { id: 'party-demo-1' })).toBe('/dealer/officer/customers/party-demo-1')
    expect(sectorRouteFor('/console/parties/[id]', 'provider', { id: 'party-demo-1' })).toBeNull()
    expect(sectorRouteFor('/console', 'provider')).toBe('/provider/officer')
    expect(sectorRouteFor('/console/matches/[partyId]/[reference]', 'dealer')).toBeNull()
  })
})

describe('console rail by sector', () => {
  it('draws one rail per kind from config/nav.ts, the sector workspace officer rail for a dealer and a provider', () => {
    expect(Object.keys(CONSOLE_RAILS).sort()).toEqual(['brokerage', 'dealer', 'provider'])
    expect(railItems('brokerage').some((item) => item.href === '/console/parties')).toBe(true)
  })

  for (const kind of SECTORS) {
    it(`gives a ${kind} officer no brokerage-only item, and only console pages shared with the sector`, () => {
      const items = railItems(kind)
      expect(items.some((item) => item.href === '/console/matches')).toBe(true)
      for (const item of items) {
        expect(BROKERAGE_ONLY_HREFS, item.href).not.toContain(item.href)
        if (item.href.startsWith('/console')) {
          const route = item.href as ConsoleRoute
          expect(CONSOLE_ROUTES[route]?.[kind], item.href).toBe('shared')
        }
      }
      /* Each label, in each of the sector's message files, names no brokerage thing. */
      const files = kind === 'dealer' ? [messages.dealer] : [messages.csp, messages.auditors]
      for (const file of files) {
        const nav = file.nav as Record<string, string>
        for (const item of items) {
          expect(nav[item.id], item.id).toBeTruthy()
          expect(nav[item.id], item.id).not.toMatch(BROKERAGE_NOUNS)
        }
      }
    })
  }

  it('reads the provider rail labels from csp.json and auditors.json with the same keys', () => {
    expect(Object.keys(messages.csp.nav).sort()).toEqual(Object.keys(messages.auditors.nav).sort())
  })
})

describe('console nouns by sector', () => {
  it('has the same noun keys for every sector, none of them a brokerage word', () => {
    const keys = Object.keys(messages.dealer.consoleWords).sort()
    expect(Object.keys(messages.csp.consoleWords).sort()).toEqual(keys.filter((key) => key !== 'amountLabel'))
    expect(Object.keys(messages.auditors.consoleWords).sort()).toEqual(Object.keys(messages.csp.consoleWords).sort())
    for (const file of [messages.dealer, messages.csp, messages.auditors]) for (const [key, value] of leaves(file.consoleWords)) expect(value, key).not.toMatch(BROKERAGE_NOUNS)
  })

  it('names records in the shared screens only through sectorNouns, never in the brokerage words', () => {
    const shared = ['MatchesScreen', 'MatchScreen', 'ReportScreen', 'PartyScreen']
    for (const name of shared) {
      const source = fs.readFileSync(path.resolve(import.meta.dirname, `../components/console/screens/${name}.tsx`), 'utf8')
      expect(source, name).toContain('sectorNouns(scope)')
      expect(source, name).not.toMatch(/\bdealTitle\(/)
      for (const key of ['item.noDeal', 'report.openDeal', 'enhanced.bodyRequired', 'dense.matches.deal']) expect(source, `${name} ${key}`).not.toContain(`t('${key}')`)
    }
    /* The buyer file is the brokerage's; the party page draws it for a brokerage only. */
    const party = fs.readFileSync(path.resolve(import.meta.dirname, '../components/console/screens/PartyScreen.tsx'), 'utf8')
    expect(party).toMatch(/nouns\.kind === 'brokerage' \? <BuyerFilePanel/)
  })
})

describe('sector colour', () => {
  it("reads each pack's colour token from one helper, lagoon when there is none", () => {
    expect(sectorColourOf('ae.real_estate')).toBe('lagoon')
    expect(sectorColourOf('ae.dpms')).toBe('saffron')
    expect(sectorColourOf('ae.csp')).toBe('iris')
    expect(sectorColourOf('ae.auditors')).toBe('rose')
    expect(sectorColourOf(null)).toBe('lagoon')
    expect(sectorColourOf('ae.unknown')).toBe('lagoon')
  })

  it('gives each demo organisation its console, and a sector not open to an organisation the brokerage console in its own colour', () => {
    expect(consoleSectorFor('ae.real_estate', DEMO_ORGS.realty.id)).toEqual({ kind: 'brokerage', packId: 'ae.real_estate', colour: 'lagoon' })
    expect(consoleSectorFor('ae.dpms', DEMO_ORGS.dealer.id)).toEqual({ kind: 'dealer', packId: 'ae.dpms', colour: 'saffron' })
    expect(consoleSectorFor('ae.csp', DEMO_ORGS.csp.id)).toEqual({ kind: 'provider', packId: 'ae.csp', colour: 'iris' })
    expect(consoleSectorFor('ae.auditors', DEMO_ORGS.auditors.id)).toEqual({ kind: 'provider', packId: 'ae.auditors', colour: 'rose' })
    expect(consoleSectorFor('ae.csp', 'org-real-provider')).toEqual({ kind: 'brokerage', packId: 'ae.csp', colour: 'iris' })
    expect(consoleSectorFor(null, DEMO_ORGS.realty.id).kind).toBe('brokerage')
  })

  it('colours "Our record" on the match review from the scope, on the console and the desk alike', () => {
    const screen = fs.readFileSync(path.resolve(import.meta.dirname, '../components/console/screens/MatchScreen.tsx'), 'utf8')
    expect(screen).toContain('sector={scope.sector.colour}')
    expect(screen).not.toMatch(/sector="lagoon"|recordSector/)
  })
})

describe('back links on the shared pages by sector (review of the sector pass)', () => {
  const ALL = ['queue', 'matches', 'parties', 'decisions', 'reports', 'monitoring', 'inspection', 'risk', 'policies', 'training', 'audit', 'reused'] as const

  it('keeps, for a dealer or provider officer, only the console lists they stay on, so a back link never names a brokerage list or leads through a redirect', () => {
    expect(consoleListsFor('brokerage', ALL)).toEqual(ALL)
    expect(consoleListsFor('dealer', ALL)).toEqual(['matches'])
    expect(consoleListsFor('provider', ALL)).toEqual(['matches'])
  })

  it("sends a dealer or provider officer's back link to a missing list to their own officer home, in their sector's words", () => {
    const scope = fs.readFileSync(path.resolve(import.meta.dirname, '../app/console/scope.ts'), 'utf8')
    expect(scope).toContain('consoleListsFor(sector.kind')
    expect(scope).toMatch(/consoleWords\.backHome/)
    expect(sectorHomeFor('dealer')).toBe('/dealer/officer')
    expect(sectorHomeFor('provider')).toBe('/provider/officer')
    expect(sectorHomeFor('brokerage')).toBe('/console')
    for (const file of [messages.dealer, messages.csp, messages.auditors]) {
      const words = file.consoleWords as Record<string, string>
      expect(words.backHome).toBeTruthy()
      expect(words.backHome).not.toMatch(BROKERAGE_NOUNS)
    }
  })
})
