/**
 * Stale pass (11 December 2026): the stale rating event is keyed by the
 * rating and the version of the list it went stale against. Keyed by the
 * rating and reason alone (the ratings pass), a rating that went stale a
 * second time for the same reason, when the list moved again, got no second
 * event. Here the list the app reads (core `aeHighRiskCountryList`, through
 * `_countries.ts`) is moved twice on a running record.
 */
import { aeHighRiskCountryList, countryListStamp, hashCanonical, type CountryList, type CountryListStamp, type EventRecord } from '@identlayer/core'
import { describe, expect, it, vi } from 'vitest'
import { seededHarness, TEST_BASE_URL, type Harness } from '../test/harness'
import { STALE_RATING_EVENT } from './system'
import { createMemoryJobLedger } from './jobs/ledger'
import { createMemoryListSnapshots, PURGE_OFF, runJob } from './jobs/run'
import { addParty, queueForOfficer, storeCaller, type Ctx } from './usecases'

const listNow = vi.hoisted(() => ({ list: null as CountryList | null }))

vi.mock('@identlayer/core', async (importOriginal) => {
  const core = await importOriginal<typeof import('@identlayer/core')>()
  return { ...core, aeHighRiskCountryList: () => listNow.list ?? core.aeHighRiskCountryList() }
})

/** The list as published now, and two later versions of it (only the date moves: the countries are the same). */
const PUBLISHED = aeHighRiskCountryList()
const SECOND: CountryList = { ...PUBLISHED, asOf: '2026-12-01' }
const THIRD: CountryList = { ...PUBLISHED, asOf: '2027-03-01' }
const stampOf = (list: CountryList) => countryListStamp(list) as CountryListStamp

async function ratingsJob(h: Harness) {
  return runJob('ratings', { store: h.host.store, gateways: h.gateways, system: h.system, baseUrl: TEST_BASE_URL, now: h.now, ledger: createMemoryJobLedger(), purge: PURGE_OFF, listSources: [], listSnapshots: createMemoryListSnapshots() })
}

async function staleEvents(ctx: Ctx, subjectId: string): Promise<EventRecord[]> {
  return (await ctx.store.events.list(storeCaller(ctx), ctx.orgId, { kind: STALE_RATING_EVENT, subjectId })) as EventRecord[]
}

async function ratedBuyer(h: Harness, name: string, countryList: CountryListStamp | undefined) {
  const officer = h.as('officer')
  const { party } = await addParty(h.as('agent'), { dealId: h.seed.deals.highRisk, side: 'buyer', kind: 'individual', displayName: name, residenceCountry: 'AE', nationalityCountry: 'AE' })
  const row = await officer.store.riskAssessments.append(officer.orgId, { subjectType: 'party', subjectId: party.id, score: 20, rating: 'low', factors: [], engineVersion: '0.1.0', packVersion: 'demo', ...(countryList !== undefined ? { countryList } : {}) })
  return { partyId: party.id, row }
}

describe('a rating that goes stale twice for the same reason gets two events', () => {
  it('country list changed, then changed again: one event per list version, never two for one', async () => {
    listNow.list = null
    const h = await seededHarness()
    const officer = h.as('officer')
    const { partyId, row } = await ratedBuyer(h, 'Demo Buyer Twice Stale', stampOf(PUBLISHED))
    await ratingsJob(h)
    expect(await staleEvents(officer, partyId)).toEqual([])

    listNow.list = SECOND
    expect((await queueForOfficer(officer)).find((item) => item.kind === 'reassessment_needed' && item.partyId === partyId)).toMatchObject({ reason: 'country_list_changed' })
    await ratingsJob(h)
    await ratingsJob(h)
    expect(await staleEvents(officer, partyId)).toHaveLength(1)

    listNow.list = THIRD
    await ratingsJob(h)
    await ratingsJob(h)
    const events = await staleEvents(officer, partyId)
    expect(events).toHaveLength(2)
    expect(events.map((event) => event.payloadHash)).toEqual([
      hashCanonical({ riskAssessmentId: row.id, reason: 'country_list_changed', listVersion: hashCanonical(stampOf(SECOND)) }),
      hashCanonical({ riskAssessmentId: row.id, reason: 'country_list_changed', listVersion: hashCanonical(stampOf(THIRD)) }),
    ])
    expect(events.every((event) => event.summary === 'Rating needs a new assessment: the country list changed' && event.officerOnly === true)).toBe(true)
    listNow.list = null
  })

  it('assessed without a list, then the list moves: a second event for the same reason', async () => {
    listNow.list = null
    const h = await seededHarness()
    const officer = h.as('officer')
    const { partyId } = await ratedBuyer(h, 'Demo Buyer No List Twice', undefined)
    await ratingsJob(h)
    expect(await staleEvents(officer, partyId)).toHaveLength(1)
    listNow.list = SECOND
    await ratingsJob(h)
    const events = await staleEvents(officer, partyId)
    expect(events).toHaveLength(2)
    expect(events.every((event) => event.summary === 'Rating needs a new assessment: stored before the country list was read')).toBe(true)
    /* Back on a version already recorded: nothing new. */
    listNow.list = null
    await ratingsJob(h)
    expect(await staleEvents(officer, partyId)).toHaveLength(2)
  })
})
