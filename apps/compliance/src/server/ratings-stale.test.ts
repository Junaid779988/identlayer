/**
 * Ratings pass (11 December 2026).
 *
 * 1. Two ratings written in the same millisecond: the officer queue, the
 *    party page, the provider's engagement list and page, the dealer's queue
 *    and the supplier file all read the same latest rating (core latestOf:
 *    the one the store appended last, as the database's own order and party
 *    rating guard read it).
 * 2. A stale rating gets the officer-only `risk.reassessment_needed` event
 *    once per rating and list version, by the system, from the daily ratings
 *    job or the officer's new assessment only: reading writes nothing,
 *    whoever reads (stale pass, 11 December 2026), and a rating that is not
 *    stale never gets one.
 * 3. Supplier files and business risk sign-offs are checked against the
 *    country list too.
 */
import { aeHighRiskCountryList, BRA_DIMENSION_IDS, countryListStamp, emptyBra, hashCanonical, type BraContent, type CountryListStamp, type EventRecord } from '@identlayer/core'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { seededHarness, type Harness } from '../test/harness'
import { STALE_RATING_EVENT } from './system'
import { createMemoryJobLedger } from './jobs/ledger'
import { createMemoryListSnapshots, PURGE_OFF, runJob, type JobResult } from './jobs/run'
import { TEST_BASE_URL } from '../test/harness'
import {
  addParty,
  assessPartyRisk,
  assessDealerRisk,
  assessEngagementRisk,
  businessRiskForOfficer,
  dealerQueue,
  engagementForOfficer,
  engagementsForOfficer,
  openEngagement,
  openSupplierFile,
  partyForOfficer,
  queueForOfficer,
  recordDealerSale,
  saveBusinessRiskDraft,
  signOffBusinessRisk,
  storeCaller,
  supplierFileForOfficer,
  suppliersForOfficer,
  type Ctx,
} from './usecases'

const CURRENT = countryListStamp(aeHighRiskCountryList()) as CountryListStamp
const EARLIER: CountryListStamp = { ...CURRENT, asOf: '2026-02-13' }

async function storedRating(officer: Ctx, partyId: string, rating: 'low' | 'medium' | 'high', countryList: CountryListStamp | undefined) {
  return officer.store.riskAssessments.append(officer.orgId, {
    subjectType: 'party',
    subjectId: partyId,
    score: rating === 'high' ? 70 : 20,
    rating,
    factors: [],
    engineVersion: '0.1.0',
    packVersion: 'demo',
    ...(countryList !== undefined ? { countryList } : {}),
  })
}

async function staleEvents(ctx: Ctx, subjectId?: string): Promise<EventRecord[]> {
  return (await ctx.store.events.list(storeCaller(ctx), ctx.orgId, { kind: STALE_RATING_EVENT, ...(subjectId !== undefined ? { subjectId } : {}) })) as EventRecord[]
}

/** Freeze the clock so the store stamps two rows with the same millisecond. */
function sameMillisecond(): void {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-11T10:00:00.000Z'))
}

afterEach(() => {
  vi.useRealTimers()
})

/** The daily ratings job (jobs/run.ts), as the scheduler runs it, with a ledger of its own so each call is a new run. */
async function ratingsJob(h: Harness): Promise<JobResult> {
  return runJob('ratings', { store: h.host.store, gateways: h.gateways, system: h.system, baseUrl: TEST_BASE_URL, now: h.now, ledger: createMemoryJobLedger(), purge: PURGE_OFF, listSources: [], listSnapshots: createMemoryListSnapshots() })
}

/** The key of the event since the stale pass: the rating, the reason and the version of the list it went stale against. */
const LIST_VERSION = hashCanonical(CURRENT)
const keyOf = (riskAssessmentId: string, reason: string) => hashCanonical({ riskAssessmentId, reason, listVersion: LIST_VERSION })

