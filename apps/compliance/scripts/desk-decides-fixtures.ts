/**
 * Adds what e2e/desk-decides.spec.ts needs to a freshly seeded local store
 * (desk pass, 11 December 2026), after scripts/dealer-match-fixtures.ts:
 *
 *  - the desk's managed officer (Fatima Demo) is named as the desk officer of
 *    the demo dealer (Demo Gold and Gems, ae.dpms) and the demo corporate
 *    services provider (ae.csp), by the platform team as on /admin/desks;
 *  - the dealer's owner uploads the supervisor's approval of Fatima Demo as
 *    the dealer's compliance officer (recordDeskOfficerApproval, outsourced),
 *    and the platform team accepts it (reviewOfficerApproval), so the desk
 *    officer may decide for the dealer. The dealer's earlier approval of its
 *    own officer stays on record.
 *
 * The demo dealer has no owner persona, so this adds one owner, by id only
 * (user-demo-dealer-owner-fixture), written to the store as the seed writes
 * members. Writes `desk-decides-fixtures.json` to the data
 * directory. Local mode only. Everything it creates is fake. Kept out of the
 * seed so the demo's counts do not move.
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
import { assignDeskOfficer, recordDeskOfficerApproval, reviewOfficerApproval } from '../src/server/usecases'

export interface DeskDecidesFixtures {
  dealer: { orgName: string; customerId: string; customerName: string; listEntryReference: string; submissionId: string }
  csp: { orgName: string }
}

const MANAGED = 'user-demo-managed-officer'
const OWNER = 'user-demo-dealer-owner-fixture'
/* The smallest PDF header and end marker: what the upload checks by its first bytes. */
const PDF = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34, 0x0a, 0x25, 0x25, 0x45, 0x4f, 0x46])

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

  await host.store.memberships.insert(DEMO_ORGS.dealer.id, { userId: OWNER, role: 'owner', mfaRequired: true })
  const owner = buildUserCtx(base(), { userId: OWNER, orgId: DEMO_ORGS.dealer.id, role: 'owner', orgType: DEMO_ORGS.dealer.type })
  const { submissionId } = await recordDeskOfficerApproval(owner, { contentType: 'application/pdf', bytes: PDF, supervisorReference: 'DEMO-MOET-0282' })
  await reviewOfficerApproval(asAdmin, { orgId: DEMO_ORGS.dealer.id, submissionId, outcome: 'approved' })

  const orgName = async (id: string): Promise<string> => (await host.store.organisations.get(id))?.name ?? ''
  const fixtures: DeskDecidesFixtures = {
    dealer: { orgName: await orgName(DEMO_ORGS.dealer.id), customerId: matches.customer.customerId, customerName: matches.customer.customerName, listEntryReference: matches.listEntryReference, submissionId },
    csp: { orgName: await orgName(DEMO_ORGS.csp.id) },
  }
  fs.writeFileSync(path.join(dir, 'desk-decides-fixtures.json'), JSON.stringify(fixtures, null, 2), 'utf8')
  console.log('Desk decides fixtures written.')
}

main().catch((error: unknown) => {
  console.error(error)
  process.exit(1)
})
