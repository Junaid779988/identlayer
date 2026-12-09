/**
 * The dealer workspace's rails, copy and gates (M12).
 */
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { DEALER_NAV } from '../../config/nav'
import { messages } from '../../i18n/messages'

const app = path.resolve(import.meta.dirname, '../../app/dealer')
const read = (file: string) => fs.readFileSync(path.join(app, file), 'utf8')

function leaves(value: unknown, prefix = ''): [string, string][] {
  if (typeof value !== 'object' || value === null) return [[prefix, String(value)]]
  return Object.entries(value).flatMap(([key, child]) => leaves(child, prefix === '' ? key : `${prefix}.${key}`))
}

describe('dealer rails', () => {
  it('has a label for every item and named section, every item built, and every link inside the dealer workspace', () => {
    const nav = messages.dealer.nav as Record<string, string>
    for (const rail of Object.values(DEALER_NAV)) {
      for (const group of rail) {
        if (group.labelled) expect(nav[group.id], group.id).toBeTruthy()
        for (const item of group.items) {
          expect(nav[item.id], item.id).toBeTruthy()
          expect(item.built).toBe(true)
          expect(item.href.startsWith('/dealer')).toBe(true)
        }
      }
    }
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
    const salesWords = [...leaves(messages.dealer.sales, 'sales'), ...shared.flatMap((key) => leaves(messages.dealer[key], key))]
    for (const [key, value] of salesWords) expect(value, key).not.toMatch(/\b(DPMSR|REAR|STR|SAR|PNMR|CNMR|goAML)\b|report|suspici|sanction|red flag|risk|match/i)
  })
})
