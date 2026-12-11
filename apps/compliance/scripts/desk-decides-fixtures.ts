/**
 * Adds what e2e/desk-decides.spec.ts needs to a freshly seeded local store
 * (desk pass, 11 December 2026), after scripts/dealer-match-fixtures.ts:
 * the desk's managed officer (Fatima Demo) is named as the desk officer of
 * the demo dealer (Demo Gold and Gems, ae.dpms) and the demo corporate
 * services provider (ae.csp), by the platform team as on /admin/desks.
 *
 * Since the leftovers pass (11 December 2026) the dealer's owner persona
 * (dealer-owner, Mansour Demo) uploads the supervisor's approval of Fatima
 * Demo on the team page, and the platform team accepts it on /admin, in the
 * browser: the spec drives both. Before, this script added an owner by id
 * and recorded both through the use-cases. Writes `desk-decides-fixtures.json`
 * to the data directory. Local mode only. Everything it creates is fake.
 */
import fs from 'node:fs'
import path from 'node:path'
import { buildUserCtx } from '../src/server/ctx-factory'
import { baseUrl, dataDir, dataMode } from '../src/server/env'
import { createLocalGateways } from '../src/server/gateways'
import { localStorePath } from '../src/server/local-data'
import { createLocalHost } from '../src/server/local-host'
import { DEMO_ORGS, PERSONAS } from '../src/server/personas'
import { createSystemPort } from '../src/server/system'
import { assignDeskOfficer } from '../src/server/usecases'

export interface DeskDecidesFixtures {
  dealer: { orgName: string; customerId: string; customerName: string; listEntryReference: string; saleId: string; officerName: string }
  csp: { orgName: string }
}

const MANAGED = 'user-demo-managed-officer'

async function main(): Promise<void> {
  if (dataMode() !== 'local') throw new Error('The desk decides fixtures only exist in local mode.')
  const dir = dataDir()
  const host = await createLocalHost({ path: localStorePath(dir) })
  if ((await host.store.organisations.list()).length === 0) throw new Error('Seed the store first (seed:reset).')
  const matches = JSON.parse(fs.readFileSync(path.join(dir, 'dealer-match-fixtures.json'), 'utf8')) as { listEntryReference: string; customer: { customerId: string; customerName: string } }
  const gateways = createLocalGateways(dir)
  const system = createSystemPort(host.store)
  const base = () => ({ store: host.store, gateways, baseUrl: baseUrl(), now: new Date(), system })
  const admin = PERSONAS.find((item) => item.id === 'platform-admin')
  if (admin === undefined) throw new Error('The demo platform admin is missing')
  const asAdmin = buildUserCtx(base(), { userId: admin.userId, orgId: admin.orgId, role: admin.role, orgType: DEMO_ORGS.platform.type })

  for (const client of [DEMO_ORGS.dealer, DEMO_ORGS.csp]) {
    await assignDeskOfficer(asAdmin, { managedOrgId: DEMO_ORGS.desk.id, clientOrgId: client.id, userId: MANAGED, assignment: 'named', reason: 'Demo: desk decides browser test' })
  }

  const seed = JSON.parse(fs.readFileSync(path.join(dir, 'seed.json'), 'utf8')) as { dealer: Record<string, string> }
  const saleId = seed.dealer['saleEntityWire']
  if (saleId === undefined) throw new Error('The seed has no dealer wire sale')
  const officerName = PERSONAS.find((item) => item.id === 'dealer-officer')?.displayName ?? ''

  const orgName = async (id: string): Promise<string> => (await host.store.organisations.get(id))?.name ?? ''
  const fixtures: DeskDecidesFixtures = {
    dealer: { orgName: await orgName(DEMO_ORGS.dealer.id), customerId: matches.customer.customerId, customerName: matches.customer.customerName, listEntryReference: matches.listEntryReference, saleId, officerName },
    csp: { orgName: await orgName(DEMO_ORGS.csp.id) },
  }
  fs.writeFileSync(path.join(dir, 'desk-decides-fixtures.json'), JSON.stringify(fixtures, null, 2), 'utf8')
  console.log('Desk decides fixtures written.')
}

main().catch((error: unknown) => {
  console.error(error)
  process.exit(1)
})
