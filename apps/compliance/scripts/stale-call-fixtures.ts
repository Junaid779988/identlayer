/**
 * Test only (checks pass, 11 December 2026; e2e/stale-call.spec.ts): the
 * change of a list entry that lands while a match review is open. Run by
 * scripts/restartable-server.mjs between stopping and starting the server,
 * after scripts/dealer-match-fixtures.ts set up the demo dealer customer's
 * possible match on DEMO-LIST-ENTRY-0042.
 *
 * Each run writes a later screening on the same list in which the same
 * entry has another entry hash and an amended name ("Demo Shared Entry,
 * amended 1", then 2), as scripts/call-standing-fixtures.ts does, and counts
 * the runs in `stale-call-fixtures.json`. Local mode only. Everything it
 * writes is fake.
 */
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import type { CandidateMatch } from '@identlayer/core'
import { dataDir, dataMode } from '../src/server/env'
import { localStorePath } from '../src/server/local-data'
import { createLocalHost } from '../src/server/local-host'
import { DEMO_ORGS } from '../src/server/personas'

export interface StaleCallFixtures {
  runs: number
  partyId: string
  listEntryReference: string
  matchedEntryName: string
}

async function main(): Promise<void> {
  if (dataMode() !== 'local') throw new Error('The stale call fixtures only exist in local mode.')
  const dir = dataDir()
  const dealer = JSON.parse(fs.readFileSync(path.join(dir, 'dealer-match-fixtures.json'), 'utf8')) as { listEntryReference: string; customer: { customerId: string } }
  const file = path.join(dir, 'stale-call-fixtures.json')
  const runs = (fs.existsSync(file) ? (JSON.parse(fs.readFileSync(file, 'utf8')) as StaleCallFixtures).runs : 0) + 1
  const host = await createLocalHost({ path: localStorePath(dir) })
  const org = DEMO_ORGS.dealer.id
  const partyId = dealer.customer.customerId
  const reference = dealer.listEntryReference
  const screenings = await host.store.screenings.list(org, { partyId })
  const earlier = screenings.flatMap((row) => row.matches.filter((match) => match.listEntryRef === reference).map((match) => ({ row, match }))).at(-1)
  if (earlier === undefined) throw new Error(`No screening holds ${reference}`)
  const version = createHash('sha256').update(`demo-stale-version-${runs}`).digest('hex')
  const entry = createHash('sha256').update(`demo-stale-entry-${runs}`).digest('hex')
  const matchedEntryName = `Demo Shared Entry, amended ${runs}`
  const match: CandidateMatch = { ...earlier.match, listVersionHash: version, listEntryHash: entry, matchedEntryName }
  await host.store.screenings.insert(org, { partyId, listId: earlier.row.listId, listVersionHash: version, result: 'possible_match', matches: [match] })
  const fixtures: StaleCallFixtures = { runs, partyId, listEntryReference: reference, matchedEntryName }
  fs.writeFileSync(file, JSON.stringify(fixtures, null, 2), 'utf8')
  console.log(`Stale call fixture ${runs} written.`)
}

main().catch((error: unknown) => {
  console.error(error)
  process.exit(1)
})