async function buyer(h: Harness, name: string) {
  const { party } = await addParty(h.as('agent'), { dealId: h.seed.deals.highRisk, side: 'buyer', kind: 'individual', displayName: name, residenceCountry: 'AE', nationalityCountry: 'AE' })
  return party.id
}

describe('two ratings in the same millisecond: every reader takes the one appended last', () => {
  it('the console queue and party page agree, in both orders', async () => {
    const h = await seededHarness()
    const officer = h.as('officer')
    const staleLast = await buyer(h, 'Demo Buyer Tie Stale Last')
    const freshLast = await buyer(h, 'Demo Buyer Tie Fresh Last')
    sameMillisecond()
    const a1 = await storedRating(officer, staleLast, 'high', CURRENT)
    const a2 = await storedRating(officer, staleLast, 'low', EARLIER)
    const b1 = await storedRating(officer, freshLast, 'high', EARLIER)
    const b2 = await storedRating(officer, freshLast, 'low', CURRENT)
    vi.useRealTimers()
    expect(new Set([a1.createdAt, a2.createdAt, b1.createdAt, b2.createdAt]).size).toBe(1)

    const queue = await queueForOfficer(officer)
    const item = queue.find((row) => row.kind === 'reassessment_needed' && row.partyId === staleLast)
    expect(item).toMatchObject({ rating: 'low', reason: 'country_list_changed', riskAssessmentId: a2.id })
    expect(queue.some((row) => row.kind === 'reassessment_needed' && row.partyId === freshLast)).toBe(false)

    const stalePage = await partyForOfficer(officer, { partyId: staleLast })
    expect(stalePage.risk).toMatchObject({ rating: 'low', reassessment: 'country_list_changed' })
    const freshPage = await partyForOfficer(officer, { partyId: freshLast })
    expect(freshPage.risk).toMatchObject({ rating: 'low', reassessment: null })
    expect(freshPage.risk?.earlier.map((row) => row.rating)).toEqual(['high'])
  })

  it('the provider engagement list and page (latestRating) agree with the queue', async () => {
    const h = await seededHarness()
    const officer = h.as('csp-officer')
    const opened = await openEngagement(h.as('csp-staff'), {
      serviceId: 'nominee_shareholder',
      title: 'Demo engagement for a rating tie',
      reference: 'DEMO-ENG-9355',
      client: { kind: 'individual', displayName: 'Demo Client Tie', residenceCountry: 'AE', nationalityCountry: 'AE' },
    })
    sameMillisecond()
    await storedRating(officer, opened.clientPartyId, 'high', CURRENT)
    const later = await storedRating(officer, opened.clientPartyId, 'low', undefined)
    vi.useRealTimers()
    const row = (await engagementsForOfficer(officer)).engagements.find((item) => item.engagementId === opened.engagementId)
    expect(row).toMatchObject({ rating: 'low', reassessment: 'assessed_without_country_list' })
    const page = await engagementForOfficer(officer, { engagementId: opened.engagementId })
    expect(page.risk.assessment).toMatchObject({ rating: 'low', reassessment: 'assessed_without_country_list' })
    const queue = await queueForOfficer(officer)
    expect(queue.find((item) => item.kind === 'reassessment_needed' && item.partyId === opened.clientPartyId)).toMatchObject({ riskAssessmentId: later.id, rating: 'low' })
  })

  it('the dealer queue and the supplier file take the same row', async () => {
    const h = await seededHarness()
    const officer = h.as('dealer-officer')
    const made = await recordDealerSale(h.as('dealer-sales'), {
      newCustomer: { kind: 'individual', displayName: 'Demo Buyer Tie Gold', residenceCountry: 'AE', nationalityCountry: 'AE' },
      goods: 'Gold bar, 10 grams',
      reference: null,
      amountAed: 3_000,
      method: 'bank_transfer',
    })
    const { supplierId } = await openSupplierFile(officer, { kind: 'company', displayName: 'Demo Tie Refinery', country: 'AE' })
    sameMillisecond()
    await storedRating(officer, made.customerId, 'high', EARLIER)
    await storedRating(officer, made.customerId, 'low', CURRENT)
    await storedRating(officer, supplierId, 'low', CURRENT)
    await storedRating(officer, supplierId, 'high', EARLIER)
    vi.useRealTimers()
    expect((await dealerQueue(officer)).customersWaiting.find((item) => item.customerId === made.customerId)).toMatchObject({ rating: 'low', reassessment: null })
    expect((await supplierFileForOfficer(officer, { supplierId })).risk).toMatchObject({ rating: 'high', reassessment: 'country_list_changed' })
    expect((await suppliersForOfficer(officer)).suppliers.find((item) => item.supplierId === supplierId)).toMatchObject({ reassessment: 'country_list_changed' })
  })
})

