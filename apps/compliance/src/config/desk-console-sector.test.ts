/**
 * The desk's client console for every sector (desk pass, 11 December 2026):
 * every /desk/console page has a decision for a dealer and a provider client,
 * every page acts on it once the desk gate has opened, the decision and party
 * pages name records only in the sector's nouns, and the match review's back
 * link follows only pages the desk keeps for the client.
 */
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { messages } from '../i18n/messages'
import { CONSOLE_ROUTES } from './console-sector'
import { DESK_CONSOLE_ROUTES, deskConsoleListsFor, deskRailKeeps, deskSectorRouteFor, type DeskConsoleRoute } from './desk-console-sector'
import { matchReturnOf, withMatchReturn } from './return-paths'

const appDir = path.resolve(import.meta.dirname, '../app')
const deskDir = path.join(appDir, 'desk')
const SECTORS = ['dealer', 'provider'] as const
const BROKERAGE_NOUNS = /\b(deals?|brokers?|brokerage|buyers?|sellers?|property|properties|unit|emirate|tenure)\b/i

/** Every page.tsx under a folder, as its address pattern (route groups dropped) and its file. */
function pages(dir: string, prefix: string): { route: string; file: string }[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (entry.isDirectory()) return pages(path.join(dir, entry.name), /^\(.*\)$/.test(entry.name) ? prefix : `${prefix}/${entry.name}`)
    return entry.name === 'page.tsx' ? [{ route: prefix, file: path.join(dir, entry.name) }] : []
  })
}

const read = (relative: string): string => fs.readFileSync(path.resolve(import.meta.dirname, relative), 'utf8')

describe('desk console routes by client sector', () => {
  const found = pages(deskDir, '/desk').filter((page) => page.route === '/desk/console' || page.route.startsWith('/desk/console/'))

  it('decides every desk console page for a dealer and a provider client, and holds no route that is gone', () => {
    expect(found.length).toBe(21)
    expect(found.map((page) => page.route).sort()).toEqual(Object.keys(DESK_CONSOLE_ROUTES).sort())
  })

  it('acts on the decision on every page, after the desk gate and before reading a record', () => {
    for (const { route, file } of found) {
      const source = fs.readFileSync(file, 'utf8')
      if (route === '/desk/console') {
        /* The home opens its own gate, then reads the client's sector. */
        expect(source.indexOf('consoleGate(page.ctx)'), file).toBeGreaterThan(-1)
        expect(source.indexOf(`deskConsoleSector(page.ctx, "/desk/console")`), file).toBeGreaterThan(source.indexOf('consoleGate(page.ctx)'))
        expect(source.indexOf(`deskConsoleSector(page.ctx, "/desk/console")`), file).toBeLessThan(source.indexOf('deskConsole(page.ctx)'))
        continue
      }
      expect(source, file).toContain(`openDeskConsole(page.ctx, '${route}')`)
    }
    /* openDeskConsole reads the sector only once the gate is open, and redirects first. */
    const parts = read('../app/desk/console/parts.tsx')
    const open = parts.slice(parts.indexOf('export async function openDeskConsole'))
    expect(open.indexOf('consoleGate(ctx)')).toBeLessThan(open.indexOf('deskConsoleSector(ctx, route)'))
    expect(open.indexOf("if (gate.state !== 'open')")).toBeLessThan(open.indexOf('deskConsoleSector(ctx, route)'))
  })

  it('sends a dealer or provider client only to the client console home, and keeps every page for a brokerage client', () => {
    for (const route of Object.keys(DESK_CONSOLE_ROUTES) as DeskConsoleRoute[]) {
      expect(deskSectorRouteFor(route, 'brokerage'), route).toBeNull()
      for (const kind of SECTORS) {
        const decision = DESK_CONSOLE_ROUTES[route][kind]
        expect(['shared', '/desk/console'], `${route} ${kind}`).toContain(decision)
        expect(deskSectorRouteFor(route, kind), `${route} ${kind}`).toBe(decision === 'shared' ? null : '/desk/console')
      }
    }
    /* The pages the desk works on for every sector. */
    for (const route of ['/desk/console', '/desk/console/decisions/[dealId]', '/desk/console/parties/[id]', '/desk/console/matches', '/desk/console/matches/[partyId]/[reference]', '/desk/console/reports/[id]'] as const) {
      for (const kind of SECTORS) expect(DESK_CONSOLE_ROUTES[route][kind], `${route} ${kind}`).toBe('shared')
    }
  })

  it('mirrors the console table: a page the console shares is shared on the desk too, and each names its console route', () => {
    for (const [route, entry] of Object.entries(DESK_CONSOLE_ROUTES)) {
      if (entry.console === null) continue
      expect(entry.console in CONSOLE_ROUTES, route).toBe(true)
      expect(route, route).toBe(entry.console.replace(/^\/console/, '/desk/console'))
      for (const kind of SECTORS) if (CONSOLE_ROUTES[entry.console][kind] === 'shared') expect(entry[kind], `${route} ${kind}`).toBe('shared')
    }
  })

  it('keeps for a dealer or provider client only the lists the desk shares, so a back link never names a brokerage list', () => {
    const ALL = ['matches', 'parties', 'decisions', 'reports', 'monitoring', 'inspection', 'risk', 'policies', 'training', 'audit', 'reused'] as const
    expect(deskConsoleListsFor('brokerage', ALL)).toEqual(ALL)
    expect(deskConsoleListsFor('dealer', ALL)).toEqual(['matches'])
    expect(deskConsoleListsFor('provider', ALL)).toEqual(['matches'])
    expect(read('../app/desk/console/parts.tsx')).toContain('deskConsoleListsFor(sector.kind')
    expect(deskRailKeeps('/desk/console/risk', 'dealer')).toBe(false)
    expect(deskRailKeeps('/desk/console/matches', 'provider')).toBe(true)
    expect(deskRailKeeps('/desk/queue', 'dealer')).toBe(true)
    expect(deskRailKeeps('/desk/console/risk', 'brokerage')).toBe(true)
  })
})

