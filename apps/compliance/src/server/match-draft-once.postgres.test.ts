/**
 * Two identical match calls sent at once make one report draft (writes pass,
 * 11 December 2026). Each call appended its own match decision and its own
 * draft. Now the draft carries the key of the call it was made for (core
 * matchDraftTriggerKey), recordMatchDecision reuses the draft a key already
 * has, the database keeps one report per key (reports_one_per_trigger,
 * supabase/migrations/20261211121500_every_decider_write.sql), and the match
 * decision's decider lock puts the two calls in order, so the second reads
 * the first's draft.
 *
 * On the local store (the app's own transactions), on PGlite with every
 * migration and, when IDENTLAYER_TEST_DATABASE_URL names a throwaway
 * Postgres server, on that server, where the two calls run on separate
 * connections at once. Stores bound to the officer, as in supabase mode, with
 * one database transaction per use case (getSupabaseSystemOptions).
 */
import { DEMO_LIST_ENTRIES, type Caller, type ReportRow } from '@identlayer/core'
import { createServerTestDatabase, createTestDatabase, type TestDatabase } from '@identlayer/db/testing'
import { afterEach, describe, expect, it } from 'vitest'
import { callerOf, seededHarness } from '../test/harness'
import { readEntry } from '../test/entry-read'
import { boundCaller, boundWorld } from './auth/bound-fixture'
import { addParty, createDeal, matchesForOfficer, recordMatchDecision, runScreening, type Ctx } from './usecases'

const LISTED = DEMO_LIST_ENTRIES[0]?.names[0] ?? 'Khalid bin Demo Al Rashid'

/** A party on a deal whose screening found a possible match, and the call's input as the officer read it. */
async function waitingMatch(agent: Ctx, officer: Ctx) {
  const { deal } = await createDeal(agent, { type: 'sale', emirate: 'Dubai', community: 'Demo Once Court', unit: '3', tenure: 'freehold', priceAed: 1_500_000, permitOrTitleReference: 'DEMO-PERMIT-ONCE' })
  const { party } = await addParty(agent, { dealId: deal.id, side: 'buyer', kind: 'individual', displayName: LISTED, residenceCountry: 'AE', nationalityCountry: 'AE' })
  await runScreening(officer, { partyId: party.id })
  const match = (await matchesForOfficer(officer)).waiting.find((item) => item.partyId === party.id)
  if (match === undefined) throw new Error('The screening found no possible match for the listed demo name')
  const call = await readEntry(officer, { partyId: party.id, listEntryReference: match.listEntryReference, decision: 'partial' as const, reason: 'Demo: the same call sent twice at once.', dealId: deal.id })
  return { partyId: party.id, call }
}

async function sameCallTwice(officer: Ctx, call: Parameters<typeof recordMatchDecision>[1], reports: () => Promise<ReportRow[]>) {
  const before = (await reports()).length
  const [first, second] = await Promise.all([recordMatchDecision(officer, call), recordMatchDecision(officer, call)])
  /* Both calls are on record (append-only, a call made twice is two rows); one draft for the trigger. */
  expect(first.matchDecision.id).not.toBe(second.matchDecision.id)
  expect(first.reportIds.length).toBeGreaterThan(0)
  expect([...second.reportIds].sort()).toEqual([...first.reportIds].sort())
  const after = await reports()
  expect(after.length - before).toBe(first.reportIds.length)
  for (const report of after.filter((row) => first.reportIds.includes(row.id))) expect(report.triggerKey).toMatch(/^match:[0-9a-f]{64}$/)
  /* The same call again later keeps the same draft. */
  const third = await recordMatchDecision(officer, call)
  expect([...third.reportIds].sort()).toEqual([...first.reportIds].sort())
  expect((await reports()).length).toBe(after.length)
}

describe('two identical match calls at once make one draft (local store)', () => {
  it('reuses the draft the first call made', async () => {
    const h = await seededHarness()
    const agent = h.as('agent')
    const officer = h.as('officer')
    const { partyId, call } = await waitingMatch(agent, officer)
    const reader: Caller = callerOf('user-demo-officer')
    await sameCallTwice(officer, call, async () => (await h.host.store.reports.list(reader, reader.orgId)).filter((row) => row.partyId === partyId))
  })
})

const ORG = '8b9cadbe-cfd0-4e12-a354-6e7f8091a2b3'
const person = (n: number) => `9cadbecf-d0e1-4f23-b465-${String(n).padStart(12, '0')}`
const OFFICER = boundCaller(person(1), ORG, 'officer')
const AGENT = boundCaller(person(2), ORG, 'agent')
const OWNER = boundCaller(person(3), ORG, 'owner')

function suite(name: string, open: () => Promise<TestDatabase>) {
  describe(name, () => {
    let db: TestDatabase | null = null
    afterEach(async () => {
      await db?.close()
      db = null
    })

    it('reuses the draft the first call made, and the database holds one report per trigger', async () => {
      db = await open()
      const world = await boundWorld(db, [{ id: ORG, slug: 'once-realty', pack: 'ae.real_estate', officer: OFFICER.userId }], [OFFICER, AGENT, OWNER], { atomically: true })
      const officer = world.as(OFFICER)
      const { partyId, call } = await waitingMatch(world.as(AGENT), officer)
      await sameCallTwice(officer, call, async () => (await world.bare.reports.list(OFFICER, ORG)).filter((row) => row.partyId === partyId))
    }, 240_000)
  })
}

suite('two identical match calls at once make one draft (PGlite)', createTestDatabase)

const serverUrl = process.env['IDENTLAYER_TEST_DATABASE_URL']
if (serverUrl !== undefined && serverUrl.length > 0) {
  suite('two identical match calls at once make one draft (Postgres server)', () => createServerTestDatabase(serverUrl))
}