describe('the event that a rating went stale', () => {
  it('is written by the daily job once per rating, officer-only, by the system, however often the job runs', async () => {
    const h = await seededHarness()
    const officer = h.as('officer')
    const partyId = await buyer(h, 'Demo Buyer Stale Event')
    const first = await storedRating(officer, partyId, 'medium', undefined)
    expect(await staleEvents(officer, partyId)).toEqual([])

    /* Three runs at once, then two more. */
    const runs = await Promise.all([ratingsJob(h), ratingsJob(h), ratingsJob(h)])
    expect(runs.every((run) => run.status === 'finished')).toBe(true)
    await ratingsJob(h)
    const last = await ratingsJob(h)
    expect(last.counts).toMatchObject({ recorded: 0, failed: 0 })
    expect(last.counts['alreadyRecorded']).toBeGreaterThanOrEqual(1)
    const once = await staleEvents(officer, partyId)
    expect(once).toHaveLength(1)
    expect(once[0]).toMatchObject({
      subjectType: 'party',
      subjectId: partyId,
      kind: 'risk.reassessment_needed',
      actor: 'system:country-list',
      officerOnly: true,
      summary: 'Rating needs a new assessment: stored before the country list was read',
      payloadHash: keyOf(first.id, 'assessed_without_country_list'),
    })

    /* A new rating that is current writes nothing; a newer stale rating is a new rating, with its own event. */
    await storedRating(officer, partyId, 'low', CURRENT)
    await ratingsJob(h)
    expect(await staleEvents(officer, partyId)).toHaveLength(1)
    const third = await storedRating(officer, partyId, 'high', EARLIER)
    await ratingsJob(h)
    await ratingsJob(h)
    const two = await staleEvents(officer, partyId)
    expect(two).toHaveLength(2)
    expect(two[1]).toMatchObject({ summary: 'Rating needs a new assessment: the country list changed', payloadHash: keyOf(third.id, 'country_list_changed') })

    /* The rows stay as they were: append-only, nothing re-rated. */
    expect((await officer.store.riskAssessments.list(officer.orgId, { subjectId: partyId })).map((row) => row.rating)).toEqual(['medium', 'low', 'high'])
    /* Officer-only: the agent's view of the record never holds it (no tipping off, data layer). */
    const agent = h.as('agent')
    expect(((await agent.store.events.list(storeCaller(agent), agent.orgId, { subjectId: partyId })) as EventRecord[]).some((event) => event.kind === STALE_RATING_EVENT)).toBe(false)
    /* The chain still verifies. */
    expect((await h.system.health()).eventChainsOk).toBe(true)
  })

  it('a read-only reviewer reading every page that finds a stale rating writes nothing, and nor does the officer reading them', async () => {
    const h = await seededHarness()
    const officer = h.as('officer')
    const partyId = await buyer(h, 'Demo Buyer Read Only')
    await storedRating(officer, partyId, 'medium', EARLIER)
    const view = await businessRiskForOfficer(officer)
    const saved = await saveBusinessRiskDraft(officer, { content: completeBra(), basedOnRevisionId: view.basedOnRevisionId })
    const { programmeRow } = await import('@identlayer/core')
    await officer.store.riskAssessments.append(
      officer.orgId,
      programmeRow({ type: 'bra.signoff', revisionId: saved.revisionId, version: saved.version, reviewDue: '2027-12-09', seniorManagement: null, signedBy: 'user-demo-officer', overall: 'medium', at: new Date().toISOString() }, 'demo'),
    )
    const dealer = h.as('dealer-officer')
    const made = await recordDealerSale(h.as('dealer-sales'), {
      newCustomer: { kind: 'individual', displayName: 'Demo Buyer Read Only Gold', residenceCountry: 'AE', nationalityCountry: 'AE' },
      goods: 'Gold coin',
      reference: null,
      amountAed: 2_000,
      method: 'bank_transfer',
    })
    await storedRating(dealer, made.customerId, 'low', EARLIER)
    const { supplierId } = await openSupplierFile(dealer, { kind: 'company', displayName: 'Demo Read Only Refinery', country: 'AE' })
    await storedRating(dealer, supplierId, 'medium', undefined)
    const countEvents = async () =>
      (await staleEvents(officer)).length + (await staleEvents(dealer)).length + (await officer.store.events.list(storeCaller(officer), officer.orgId)).length + (await dealer.store.events.list(storeCaller(dealer), dealer.orgId)).length
    const before = await countEvents()

    /* The owner sees officer-only pages and decides nothing: a read-only reviewer. */
    const owner = h.as('owner')
    const queue = await queueForOfficer(owner)
    expect(queue.some((item) => item.kind === 'reassessment_needed' && item.partyId === partyId)).toBe(true)
    expect((await partyForOfficer(owner, { partyId })).risk).toBeTruthy()
    expect((await businessRiskForOfficer(owner)).reassessment).toBe('assessed_without_country_list')
    const dealerOwner = h.as('dealer-owner')
    expect((await dealerQueue(dealerOwner)).customersWaiting.find((item) => item.customerId === made.customerId)).toMatchObject({ reassessment: 'country_list_changed' })
    expect((await suppliersForOfficer(dealerOwner)).suppliers.find((item) => item.supplierId === supplierId)).toMatchObject({ reassessment: 'assessed_without_country_list' })
    await supplierFileForOfficer(dealerOwner, { supplierId })
    /* The officers and the deputy reading the same pages write nothing either. */
    await Promise.all([queueForOfficer(officer), queueForOfficer(h.as('deputy')), businessRiskForOfficer(officer), dealerQueue(dealer), suppliersForOfficer(dealer)])

    expect(await countEvents()).toBe(before)
    expect(await staleEvents(officer)).toEqual([])
    expect(await staleEvents(dealer)).toEqual([])
    /* The job then writes one for each. */
    await ratingsJob(h)
    expect(await staleEvents(officer, partyId)).toHaveLength(1)
    expect((await staleEvents(officer)).filter((event) => event.subjectType === 'programme')).toHaveLength(1)
    expect(await staleEvents(dealer, made.customerId)).toHaveLength(1)
    expect(await staleEvents(dealer, supplierId)).toHaveLength(1)
  })

  it('writes nothing for a current rating', async () => {
    const h = await seededHarness()
    const officer = h.as('officer')
    const partyId = await buyer(h, 'Demo Buyer Current Rating')
    await storedRating(officer, partyId, 'low', CURRENT)
    await ratingsJob(h)
    expect(await staleEvents(officer, partyId)).toEqual([])
  })

  it('covers the dealer customer, the supplier and the provider client, once each', async () => {
    const h = await seededHarness()
    const dealer = h.as('dealer-officer')
    const made = await recordDealerSale(h.as('dealer-sales'), {
      newCustomer: { kind: 'individual', displayName: 'Demo Buyer Event Gold', residenceCountry: 'AE', nationalityCountry: 'AE' },
      goods: 'Gold coin',
      reference: null,
      amountAed: 2_000,
      method: 'bank_transfer',
    })
    await storedRating(dealer, made.customerId, 'low', EARLIER)
    const { supplierId } = await openSupplierFile(dealer, { kind: 'company', displayName: 'Demo Event Refinery', country: 'AE' })
    await storedRating(dealer, supplierId, 'medium', undefined)
    const csp = h.as('csp-officer')
    const opened = await openEngagement(h.as('csp-staff'), {
      serviceId: 'nominee_shareholder',
      title: 'Demo engagement for a stale event',
      reference: 'DEMO-ENG-9356',
      client: { kind: 'individual', displayName: 'Demo Client Stale Event', residenceCountry: 'AE', nationalityCountry: 'AE' },
    })
    await storedRating(csp, opened.clientPartyId, 'low', EARLIER)
    await ratingsJob(h)
    await ratingsJob(h)
    expect(await staleEvents(dealer, made.customerId)).toHaveLength(1)
    expect(await staleEvents(dealer, supplierId)).toHaveLength(1)
    expect(await staleEvents(csp, opened.clientPartyId)).toHaveLength(1)
  })

  it("an officer's new assessment puts the replaced stale rating on record first, once, and the job adds nothing", async () => {
    const h = await seededHarness()
    const officer = h.as('officer')
    const partyId = await buyer(h, 'Demo Buyer Assessed Again')
    const old = await storedRating(officer, partyId, 'medium', EARLIER)
    await assessPartyRisk(officer, { partyId })
    const events = await staleEvents(officer, partyId)
    expect(events).toHaveLength(1)
    expect(events[0]).toMatchObject({ actor: 'system:country-list', officerOnly: true, payloadHash: keyOf(old.id, 'country_list_changed') })
    /* On the record before the new rating's own event. */
    const kinds = ((await officer.store.events.list(storeCaller(officer), officer.orgId, { subjectId: partyId })) as EventRecord[]).map((event) => event.kind)
    expect(kinds.indexOf(STALE_RATING_EVENT)).toBeLessThan(kinds.lastIndexOf('risk.assessed'))
    await ratingsJob(h)
    await assessPartyRisk(officer, { partyId })
    expect(await staleEvents(officer, partyId)).toHaveLength(1)

    /* The dealer's and the provider's assessments do the same. */
    const dealer = h.as('dealer-officer')
    const { supplierId } = await openSupplierFile(dealer, { kind: 'company', displayName: 'Demo Assessed Again Refinery', country: 'AE' })
    await storedRating(dealer, supplierId, 'low', undefined)
    await assessDealerRisk(dealer, { partyId: supplierId, context: 'supplier' })
    expect(await staleEvents(dealer, supplierId)).toHaveLength(1)
    const csp = h.as('csp-officer')
    const opened = await openEngagement(h.as('csp-staff'), {
      serviceId: 'nominee_shareholder',
      title: 'Demo engagement assessed again',
      reference: 'DEMO-ENG-9372',
      client: { kind: 'individual', displayName: 'Demo Client Assessed Again', residenceCountry: 'AE', nationalityCountry: 'AE' },
    })
    await storedRating(csp, opened.clientPartyId, 'low', EARLIER)
    await assessEngagementRisk(csp, { engagementId: opened.engagementId })
    expect(await staleEvents(csp, opened.clientPartyId)).toHaveLength(1)
  })
})

