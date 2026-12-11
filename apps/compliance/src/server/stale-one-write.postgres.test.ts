/**
 * Review of the shares leftovers pass (11 December 2026): the stale event and
 * the officer's new rating are one write on the Postgres store too, not only
 * in the local harness (ratings-stale-compat.test.ts). The stale event is the
 * system's write (SystemPort.recordStaleRating, the server's connection) and
 * the rating is the officer's (the store bound to them); both must join the
 * one open transaction (atomically in packages/db). A rating that fails after
 * the stale event leaves neither; an event written under the ratings pass's
 * key is not written again by the officer's assessment.
 *
 * On PGlite with every migration, and on a throwaway Postgres server when
 * IDENTLAYER_TEST_DATABASE_URL names one. The database stamps events with its
 * own clock, so nothing here depends on a fixed date.
 */
import { aeHighRiskCountryList, countryListStamp, type CountryListStamp } from '@identlayer/core'
import { createServerTestDatabase, createTestDatabase, type TestDatabase } from '@identlayer/db/testing'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { boundCaller, boundWorld } from './auth/bound-fixture'
import { STALE_RATING_EVENT } from './system'
import { addParty, assessPartyRisk, createDeal, storeCaller, type Ctx } from './usecases'
import { legacyStaleRatingKey, STALE_RATING_ACTOR } from './usecases/_countries'

const CURRENT = countryListStamp(aeHighRiskCountryList()) as CountryListStamp
const EARLIER: CountryListStamp = { ...CURRENT, asOf: '2026-02-13' }

const ORG = '9c8b7a6d-5e4f-4a3b-9c2d-1e0f9a8b7c6d'
const person = (n: number) => `ad9c8b7a-6e5f-4b4c-8d3e-${String(n).padStart(12, '0')}`
const OFFICER = boundCaller(person(1), ORG, 'officer')
const AGENT = boundCaller(person(2), ORG, 'agent')

async function buyer(agent: Ctx, name: string): Promise<string> {
  const { deal } = await createDeal(agent, { type: 'sale', emirate: 'Dubai', community: 'Demo One Write Court', unit: name.length.toString(), tenure: 'freehold', priceAed: 1_100_000, permitOrTitleReference: `DEMO-PERMIT-ONE-WRITE-${name.length}` })
  const { party } = await addParty(agent, { dealId: deal.id, side: 'buyer', kind: 'individual', displayName: name, residenceCountry: 'AE', nationalityCountry: 'AE' })
  return party.id
}

async function stored(officer: Ctx, partyId: string, countryList: CountryListStamp | undefined) {
  return officer.store.riskAssessments.append(officer.orgId, { subjectType: 'party', subjectId: partyId, score: 20, rating: 'low', factors: [], engineVersion: '0.1.0', packVersion: 'demo', ...(countryList !== undefined ? { countryList } : {}) })
}

const staleEvents = async (officer: Ctx, partyId: string) => (await officer.store.events.list(storeCaller(officer), officer.orgId, { subjectId: partyId })).filter((event) => event.kind === STALE_RATING_EVENT)

function suite(name: string, open: () => Promise<TestDatabase>) {
  describe(name, () => {
    let db: TestDatabase | null = null
    afterEach(async () => {
      vi.restoreAllMocks()
      await db?.close()
      db = null
    })

    it('a new rating that fails after its stale event leaves neither; one that works writes both', async () => {
      db = await open()
      const world = await boundWorld(db, [{ id: ORG, slug: 'one-write-realty', pack: 'ae.real_estate', officer: OFFICER.userId }], [OFFICER, AGENT], { atomically: true })
      const officer = world.as(OFFICER)
      const partyId = await buyer(world.as(AGENT), 'Demo Buyer One Write Postgres')
      await stored(officer, partyId, EARLIER)
      const before = (await officer.store.riskAssessments.list(ORG, { subjectId: partyId })).length

      vi.spyOn(officer.store.parties, 'update').mockRejectedValueOnce(new Error('Demo failure after the rating row'))
      await expect(assessPartyRisk(officer, { partyId })).rejects.toThrow('Demo failure after the rating row')
      expect(await staleEvents(officer, partyId)).toEqual([])
      expect(await officer.store.riskAssessments.list(ORG, { subjectId: partyId })).toHaveLength(before)

      await assessPartyRisk(officer, { partyId })
      expect(await staleEvents(officer, partyId)).toHaveLength(1)
      expect(await officer.store.riskAssessments.list(ORG, { subjectId: partyId })).toHaveLength(before + 1)
      expect((await officer.store.events.verify(ORG)).ok).toBe(true)
    }, 240_000)

    it('an event under the ratings pass key is not written again by the officer’s assessment', async () => {
      db = await open()
      const world = await boundWorld(db, [{ id: ORG, slug: 'one-write-realty', pack: 'ae.real_estate', officer: OFFICER.userId }], [OFFICER, AGENT], { atomically: true })
      const officer = world.as(OFFICER)
      const partyId = await buyer(world.as(AGENT), 'Demo Buyer Old Key Postgres')
      const row = await stored(officer, partyId, undefined)
      const legacy = legacyStaleRatingKey({ row, reason: 'assessed_without_country_list' })
      await officer.system.recordStaleRating(ORG, { subjectType: 'party', subjectId: partyId, actor: STALE_RATING_ACTOR, summary: 'Rating needs a new assessment: stored before the country list was read', payloadHash: legacy, at: new Date().toISOString() })
      await assessPartyRisk(officer, { partyId })
      expect((await staleEvents(officer, partyId)).map((event) => event.payloadHash)).toEqual([legacy])
    }, 240_000)
  })
}

suite('the stale event and the new rating, one write (PGlite)', createTestDatabase)

const serverUrl = process.env['IDENTLAYER_TEST_DATABASE_URL']
if (serverUrl !== undefined && serverUrl.length > 0) {
  suite('the stale event and the new rating, one write (Postgres server)', () => createServerTestDatabase(serverUrl))
}
