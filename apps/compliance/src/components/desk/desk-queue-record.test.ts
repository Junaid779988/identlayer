/**
 * Stale review (11 December 2026): the desk's cross-client queue (/desk/queue)
 * named every item's record as a real estate deal, "{community}, unit
 * {unit}" (desk.json `client.deal`), so a dealer client's sale read
 * "Gold bar, 50 grams, unit DEMO-INV-0901" (the invoice reference is kept in
 * the deal row's `unit`) and a provider client's engagement read
 * "..., unit nominee_shareholder" (the covered service's id). Each item now
 * carries its client's sector pack, and the page names the record in that
 * client's sector nouns (components/console/sectorNouns.ts `title`), as the
 * desk's client console already does.
 */
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { seededHarness } from '../../test/harness'
import { DEMO_ORGS } from '../../server/personas'
import { deskClient, deskQueue } from '../../server/usecases'
import { messages } from '../../i18n/messages'

const read = (relative: string): string => fs.readFileSync(path.resolve(import.meta.dirname, relative), 'utf8')

describe('the desk queue names each record in its client sector', () => {
  it('carries each client sector pack on its items', async () => {
    const h = await seededHarness()
    for (const client of [DEMO_ORGS.dealer.id, DEMO_ORGS.csp.id]) {
      await h.host.store.managedAssignments.insert(DEMO_ORGS.desk.id, { clientOrgId: client, userId: 'user-demo-managed-officer', namedAsOfficer: true })
    }
    const view = await deskQueue(h.as('managed-officer'))
    const packs = new Map<string, string | null>(Object.values(DEMO_ORGS).map((org) => [org.id, org.packs[0] ?? null]))
    expect(view.items.length).toBeGreaterThan(0)
    for (const entry of view.items) expect(entry.clientPackId, entry.clientName).toBe(packs.get(entry.clientOrgId))
    /* The client page's queue (/desk/clients/<id>) too. */
    const dealer = await deskClient(h.as('managed-officer'), { orgId: DEMO_ORGS.dealer.id })
    expect(dealer.client.packId).toBe('ae.dpms')
  })

  it('reads the record through the client sector nouns, never the brokerage deal words', () => {
    const page = read('../../app/desk/(main)/queue/page.tsx')
    expect(page).not.toContain('"client.deal"')
    expect(page).toContain('consoleSectorFor(entry.clientPackId, entry.clientOrgId)')
    expect(page).toContain('.title(')
    /* The client page's queue rows: the record is named by the page, in the client's sector nouns. */
    const rows = read('../../app/desk/parts.tsx')
    expect(rows).not.toContain("'client.deal'")
    const client = read('../../app/desk/clients/[orgId]/page.tsx')
    expect(client).toContain('consoleSectorFor(view.client.packId, view.client.orgId)')
    expect(client).toContain('record={nouns.title(')
    /* The words the dealer and provider nouns read: no "unit" in any of them. */
    for (const file of [messages.dealer, messages.csp, messages.auditors]) {
      const words = file.consoleWords as unknown as Record<string, string>
      for (const key of ['noRecord', 'untitled']) expect(words[key], key).not.toMatch(/\bunit\b/i)
    }
  })
})
