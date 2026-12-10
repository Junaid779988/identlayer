/**
 * Adds what e2e/dense-lists.spec.ts needs to a freshly seeded local store:
 * the auditors' one demo engagement handed from their staff member (Dana
 * Demo) to their officer, so the staff list is empty and its empty state,
 * with "Open an engagement", can be seen in a browser (lists pass). Every
 * other demo provider staff member has an engagement. Run after seed:reset
 * and before the server starts, against the same IDENTLAYER_DATA_DIR. Local
 * mode only. Kept out of the seed so the demo's counts, which other tests
 * rely on, do not move.
 */
import { dataDir, dataMode } from '../src/server/env'
import { localStorePath } from '../src/server/local-data'
import { createLocalHost } from '../src/server/local-host'
import { DEMO_ORGS, PERSONAS } from '../src/server/personas'

async function main(): Promise<void> {
  if (dataMode() !== 'local') throw new Error('The lists fixtures only exist in local mode.')
  const host = await createLocalHost({ path: localStorePath(dataDir()) })
  const staff = PERSONAS.find((persona) => persona.id === 'auditors-staff')
  const officer = PERSONAS.find((persona) => persona.id === 'auditors-officer')
  if (staff === undefined || officer === undefined) throw new Error('The demo auditors are missing')
  const theirs = await host.store.deals.list(DEMO_ORGS.auditors.id, { agentUserId: staff.userId })
  if (theirs.length === 0) throw new Error('Seed the store first (seed:reset).')
  for (const deal of theirs) await host.store.deals.update(DEMO_ORGS.auditors.id, deal.id, { agentUserId: officer.userId })
  console.log(`Lists fixtures written: ${theirs.length} engagement moved`)
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error)
  process.exit(1)
})
