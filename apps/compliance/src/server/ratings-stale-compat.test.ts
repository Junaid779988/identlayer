/**
 * Shares leftovers pass (11 December 2026), on the stale rating event.
 *
 * 1. The officer's new rating and the stale event about the rating it
 *    replaces are one write (ctx.system.atomically): a new rating that fails
 *    leaves no stale event alone on the record, and a stale event that fails
 *    leaves no new rating. Before, they were two writes.
 * 2. An event written under the ratings pass's key (`{ riskAssessmentId,
 *    reason }`, no list version) counts as the same stale rating for the list
 *    it was written against, so the daily job does not write it a second time
 *    under the stale pass's key; once the list moves, a new event is due as
 *    for any rating.
 */
import { aeHighRiskCountryList, BRA_DIMENSION_IDS, countryListStamp, emptyBra, hashCanonical, type BraContent, type CountryList, type CountryListStamp, type EventRecord } from '@identlayer/core'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { seededHarness, TEST_BASE_URL, type Harness } from '../test/harness'
import { STALE_RATING_EVENT } from './system'
import { createMemoryJobLedger } from './jobs/ledger'
import { createMemoryListSnapshots, PURGE_OFF, runJob } from './jobs/run'
import { addParty, assessDealerRisk, assessPartyRisk, openSupplierFile, saveBusinessRiskDraft, signOffBusinessRisk, storeCaller, type Ctx } from './usecases'
import { LEGACY_STALE_KEY_LIST_VERSION, legacyStaleRatingKey, STALE_RATING_ACTOR } from './usecases/_countries'

const listNow = vi.hoisted(() => ({ list: null as CountryList | null }))

vi.mock('@identlayer/core', async (importOriginal) => {
  const core = await importOriginal<typeof import('@identlayer/core')>()
  return { ...core, aeHighRiskCountryList: () => listNow.list ?? core.aeHighRiskCountryList() }
})

const PUBLISHED = aeHighRiskCountryList()
const CURRENT = countryListStamp(PUBLISHED) as CountryListStamp
const EARLIER: CountryListStamp = { ...CURRENT, asOf: '2026-02-13' }
const LATER: CountryList = { ...PUBLISHED, asOf: '2026-12-01' }

afterEach(() => {
  listNow.list = null
  vi.restoreAllMocks()
})

async function ratingsJob(h: Harness) {
  return runJob('ratings', { store: h.host.store, gateways: h.gateways, system: h.system, baseUrl: TEST_BASE_URL, now: h.now, ledger: createMemoryJobLedger(), purge: PURGE_OFF, listSources: [], listSnapshots: createMemoryListSnapshots() })
}

async function staleEvents(ctx: Ctx, subjectId: string): Promise<EventRecord[]> {
  return (await ctx.store.events.list(storeCaller(ctx), ctx.orgId, { kind: STALE_RATING_EVENT, subjectId })) as EventRecord[]
}

async function buyer(h: Harness, name: string): Promise<string> {
  const { party } = await addParty(h.as('agent'), { dealId: h.seed.deals.highRisk, side: 'buyer', kind: 'individual', displayName: name, residenceCountry: 'AE', nationalityCountry: 'AE' })
  return party.id
}

async function storedRating(officer: Ctx, partyId: string, countryList: CountryListStamp | undefined) {
  return officer.store.riskAssessments.append(officer.orgId, { subjectType: 'party', subjectId: partyId, score: 20, rating: 'low', factors: [], engineVersion: '0.1.0', packVersion: 'demo', ...(countryList !== undefined ? { countryList } : {}) })
}

describe('the legacy key and the list it was written against', () => {
  it('is the version of the 19 June 2026 circular, the only list the code has carried since the country pass', () => {
    /* When the list in code changes, this stays the old list's version: the test then checks only that the two differ. */
    if (PUBLISHED.asOf === '2026-06-19') expect(LEGACY_STALE_KEY_LIST_VERSION).toBe(hashCanonical(CURRENT))
    else expect(LEGACY_STALE_KEY_LIST_VERSION).not.toBe(hashCanonical(CURRENT))
    expect(CURRENT.sourceName).toBe('MoET circular MoET/AML/002/2026')
  })
})

