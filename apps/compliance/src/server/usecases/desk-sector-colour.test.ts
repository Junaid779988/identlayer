/**
 * Sector pass (11 December 2026): the desk's client cards were always lagoon
 * with the tab "Client" (app/desk/(main)/page.tsx). Each client now carries
 * its first sector pack, and the card takes its colour from sectorColourOf
 * and its tab from the sector's name.
 */
import fs from 'node:fs'
import path from 'node:path'
import { beforeEach, describe, expect, it } from 'vitest'
import { sectorColourOf } from '../../config/console-sector'
import desk from '../../messages/en/desk.json'
import { seededHarness, type Harness } from '../../test/harness'
import { DEMO_ORGS } from '../personas'
import { clientsForDesk, deskServiceView } from './index'

let h: Harness
beforeEach(async () => {
  h = await seededHarness()
  for (const org of [DEMO_ORGS.dealer, DEMO_ORGS.csp, DEMO_ORGS.auditors]) {
    await h.host.store.managedAssignments.insert(DEMO_ORGS.desk.id, { clientOrgId: org.id, userId: 'user-demo-managed-officer', namedAsOfficer: false })
  }
})

const EXPECTED: Record<string, string> = {
  [DEMO_ORGS.estates.id]: 'lagoon',
  [DEMO_ORGS.dealer.id]: 'saffron',
  [DEMO_ORGS.csp.id]: 'iris',
  [DEMO_ORGS.auditors.id]: 'rose',
}

describe('desk client cards in the client sector colour', () => {
  it("names each client's pack, so its card takes the pack's colour (officer's service view and the plain list)", async () => {
    const service = await deskServiceView(h.as('managed-officer'))
    const list = await clientsForDesk(h.as('managed-officer'))
    for (const rows of [service, list]) {
      for (const [orgId, colour] of Object.entries(EXPECTED)) {
        const row = rows.find((item) => item.orgId === orgId)
        expect(row, orgId).toBeDefined()
        expect(sectorColourOf(row!.packId)).toBe(colour)
      }
    }
  })

  it('has a tab name for every sector colour, and the page reads the colour from the client, never a fixed lagoon', () => {
    for (const colour of ['lagoon', 'saffron', 'iris', 'rose'] as const) expect(desk.home.sectorTab[colour]).toMatch(/^[A-Z][a-z ]+$/)
    const page = fs.readFileSync(path.join(import.meta.dirname, '../../app/desk/(main)/page.tsx'), 'utf8')
    const card = /<IndexCard[^>]*>/.exec(page)?.[0] ?? ''
    expect(card).toContain('sector={colour}')
    expect(card).not.toContain('"lagoon"')
    expect(page).toContain('deskClientCard(client.packId)')
  })
})
