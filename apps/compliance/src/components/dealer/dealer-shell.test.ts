/**
 * The dealer workspace's rails, copy and gates (M12).
 */
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { BROKERAGE_ONLY_HREFS, consoleRail, DEALER_NAV, NAV } from '../../config/nav'
import { messages } from '../../i18n/messages'

const app = path.resolve(import.meta.dirname, '../../app/dealer')
const read = (file: string) => fs.readFileSync(path.join(app, file), 'utf8')

function leaves(value: unknown, prefix = ''): [string, string][] {
  if (typeof value !== 'object' || value === null) return [[prefix, String(value)]]
  return Object.entries(value).flatMap(([key, child]) => leaves(child, prefix === '' ? key : `${prefix}.${key}`))
}

describe('dealer rails', () => {
  it('has a label for every item and named section, every item built, and every link inside the dealer workspace or, for officers, the console', () => {
    const nav = messages.dealer.nav as Record<string, string>
    for (const rail of Object.values(DEALER_NAV)) {
      for (const group of rail) {
        if (group.labelled) expect(nav[group.id], group.id).toBeTruthy()
        for (const item of group.items as readonly { id: string; href: string; built: boolean; requires?: string }[]) {
          expect(nav[item.id], item.id).toBeTruthy()
          expect(item.built).toBe(true)
          /* Matches pass: the officer rail's "Match review" opens the console's match list, behind the same console gate. */
          if (item.href.startsWith('/console')) expect(item.requires, item.id).toBe('console')
          else expect(item.href.startsWith('/dealer')).toBe(true)
        }
      }
    }
  })

  it('gives the dealer officer one way into match review from the rail', () => {
    const officer = DEALER_NAV.officer.flatMap((group) => group.items as readonly { id: string; href: string }[])
    expect(officer.find((item) => item.id === 'matchReview')?.href).toBe('/console/matches')
    expect(DEALER_NAV.sales.flatMap((group) => group.items as readonly { href: string }[]).some((item) => item.href.startsWith('/console'))).toBe(false)
  })

  it('draws the dealer officer rail on every console page for a dealer, with no brokerage-only link', () => {
    /* Dealer pass: the console rail kept the brokerage items (Party review, Decisions, Reused identities and the rest) for a dealer officer. A dealer now gets the dealer officer rail on the console as on /dealer/officer. */
    const hrefs = (rail: ReturnType<typeof consoleRail>) => rail.flatMap((group) => group.items.map((item) => item.href as string))
    expect(consoleRail('dealer')).toBe(DEALER_NAV.officer)
    expect(consoleRail('brokerage')).toBe(NAV.console)
    for (const href of hrefs(consoleRail('dealer'))) expect(BROKERAGE_ONLY_HREFS, href).not.toContain(href)
    /* What counts as brokerage-only: the workspace and every console item the dealer rail lacks. */
    for (const href of ['/app', '/app/deals', '/app/parties', '/console', '/console/parties', '/console/decisions', '/console/reused', '/console/reports', '/console/risk']) expect(BROKERAGE_ONLY_HREFS).toContain(href)
    expect(BROKERAGE_ONLY_HREFS).not.toContain('/console/matches')
    expect(hrefs(consoleRail('brokerage')).some((href) => href === '/app')).toBe(true)
    /* The console layout picks the rail from the organisation's sector, and labels the dealer rail in the dealer's words. */
    const layout = fs.readFileSync(path.resolve(import.meta.dirname, '../../app/console/layout.tsx'), 'utf8')
    expect(layout).toContain('await consoleRailKind()')
    /* The choice itself lives in app/console/rail.ts, shared with the match review (review of the dealer pass). */
    expect(fs.readFileSync(path.resolve(import.meta.dirname, '../../app/console/rail.ts'), 'utf8')).toContain('consoleRailKindFor(gate.user)')
    expect(layout).toContain("dealerSections(await getTranslations('dealer'), 'officer')")
  })

  it('links sales staff to the officer pages only for people who may open the console', () => {
    const toOfficer = DEALER_NAV.sales.flatMap((group) => group.items as readonly { href: string; requires?: string }[]).filter((item) => item.href.startsWith('/dealer/officer'))
    expect(toOfficer.every((item) => item.requires === 'console')).toBe(true)
  })
})

describe('dealer gates', () => {
  it('puts the sales pages behind the workspace gate and the officer pages behind the console gate', () => {
    expect(read('(sales)/layout.tsx')).toContain('surface="workspace"')
    expect(read('officer/layout.tsx')).toContain('surface="console"')
    const pages = (dir: string): string[] =>
      fs.readdirSync(path.join(app, dir), { withFileTypes: true }).flatMap((entry) => (entry.isDirectory() ? pages(path.join(dir, entry.name)) : entry.name === 'page.tsx' ? [path.join(dir, entry.name)] : []))
    const sales = pages('(sales)')
    const officer = pages('officer')
    expect(sales.length).toBeGreaterThanOrEqual(5)
    expect(officer.length).toBeGreaterThanOrEqual(6)
    for (const file of sales) expect(read(file), file).toContain("getPageContext('workspace')")
    for (const file of officer) expect(read(file), file).toContain("getPageContext('console')")
  })

  it('gives sales pages nothing from the officer views', () => {
    const officerReads = /dealerQueue|dealerSaleForOfficer|dealerCustomerForOfficer|dealerCustomersForOfficer|supplierFileForOfficer|suppliersForOfficer|components\/dealer\/officer/
    const walk = (dir: string): string[] =>
      fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => (entry.isDirectory() ? walk(path.join(dir, entry.name)) : [path.join(dir, entry.name)]))
    for (const file of walk(path.join(app, '(sales)'))) expect(fs.readFileSync(file, 'utf8'), file).not.toMatch(officerReads)
  })
})

describe('dealer copy', () => {
  it('never tells sales staff about reports, red flags or risk', () => {
    const shared = ['nav', 'notAvailable', 'status', 'kind', 'method'] as const
    /* Labels of items only on the officer rail are drawn behind the console gate, never on a sales page. */
    const salesIds = new Set(DEALER_NAV.sales.flatMap((group) => [group.id, ...group.items.map((item) => item.id as string)]))
    const officerOnly = new Set(DEALER_NAV.officer.flatMap((group) => group.items.map((item) => `nav.${item.id}`)).filter((key) => !salesIds.has(key.slice('nav.'.length))))
    const salesWords = [...leaves(messages.dealer.sales, 'sales'), ...shared.flatMap((key) => leaves(messages.dealer[key], key))].filter(([key]) => !officerOnly.has(key))
    for (const [key, value] of salesWords) expect(value, key).not.toMatch(/\b(DPMSR|REAR|STR|SAR|PNMR|CNMR|goAML)\b|report|suspici|sanction|red flag|risk|match/i)
  })
})