describe('an event written under the ratings pass key is not written again', () => {
  it('the job writes nothing for a rating already on record under the old key, and writes one once the list moves', async () => {
    const h = await seededHarness()
    const officer = h.as('officer')
    const partyId = await buyer(h, 'Demo Buyer Old Key')
    const row = await storedRating(officer, partyId, EARLIER)
    /* As the ratings pass wrote it (round 24): the rating and the reason only. */
    const legacy = hashCanonical({ riskAssessmentId: row.id, reason: 'country_list_changed' })
    expect(legacyStaleRatingKey({ row, reason: 'country_list_changed' })).toBe(legacy)
    expect(await h.system.recordStaleRating(officer.orgId, { subjectType: 'party', subjectId: partyId, actor: STALE_RATING_ACTOR, summary: 'Rating needs a new assessment: the country list changed', payloadHash: legacy, at: h.now.toISOString() })).toBe('recorded')

    await ratingsJob(h)
    await ratingsJob(h)
    expect((await staleEvents(officer, partyId)).map((event) => event.payloadHash)).toEqual([legacy])

    /* The list moves on: the old key was written against another version, so a new event is due. */
    listNow.list = LATER
    await ratingsJob(h)
    await ratingsJob(h)
    const events = await staleEvents(officer, partyId)
    expect(events.map((event) => event.payloadHash)).toEqual([legacy, hashCanonical({ riskAssessmentId: row.id, reason: 'country_list_changed', listVersion: hashCanonical(countryListStamp(LATER)) })])
  })

  it('the officer’s new assessment writes nothing either for a rating already on record under the old key', async () => {
    const h = await seededHarness()
    const officer = h.as('officer')
    const partyId = await buyer(h, 'Demo Buyer Old Key Reassessed')
    const row = await storedRating(officer, partyId, undefined)
    const legacy = legacyStaleRatingKey({ row, reason: 'assessed_without_country_list' })
    await h.system.recordStaleRating(officer.orgId, { subjectType: 'party', subjectId: partyId, actor: STALE_RATING_ACTOR, summary: 'Rating needs a new assessment: stored before the country list was read', payloadHash: legacy, at: h.now.toISOString() })
    await assessPartyRisk(officer, { partyId })
    expect((await staleEvents(officer, partyId)).map((event) => event.payloadHash)).toEqual([legacy])
  })
})

