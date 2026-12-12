/**
 * Leftovers pass (11 December 2026): the sign-off's lock order under load.
 *
 * When the business risk sign-off it replaces went stale against the country
 * list, `signOffBusinessRisk` writes the officer-only stale event first, in the
 * same write as the new sign-off (shares leftovers pass). That event goes
 * through `SystemPort.recordStaleRating`, which takes the organisation's row
 * lock (`lockOrganisationRow`, `select ... for update` on organisations) before
 * the event's insert takes the organisation's chain and decider lock
 * (app.events_chain, app.lock_deciders: one advisory lock). Every other write
 * of an event takes the advisory lock in its BEFORE trigger and only then the
 * organisation row's key share lock, in the foreign key check of the same
 * insert. Two writers taking the same two locks in opposite orders can each
 * wait for the other, and Postgres ends that by failing one with "deadlock
 * detected" (40P01) in place of the answer the app gives.
 *
 * This runs, on a real Postgres server (PGlite runs one transaction at a time,
 * so no two writes ever wait on each other there), rounds of a sign-off that
 * writes the stale event racing the officer's other writes to the same
 * organisation's record at the same moment: the agent's new deal and party,
 * the officer's draft saves, an officer's party rating that writes its own
 * stale event, and events written alone. Every write must succeed or be
 * refused in the app's own words; none may fail with a deadlock, the chain
 * must verify, and each round's sign-off must hold with its one stale event.
 *
 * Needs IDENTLAYER_TEST_DATABASE_URL (a throwaway server); skipped without it.
 */
import { BRA_DIMENSION_IDS, emptyBra, programmeRow, sha256Hex, type BraContent } from '@identlayer/core'
import { atomically, lockDeciders, lockOrganisationRow } from '@identlayer/db'
import { createServerTestDatabase, type TestDatabase } from '@identlayer/db/testing'
import { afterEach, describe, expect, it } from 'vitest'
import { boundCaller, boundWorld } from './auth/bound-fixture'
import { buildUserCtx } from './ctx-factory'
import { createSystemPort, STALE_RATING_EVENT } from './system'
import { addParty, assessPartyRisk, businessRiskForOfficer, createDeal, saveBusinessRiskDraft, signOffBusinessRisk, storeCaller, type Ctx } from './usecases'

const ORG = '5d6e7f80-9112-4a3b-8c4d-5e6f70819203'
const person = (n: number) => `6e7f8091-1223-4b4c-9d5e-${String(n).padStart(12, '0')}`
const OFFICER = boundCaller(person(1), ORG, 'officer')
const AGENT = boundCaller(person(2), ORG, 'agent')

const ROUNDS = 6
const LONE_EVENTS = 6

function completeBra(overall: 'low' | 'medium' | 'high'): BraContent {
  const content = emptyBra()
  content.methodology = 'Each factor is rated for likelihood and impact on three levels by the officer.'
  content.appetite = 'medium'
  content.nationalAssessment = 'The sector guidance rates real estate inherent risk as high; we rate customers and transactions with that in mind.'
  for (const id of BRA_DIMENSION_IDS) {
    content.dimensions[id] = { likelihood: 'medium', impact: 'high', evidence: '', controls: 'Every party is reviewed by the officer.', controlStrength: 'strong', residual: 'medium', rationale: '' }
  }
  content.overall = overall
  content.overallRationale = 'The officer weighs the national assessment above the matrix for this demo record.'
  return content
}

/** "ok", or the app's refusal code, or the database's own SQLSTATE when it failed in a way the app does not answer. */
async function outcome(promise: Promise<unknown>): Promise<string> {
  try {
    await promise
    return 'ok'
  } catch (error) {
    const found = error as { code?: unknown; cause?: { code?: unknown }; message?: unknown }
    const code = typeof found.code === 'string' ? found.code : typeof found.cause?.code === 'string' ? found.cause.code : ''
    if (code === '40P01' || /deadlock/i.test(String(found.message))) return 'deadlock'
    return code.length > 0 ? code : `error: ${String(found.message)}`
  }
}

/**
 * An event written alone, in a transaction of its own on the test's own connection (as the server's system
 * writes are: one insert, its BEFORE trigger app.events_chain takes the chain lock, then its foreign key check
 * takes the organisation row's key share lock).
 */