describe('supplier files are checked against the country list', () => {
  it('a supplier rated against an earlier list needs a new assessment on its file and in the list, and a new assessment clears it', async () => {
    const h = await seededHarness()
    const officer = h.as('dealer-officer')
    const { supplierId } = await openSupplierFile(officer, { kind: 'company', displayName: 'Demo Stale Refinery', country: 'AE' })
    await assessDealerRisk(officer, { partyId: supplierId, context: 'supplier' })
    expect((await supplierFileForOfficer(officer, { supplierId })).risk).toMatchObject({ reassessment: null })
    expect((await suppliersForOfficer(officer)).suppliers.find((item) => item.supplierId === supplierId)).toMatchObject({ reassessment: null })

    await storedRating(officer, supplierId, 'low', EARLIER)
    expect((await supplierFileForOfficer(officer, { supplierId })).risk).toMatchObject({ rating: 'low', reassessment: 'country_list_changed' })
    expect((await suppliersForOfficer(officer)).suppliers.find((item) => item.supplierId === supplierId)).toMatchObject({ reassessment: 'country_list_changed' })

    await assessDealerRisk(officer, { partyId: supplierId, context: 'supplier' })
    expect((await supplierFileForOfficer(officer, { supplierId })).risk).toMatchObject({ reassessment: null })
    expect((await suppliersForOfficer(officer)).suppliers.every((item) => item.reassessment === null)).toBe(true)
  })

  it('a supplier rated with a country reason shows the list and its limits beside it', async () => {
    const h = await seededHarness()
    const officer = h.as('dealer-officer')
    const { supplierId } = await openSupplierFile(officer, { kind: 'company', displayName: 'Demo Listed Country Refinery', country: 'IR' })
    await assessDealerRisk(officer, { partyId: supplierId, context: 'supplier' })
    const risk = (await supplierFileForOfficer(officer, { supplierId })).risk
    expect(risk?.reasons.some((reason) => reason.factorId.length > 0)).toBe(true)
    expect(risk?.countryList).toMatchObject({ reference: 'MoET/AML/002/2026', asOf: '2026-06-19' })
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

describe('business risk sign-offs are checked against the country list', () => {
  it('a sign-off records the list; a sign-off against another list, or none, needs a new look, with one event, and a new sign-off clears it', async () => {
    const h = await seededHarness()
    const officer = h.as('officer')
    expect((await businessRiskForOfficer(officer)).reassessment).toBeNull()
    const saved = await saveBusinessRiskDraft(officer, { content: completeBra(), basedOnRevisionId: null })
    await signOffBusinessRisk(officer, { revisionId: saved.revisionId, reviewDue: '2027-12-09' })
    const rows = await officer.store.riskAssessments.list(officer.orgId, { subjectType: 'programme' })
    const signOff = rows.find((row) => row.rating === 'medium')
    expect(signOff?.countryList).toEqual(CURRENT)
    expect((await businessRiskForOfficer(officer)).reassessment).toBeNull()

    /* A sign-off as one stored before this pass: no list recorded (appended as the officer, the way the old rows were). */
    const view = await businessRiskForOfficer(officer)
    const next = await saveBusinessRiskDraft(officer, { content: { ...completeBra(), overall: 'high' }, basedOnRevisionId: view.basedOnRevisionId })
    const { programmeRow } = await import('@identlayer/core')
    const old = await officer.store.riskAssessments.append(
      officer.orgId,
      programmeRow({ type: 'bra.signoff', revisionId: next.revisionId, version: next.version, reviewDue: '2027-12-09', seniorManagement: null, signedBy: 'user-demo-officer', overall: 'high', at: new Date().toISOString() }, 'demo'),
    )
    const stale = await businessRiskForOfficer(officer)
    expect(stale.current?.version).toBe(next.version)
    expect(stale.reassessment).toBe('assessed_without_country_list')
    /* Reading writes nothing (stale pass); the daily job writes it once. */
    await businessRiskForOfficer(officer)
    expect(await staleEvents(officer, old.id)).toEqual([])
    await ratingsJob(h)
    await ratingsJob(h)
    const events = await staleEvents(officer, old.id)
    expect(events).toHaveLength(1)
    expect(events[0]).toMatchObject({ subjectType: 'programme', officerOnly: true, actor: 'system:country-list', payloadHash: keyOf(old.id, 'assessed_without_country_list') })
  })
})
