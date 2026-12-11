/**
 * Adds what the question 265 check in e2e/doors.spec.ts needs to a freshly
 * seeded local store (doors pass, 11 December 2026): a brokerage with no one
 * the system reads as its officer.
 *
 * Onboarding names an officer member, so no brokerage made in the browser is
 * without one. This takes the demo's second brokerage (Demo Estates), whose
 * officer is the desk's managed officer, and ends that assignment, as the
 * platform team can on /admin/desks. Then it adds two local accounts there,
 * signed in from the sign-in page's account list: an owner (Demo Doors
 * Owner) and an agent (Demo Doors Agent), and the agent's deal with one
 * buyer and no link yet. Writes `doors-fixtures.json` to the data directory.
 * Local mode only. Everything it creates is fake. Kept out of the seed so the
 * demo's counts do not move.
 */
import fs from 'node:fs'
import path from 'node:path'
import { buildUserCtx } from '../src/server/ctx-factory'
import { baseUrl, dataDir, dataMode } from '../src/server/env'
import { createLocalGateways } from '../src/server/gateways'
import { localStorePath } from '../src/server/local-data'
import { createLocalHost } from '../src/server/local-host'
import { DEMO_ORGS } from '../src/server/personas'
import { createSystemPort } from '../src/server/system'
import { addParty, createDeal } from '../src/server/usecases'

export interface DoorsFixtures {
  orgName: string
  owner: string
  agent: string
  dealId: string
  buyer: string
}

async function main(): Promise<void> {
  if (dataMode() !== 'local') throw new Error('The doors fixtures only exist in local mode.')
  const dir = dataDir()
  const host = await createLocalHost({ path: localStorePath(dir) })
  if ((await host.store.organisations.list()).length === 0) throw new Error('Seed the store first (seed:reset).')
  const gateways = createLocalGateways(dir)
  const system = createSystemPort(host.store)
  const estates = DEMO_ORGS.estates.id

  for (const row of await host.store.managedAssignments.list(DEMO_ORGS.desk.id, { clientOrgId: estates })) await host.store.managedAssignments.remove(DEMO_ORGS.desk.id, row.id)
  for (const row of await host.store.memberships.list(estates)) {
    if (row.role === 'officer' || row.role === 'deputy_officer') await host.store.memberships.remove(estates, row.id)
  }
  if (await system.officerNamed(estates)) throw new Error('Demo Estates still has an officer')

  const owner = await gateways.accounts.create({ orgId: estates, displayName: 'Demo Doors Owner', email: 'demo.doors.owner@example.test' })
  await host.store.memberships.insert(estates, { userId: owner.userId, role: 'owner', mfaRequired: true })
  const agent = await gateways.accounts.create({ orgId: estates, displayName: 'Demo Doors Agent', email: 'demo.doors.agent@example.test' })
  await host.store.memberships.insert(estates, { userId: agent.userId, role: 'agent', mfaRequired: false })

  const ctx = buildUserCtx({ store: host.store, gateways, baseUrl: baseUrl(), now: new Date(), system }, { userId: agent.userId, orgId: estates, role: 'agent', orgType: DEMO_ORGS.estates.type })
  const { deal } = await createDeal(ctx, { type: 'sale', emirate: 'Dubai', community: 'Demo Doors Heights', unit: '265', tenure: 'freehold', priceAed: 1_265_000 })
  const buyer = 'Demo Doors Buyer'
  await addParty(ctx, { dealId: deal.id, side: 'buyer', kind: 'individual', displayName: buyer, residenceCountry: 'AE', nationalityCountry: 'AE' })

  const fixtures: DoorsFixtures = { orgName: DEMO_ORGS.estates.name, owner: 'Demo Doors Owner', agent: 'Demo Doors Agent', dealId: deal.id, buyer }
  fs.writeFileSync(path.join(dir, 'doors-fixtures.json'), JSON.stringify(fixtures, null, 2), 'utf8')
  console.log('Doors fixtures written')
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error)
  process.exit(1)
})
