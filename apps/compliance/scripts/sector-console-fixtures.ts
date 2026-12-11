/**
 * Adds what e2e/sector-officers.spec.ts needs to a freshly seeded local store
 * (sector pass, 10 December 2026): one possible match on the client of each
 * demo provider engagement (Demo Corporate Services, ae.csp, and Demo Audit
 * and Accounting, ae.auditors), so a provider officer has a match list, a
 * match review and a party page with a match on it. The screening rows are
 * written straight to the store, as scripts/dealer-match-fixtures.ts does,
 * since the demo lists hold no entry near these names. Writes
 * `sector-console-fixtures.json` to the data directory. Local mode only.
 * Everything it creates is fake. Run it after dealer-match-fixtures.ts for
 * the dealer's rows.
 *
 * Kept out of the seed so the demo's counts, which other tests rely on, do not move.
 */
import fs from 'node:fs'
import path from 'node:path'
import type { CandidateMatch } from '@identlayer/core'
import { dataDir, dataMode } from '../src/server/env'
import { localStorePath } from '../src/server/local-data'
import { createLocalHost } from '../src/server/local-host'

export interface SectorConsoleFixtures {
  listEntryReference: string
  csp: { engagementId: string; clientPartyId: string; clientName: string }
  auditors: { engagementId: string; clientPartyId: string; clientName: string }
}

export const SECTOR_MATCH_REFERENCE = 'DEMO-LIST-ENTRY-0077'

async function main(): Promise<void> {
  if (dataMode() !== 'local') throw new Error('The sector console fixtures only exist in local mode.')
  const dir = dataDir()
  const host = await createLocalHost({ path: localStorePath(dir) })
  if ((await host.store.organisations.list()).length === 0) throw new Error('Seed the store first (seed:reset).')
  const seed = JSON.parse(fs.readFileSync(path.join(dir, 'seed.json'), 'utf8')) as {
    engagements: Record<'csp' | 'auditors', { orgId: string; engagementId: string; clientPartyId: string }>
  }

  const screened = async (org: string, partyId: string): Promise<string> => {
    const name = (await host.store.parties.get(org, partyId))?.displayName ?? ''
    const match: CandidateMatch = {
      partyId,
      listId: 'demo-list',
      listVersionHash: 'e'.repeat(64),
      listEntryRef: SECTOR_MATCH_REFERENCE,
      listEntryHash: 'f'.repeat(64),
      score: 0.82,
      nameScore: 0.82,
      band: 'possible',
      matchedPartyName: name,
      matchedEntryName: 'Demo Provider Entry',
      reasons: [],
    }
    await host.store.screenings.insert(org, { partyId, listId: 'demo-list', listVersionHash: 'e'.repeat(64), result: 'possible_match', matches: [match] })
    return name
  }

  const fixtures: SectorConsoleFixtures = { listEntryReference: SECTOR_MATCH_REFERENCE, csp: { engagementId: '', clientPartyId: '', clientName: '' }, auditors: { engagementId: '', clientPartyId: '', clientName: '' } }
  for (const key of ['csp', 'auditors'] as const) {
    const entry = seed.engagements[key]
    fixtures[key] = { engagementId: entry.engagementId, clientPartyId: entry.clientPartyId, clientName: await screened(entry.orgId, entry.clientPartyId) }
  }
  fs.writeFileSync(path.join(dir, 'sector-console-fixtures.json'), JSON.stringify(fixtures, null, 2), 'utf8')
  console.log('Sector console fixtures written')
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error)
  process.exit(1)
})
