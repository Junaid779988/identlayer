/**
 * Review of the ratings pass (11 December 2026), on PGlite with every
 * migration: the stale rating event for a business risk sign-off (subject
 * `programme`) and for a party, as the database stores them, who can read
 * them, and that another organisation never sees them. Since the stale pass
 * the readers write nothing: the daily ratings job writes the event, here run
 * on the database as the scheduler would (several runs at once write it once).
 */
import { BRA_DIMENSION_IDS, emptyBra, programmeRow, type BraContent } from '@identlayer/core'
import { createTestDatabase, type TestDatabase } from '@identlayer/db/testing'
import { afterEach, describe, expect, it } from 'vitest'
import { boundCaller, boundWorld } from './auth/bound-fixture'
import { STALE_RATING_EVENT } from './system'
import { createMemoryJobLedger } from './jobs/ledger'
import { createMemoryListSnapshots, PURGE_OFF, runJob } from './jobs/run'
import { TEST_BASE_URL } from '../test/harness'
import { addParty, businessRiskForOfficer, createDeal, queueForOfficer, saveBusinessRiskDraft, signOffBusinessRisk, storeCaller } from './usecases'

const ORG = '7a8b9cad-becf-4d01-a243-5c6d7e8f9a1c'
const OTHER = '7a8b9cad-becf-4d01-a243-5c6d7e8f9a2d'
const person = (n: number) => `8b9cadbe-cfd0-4e12-a354-${String(n).padStart(12, '0')}`
const OFFICER = boundCaller(person(11), ORG, 'officer')
const AGENT = boundCaller(person(12), ORG, 'agent')
const OTHER_OFFICER = boundCaller(person(13), OTHER, 'officer')

/** The daily ratings job on the database: the bare (service) store, the world's system port. A ledger of its own per call, so each call is a run. */
function ratingsJob(world: Awaited<ReturnType<typeof boundWorld>>) {
  return runJob('ratings', { store: world.bare, gateways: world.gateways, system: world.system, baseUrl: TEST_BASE_URL, now: world.base.now, ledger: createMemoryJobLedger(), purge: PURGE_OFF, listSources: [], listSnapshots: createMemoryListSnapshots() })
}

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

describe('ratings pass review (PGlite)', () => {
  let db: TestDatabase | null = null
  afterEach(async () => {
    await db?.close()
    db = null
  })

  it('a business risk sign-off keeps its list, and a stale one writes one officer-only programme event no agent or other organisation reads', async () => {
    db = await createTestDatabase()
    const world = await boundWorld(
      db,
      [
        { id: ORG, slug: 'ratings-review', pack: 'ae.real_estate', officer: OFFICER.userId },
        { id: OTHER, slug: 'ratings-other', pack: 'ae.real_estate', officer: OTHER_OFFICER.userId },
      ],
      [OFFICER, AGENT, OTHER_OFFICER],
      { atomically: true },
    )
    const officer = world.as(OFFICER)
    const saved = await saveBusinessRiskDraft(officer, { content: completeBra(), basedOnRevisionId: null })
    await signOffBusinessRisk(officer, { revisionId: saved.revisionId, reviewDue: '2027-12-09' })
    const signed = (await officer.store.riskAssessments.list(officer.orgId, { subjectType: 'programme' })).find((row) => row.rating === 'medium')
    expect(signed?.countryList).toMatchObject({ asOf: '2026-06-19' })
    expect((await businessRiskForOfficer(officer)).reassessment).toBeNull()

    const view = await businessRiskForOfficer(officer)
    const next = await saveBusinessRiskDraft(officer, { content: { ...completeBra(), overall: 'high' }, basedOnRevisionId: view.basedOnRevisionId })
    const old = await officer.store.riskAssessments.append(
      officer.orgId,
      programmeRow({ type: 'bra.signoff', revisionId: next.revisionId, version: next.version, reviewDue: '2027-12-09', seniorManagement: null, signedBy: OFFICER.userId, overall: 'high', at: new Date().toISOString() }, 'demo'),
    )
    await Promise.all([businessRiskForOfficer(officer), businessRiskForOfficer(officer)])
    expect((await businessRiskForOfficer(officer)).reassessment).toBe('assessed_without_country_list')
    expect(await officer.store.events.list(storeCaller(officer), ORG, { kind: STALE_RATING_EVENT })).toEqual([])
    const runs = await Promise.all([ratingsJob(world), ratingsJob(world)])
    expect(runs.map((run) => run.status)).toEqual(['finished', 'finished'])
    const events = await officer.store.events.list(storeCaller(officer), ORG, { kind: STALE_RATING_EVENT })
    expect(events).toHaveLength(1)
    expect(events[0]).toMatchObject({ subjectType: 'programme', subjectId: old.id, officerOnly: true, actor: 'system:country-list' })
    expect(await officer.store.events.verify(ORG)).toMatchObject({ ok: true })

    const agent = world.as(AGENT)
    expect((await agent.store.events.list(storeCaller(agent), ORG)).some((event) => event.kind === STALE_RATING_EVENT)).toBe(false)
    const other = world.as(OTHER_OFFICER)
    expect(await other.store.events.list(storeCaller(other), ORG)).toEqual([])
    expect((await other.store.events.list(storeCaller(other), OTHER)).some((event) => event.kind === STALE_RATING_EVENT)).toBe(false)
  }, 240_000)

  it('a party rating stored without a list: parallel queue reads write nothing, parallel job runs write one event, unseen by the agent', async () => {
    db = await createTestDatabase()
    const world = await boundWorld(db, [{ id: ORG, slug: 'ratings-review', pack: 'ae.real_estate', officer: OFFICER.userId }], [OFFICER, AGENT], { atomically: true })
    const agent = world.as(AGENT)
    const officer = world.as(OFFICER)
    const { deal } = await createDeal(agent, { type: 'sale', emirate: 'Dubai', community: 'Demo Review Court', unit: '3', tenure: 'freehold', priceAed: 900_000, permitOrTitleReference: 'DEMO-PERMIT-REVIEW' })
    const { party } = await addParty(agent, { dealId: deal.id, side: 'buyer', kind: 'individual', displayName: 'Demo Buyer Review', residenceCountry: 'AE', nationalityCountry: 'AE' })
    await officer.store.riskAssessments.append(ORG, { subjectType: 'party', subjectId: party.id, score: 20, rating: 'low', factors: [], engineVersion: '0.1.0', packVersion: 'demo' })
    await Promise.all([queueForOfficer(officer), queueForOfficer(officer), queueForOfficer(officer)])
    expect(await officer.store.events.list(storeCaller(officer), ORG, { kind: STALE_RATING_EVENT })).toEqual([])
    await Promise.all([ratingsJob(world), ratingsJob(world), ratingsJob(world)])
    const events = (await officer.store.events.list(storeCaller(officer), ORG, { kind: STALE_RATING_EVENT })).filter((event) => event.subjectId === party.id)
    expect(events).toHaveLength(1)
    expect((await agent.store.events.list(storeCaller(agent), ORG, { subjectId: party.id })).some((event) => event.kind === STALE_RATING_EVENT)).toBe(false)
  }, 240_000)
})