describe('desk record pages in the client sector nouns', () => {
  it('names the record on the decision page only through sectorNouns, with the sector colour on its cards', () => {
    const source = read('../components/console/screens/DecisionScreen.tsx')
    expect(source).toContain('sectorNouns(scope)')
    expect(source).not.toMatch(/\bdealTitle\(/)
    expect(source).not.toMatch(/sector="lagoon"/)
    expect(source).not.toMatch(/c\(`side\./)
    for (const key of ['decision.form.hint.proceed', 'decision.form.hint.decline', 'decision.paymentsCard.caption']) expect(source, key).not.toContain(`t('${key}')`)
  })

  it('gives the new decision words for every sector, none of them a brokerage word', () => {
    for (const file of [messages.dealer, messages.csp, messages.auditors]) {
      const words = file.consoleWords as Record<string, string>
      for (const key of ['partyTab', 'proceedHint', 'declineHint', 'paymentsCaption', 'raiseAbout', 'backToRecord']) {
        expect(words[key], key).toBeTruthy()
        expect(words[key], key).not.toMatch(BROKERAGE_NOUNS)
      }
    }
  })

  it('hides "New deal" on the client console home for a dealer or provider client', () => {
    expect(read('../app/desk/(main)/console/page.tsx')).toMatch(/sector\.kind !== "brokerage" \? undefined : <Button asChild data-testid="header-new-deal">/)
    expect(DESK_CONSOLE_ROUTES['/desk/console/deals/new'].dealer).toBe('/desk/console')
  })
})

describe('desk match review return paths (desk pass)', () => {
  const desk = (sector: 'brokerage' | 'dealer' | 'provider') => ({ base: '/desk/console' as const, sector })

  it('follows the cross-client desk queue on the desk only', () => {
    expect(matchReturnOf('/desk/queue', desk('dealer'))).toEqual({ kind: 'deskQueue', href: '/desk/queue' })
    expect(matchReturnOf('/desk/queue', desk('brokerage'))).toEqual({ kind: 'deskQueue', href: '/desk/queue' })
    expect(matchReturnOf('/desk/queue', { base: '/console', sector: 'brokerage' })).toBeNull()
    for (const bad of ['/desk/queue/', '/desk/queue?x=1', '//desk/queue', '/desk/queue#a', '/desk/queue/../admin']) expect(matchReturnOf(bad, desk('brokerage')), bad).toBeNull()
    expect(withMatchReturn('/desk/console/matches/p/r', '/desk/queue')).toBe('/desk/console/matches/p/r?from=%2Fdesk%2Fqueue')
  })

  it('follows on the desk only the pages the desk keeps for the client', () => {
    expect(matchReturnOf('/desk/console/monitoring', desk('brokerage'))?.kind).toBe('monitoring')
    expect(matchReturnOf('/desk/console/monitoring', desk('dealer'))).toBeNull()
    expect(matchReturnOf('/desk/console/monitoring', desk('provider'))).toBeNull()
    expect(matchReturnOf('/desk/console/decisions/deal-demo-1', desk('dealer'))?.kind).toBe('decision')
    expect(matchReturnOf('/desk/console/parties/party-demo-1', desk('provider'))?.kind).toBe('party')
    expect(matchReturnOf('/desk/console', desk('dealer'))?.kind).toBe('home')
    /* The console's queue has no desk page. */
    expect(matchReturnOf('/desk/console/queue', desk('brokerage'))).toBeNull()
  })

  it('reads "Back to the sale" or "Back to the engagement" from a decision page outside real estate', () => {
    expect(read('../components/console/screens/MatchScreen.tsx')).toContain("returnTo.kind === 'decision' ? nouns.backToRecord")
    expect(messages.console.review.backTo.deskQueue).toBe('Back to the desk queue')
  })
})