describe('the stale event and the officer’s new rating are one write', () => {
  it('a new rating that fails leaves no stale event; one that works writes both', async () => {
    const h = await seededHarness()
    const officer = h.as('officer')
    const partyId = await buyer(h, 'Demo Buyer One Write')
    await storedRating(officer, partyId, EARLIER)
    const before = (await officer.store.riskAssessments.list(officer.orgId, { subjectType: 'party', subjectId: partyId })).length

    vi.spyOn(officer.store.parties, 'update').mockRejectedValueOnce(new Error('Demo failure after the rating row'))
    await expect(assessPartyRisk(officer, { partyId })).rejects.toThrow('Demo failure after the rating row')
    expect(await staleEvents(officer, partyId)).toEqual([])
    expect(await officer.store.riskAssessments.list(officer.orgId, { subjectType: 'party', subjectId: partyId })).toHaveLength(before)

    await assessPartyRisk(officer, { partyId })
    expect(await staleEvents(officer, partyId)).toHaveLength(1)
    expect(await officer.store.riskAssessments.list(officer.orgId, { subjectType: 'party', subjectId: partyId })).toHaveLength(before + 1)
  })

  it('a stale event that fails leaves no new rating', async () => {
    const h = await seededHarness()
    const officer = h.as('officer')
    const partyId = await buyer(h, 'Demo Buyer Event Fails')
    await storedRating(officer, partyId, EARLIER)
    const before = (await officer.store.riskAssessments.list(officer.orgId, { subjectType: 'party', subjectId: partyId })).length
    vi.spyOn(officer.system, 'recordStaleRating').mockRejectedValueOnce(new Error('Demo failure of the stale event'))
    await expect(assessPartyRisk(officer, { partyId })).rejects.toThrow('Demo failure of the stale event')
    expect(await officer.store.riskAssessments.list(officer.orgId, { subjectType: 'party', subjectId: partyId })).toHaveLength(before)
    expect(await staleEvents(officer, partyId)).toEqual([])
    /* The job, which writes for every organisation, still counts a failure and goes on. */
    vi.spyOn(h.system, 'recordStaleRating').mockRejectedValueOnce(new Error('Demo failure in the job'))
    const run = await ratingsJob(h)
    expect(JSON.stringify(run)).toContain('failed')
  })

  it('the dealer’s assessment and the business risk sign-off are one write with their stale event too', async () => {
    const h = await seededHarness()
    const dealer = h.as('dealer-officer')
    const { supplierId } = await openSupplierFile(dealer, { kind: 'company', displayName: 'Demo One Write Refinery', country: 'AE' })
    await storedRating(dealer, supplierId, undefined)
    vi.spyOn(dealer.store.riskAssessments, 'append').mockRejectedValueOnce(new Error('Demo failure of the rating row'))
    await expect(assessDealerRisk(dealer, { partyId: supplierId, context: 'supplier' })).rejects.toThrow('Demo failure of the rating row')
    expect(await staleEvents(dealer, supplierId)).toEqual([])
    await assessDealerRisk(dealer, { partyId: supplierId, context: 'supplier' })
    expect(await staleEvents(dealer, supplierId)).toHaveLength(1)

    const officer = h.as('officer')
    const first = await saveBusinessRiskDraft(officer, { content: completeBra(), basedOnRevisionId: null })
    const { programmeRow } = await import('@identlayer/core')
    /* A sign-off with no list recorded, as before the ratings pass. */
    const old = await officer.store.riskAssessments.append(
      officer.orgId,
      programmeRow({ type: 'bra.signoff', revisionId: first.revisionId, version: first.version, reviewDue: '2027-12-09', seniorManagement: null, signedBy: 'user-demo-officer', overall: 'medium', at: new Date().toISOString() }, 'demo'),
    )
    const next = await saveBusinessRiskDraft(officer, { content: { ...completeBra(), overallRationale: 'Demo second version' }, basedOnRevisionId: first.revisionId })
    vi.spyOn(officer.store.riskAssessments, 'append').mockRejectedValueOnce(new Error('Demo failure of the sign-off row'))
    await expect(signOffBusinessRisk(officer, { revisionId: next.revisionId, reviewDue: '2027-12-09' })).rejects.toThrow('Demo failure of the sign-off row')
    expect(await staleEvents(officer, old.id)).toEqual([])
    await signOffBusinessRisk(officer, { revisionId: next.revisionId, reviewDue: '2027-12-09' })
    expect(await staleEvents(officer, old.id)).toHaveLength(1)
  })
})

function completeBra(): BraContent {
  const content = emptyBra()
  content.methodology = 'Each factor is rated for likelihood and impact on three levels by the officer.'
  content.appetite = 'medium'
  content.nationalAssessment = 'The sector guidance rates real estate inherent risk as high; we rate customers and transactions with that in mind.'
  for (const id of BRA_DIMENSION_IDS) {
    content.dimensions[id] = { likelihood: 'medium', impact: 'high', evidence: '', controls: 'Every party is identified, screened and reviewed by the officer.', controlStrength: 'strong', residual: 'medium', rationale: '' }
  }
  content.overall = 'medium'
  return content
}