function loneEvent(db: TestDatabase, seed: string): Promise<unknown> {
  return db.superuser(
    `insert into public.events (org_id, subject_type, subject_id, kind, actor, summary, payload_hash, officer_only) values ($1::uuid, 'organisation', $1::uuid, 'demo.load', 'system:demo-load', $2, $3, true)`,
    [ORG, 'Demo event written alone', sha256Hex(seed)],
  )
}

const serverUrl = process.env['IDENTLAYER_TEST_DATABASE_URL']
const run = serverUrl !== undefined && serverUrl.length > 0 ? describe : describe.skip

run('the sign-off’s lock order under load (Postgres server)', () => {
  let db: TestDatabase | null = null
  afterEach(async () => {
    await db?.close()
    db = null
  })

  it(`${ROUNDS} rounds of a stale sign-off racing the organisation’s other writes: no deadlock, one chain, one stale event a round`, async () => {
    db = await createServerTestDatabase(serverUrl ?? '')
    const opened = db
    const world = await boundWorld(opened, [{ id: ORG, slug: 'lock-order-realty', pack: 'ae.real_estate', officer: OFFICER.userId }], [OFFICER, AGENT], { atomically: true, now: new Date() })
    /* As getSupabaseSystemOptions() gives in supabase mode: one transaction per write, the organisation's row lock and its decider lock in it. */
    const system = createSystemPort(world.bare, {
      atomically: (fn) => atomically(opened.client, fn),
      lockOrganisation: (orgId) => lockOrganisationRow(opened.client, orgId),
      lockDeciders: (orgId) => lockDeciders(opened.client, orgId),
    })
    const as = (who: typeof OFFICER): Ctx => {
      const bound = world.as(who)
      return buildUserCtx({ ...world.base, now: new Date(), store: bound.store, system }, who)
    }
    const agent = () => as(AGENT)
    const officer = () => as(OFFICER)

    const outcomes: string[] = []
    const rounds: Array<{ staleInForce: boolean; signed: boolean; staleWritten: number }> = []
    for (let round = 0; round < ROUNDS; round += 1) {
      /* The sign-off in force went stale: stored before the country list was read (no list on the row). */
      const view = await businessRiskForOfficer(officer())
      const draft = await saveBusinessRiskDraft(officer(), { content: completeBra('low'), basedOnRevisionId: view.basedOnRevisionId })
      await officer().store.riskAssessments.append(
        ORG,
        programmeRow({ type: 'bra.signoff', revisionId: draft.revisionId, version: draft.version, reviewDue: '2099-12-09', seniorManagement: null, signedBy: OFFICER.userId, overall: 'high', at: new Date().toISOString() }, 'demo'),
      )
      const fresh = await saveBusinessRiskDraft(officer(), { content: completeBra(round % 2 === 0 ? 'medium' : 'high'), basedOnRevisionId: (await businessRiskForOfficer(officer())).basedOnRevisionId })
      /* A buyer whose rating was stored without the list: assessing it again writes its own stale event under the row lock, as the sign-off does. */
      const { deal } = await createDeal(agent(), { type: 'sale', emirate: 'Dubai', community: 'Demo Lock Order Court', unit: `${round}`, tenure: 'freehold', priceAed: 1_200_000, permitOrTitleReference: `DEMO-PERMIT-LOCK-${round}` })
      const { party } = await addParty(agent(), { dealId: deal.id, side: 'buyer', kind: 'individual', displayName: `Demo Buyer Lock Order ${round}`, residenceCountry: 'AE', nationalityCountry: 'AE' })
      await officer().store.riskAssessments.append(ORG, { subjectType: 'party', subjectId: party.id, score: 20, rating: 'low', factors: [], engineVersion: '0.1.0', packVersion: 'demo' })

      const staleInForce = (await businessRiskForOfficer(officer())).reassessment !== null
      const staleBefore = (await world.bare.events.list(storeCaller(officer()), ORG, { kind: STALE_RATING_EVENT })).filter((event) => event.subjectType === 'programme').length
      const signOff = signOffBusinessRisk(officer(), { revisionId: fresh.revisionId, reviewDue: '2099-12-09' })
      const others = [
        assessPartyRisk(officer(), { partyId: party.id }),
        createDeal(agent(), { type: 'sale', emirate: 'Dubai', community: 'Demo Lock Order Court', unit: `${round}-b`, tenure: 'freehold', priceAed: 1_300_000, permitOrTitleReference: `DEMO-PERMIT-LOCK-${round}-B` }),
        ...Array.from({ length: LONE_EVENTS }, (_, i) => loneEvent(opened, `demo-${round}-${i}`)),
      ]
      const results = await Promise.all([outcome(signOff), ...others.map(outcome)])
      outcomes.push(...results)
      expect(results.filter((result) => result === 'deadlock'), `round ${round}: ${results.join(', ')}`).toEqual([])
      /* The sign-off itself may meet a draft saved beside it (a conflict, in the app's words), never a deadlock. */
      expect(['ok', 'conflict']).toContain(results[0])
      const staleAfter = (await world.bare.events.list(storeCaller(officer()), ORG, { kind: STALE_RATING_EVENT })).filter((event) => event.subjectType === 'programme').length
      rounds.push({ staleInForce, signed: results[0] === 'ok', staleWritten: staleAfter - staleBefore })
    }
    /* Every round raced a sign-off that replaced a stale one; each that signed wrote its one stale event, each refused wrote none. */
    expect(rounds.every((round) => round.staleInForce), JSON.stringify(rounds)).toBe(true)
    expect(rounds.filter((round) => round.signed).length).toBeGreaterThan(0)
    for (const round of rounds) expect(round.staleWritten, JSON.stringify(round)).toBe(round.signed ? 1 : 0)
    expect(outcomes.filter((result) => result !== 'ok' && result !== 'conflict')).toEqual([])
    expect((await world.bare.events.verify(ORG)).ok).toBe(true)
  }, 600_000)

  /*
   * The race above meets the narrow window only by chance. This one opens it on purpose: the moment the sign-off
   * holds the organisation's row lock for its stale event, an event is written alone, and only then does the
   * sign-off go on. Before the fix the lone event took the chain lock in its BEFORE trigger and then waited, in its
   * foreign key check, for the key share lock the row lock (`for update`) blocks, while the sign-off waited for the
   * chain lock: Postgres failed one of them with 40P01. `lockOrganisationRow` now takes `for no key update`, which
   * still makes a second sign-off or settings save wait, and blocks no foreign key check.
   */
  it('an event written alone while the sign-off holds the organisation’s row lock: both are written, no deadlock', async () => {
    db = await createServerTestDatabase(serverUrl ?? '')
    const opened = db
    const world = await boundWorld(opened, [{ id: ORG, slug: 'lock-order-realty', pack: 'ae.real_estate', officer: OFFICER.userId }], [OFFICER, AGENT], { atomically: true, now: new Date() })
    let lone: Promise<string> | null = null
    const system = createSystemPort(world.bare, {
      atomically: (fn) => atomically(opened.client, fn),
      lockOrganisation: async (orgId) => {
        await lockOrganisationRow(opened.client, orgId)
        if (lone !== null) return
        /* On a connection of its own: a write started here would otherwise join the sign-off's open transaction. */
        lone = outcome(loneEvent(opened, 'demo-lone'))
        /* Long enough for the lone insert to take the chain lock and reach its foreign key check. */
        await new Promise((resolve) => setTimeout(resolve, 750))
      },
      lockDeciders: (orgId) => lockDeciders(opened.client, orgId),
    })
    const officer = (): Ctx => buildUserCtx({ ...world.base, now: new Date(), store: world.as(OFFICER).store, system }, OFFICER)
    const draft = await saveBusinessRiskDraft(officer(), { content: completeBra('low'), basedOnRevisionId: null })
    await officer().store.riskAssessments.append(
      ORG,
      programmeRow({ type: 'bra.signoff', revisionId: draft.revisionId, version: draft.version, reviewDue: '2099-12-09', seniorManagement: null, signedBy: OFFICER.userId, overall: 'high', at: new Date().toISOString() }, 'demo'),
    )
    const fresh = await saveBusinessRiskDraft(officer(), { content: completeBra('medium'), basedOnRevisionId: (await businessRiskForOfficer(officer())).basedOnRevisionId })
    expect((await businessRiskForOfficer(officer())).reassessment).not.toBeNull()
    const signed = await outcome(signOffBusinessRisk(officer(), { revisionId: fresh.revisionId, reviewDue: '2099-12-09' }))
    expect(lone).not.toBeNull()
    expect([signed, await (lone as unknown as Promise<string>)]).toEqual(['ok', 'ok'])
    const events = await world.bare.events.list(storeCaller(officer()), ORG)
    expect(events.filter((event) => event.kind === STALE_RATING_EVENT && event.subjectType === 'programme')).toHaveLength(1)
    expect(events.filter((event) => event.kind === 'demo.load')).toHaveLength(1)
    expect((await world.bare.events.verify(ORG)).ok).toBe(true)
  }, 600_000)
})
