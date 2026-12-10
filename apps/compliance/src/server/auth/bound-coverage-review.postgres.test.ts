/**
 * Review of the coverage pass (10 December 2026), on PGlite with every
 * migration and, when IDENTLAYER_TEST_DATABASE_URL names a throwaway Postgres
 * server, on that server too.
 *
 *  - Identity check rows are written through the system port. A viewer is
 *    refused before anything is written, and the check row and its event are
 *    one write (ctx.system.atomically): when the event cannot be appended, no
 *    check row or result is left behind without its record.
 *  - Deals the API starts (deals.api_client): nobody signed in can make one,
 *    hand one to a person or read one as an agent, through the app or the
 *    Data API.
 */
import { API_CLIENT_USER_ID, type Caller } from '@identlayer/core'
import { createServerTestDatabase, createTestDatabase, type TestDatabase } from '@identlayer/db/testing'
import { afterEach, describe, expect, it } from 'vitest'
import { addParty, applyVerificationResult, createDeal, startVerification, type Ctx } from '../usecases'
import { boundCaller, boundWorld, code } from './bound-fixture'

const ORG = '6f7a8b9c-0d1e-4f2a-8b3c-4d5e6f7a8b9c'
const OTHER = '7a8b9c0d-1e2f-4a3b-9c4d-5e6f7a8b9c0d'
const person = (n: number) => `8b9c0d1e-2f3a-4b4c-8d5e-${String(n).padStart(12, '0')}`
const C = {
  officer: boundCaller(person(1), ORG, 'officer'),
  agent: boundCaller(person(2), ORG, 'agent'),
  viewer: boundCaller(person(3), ORG, 'viewer'),
  otherOfficer: boundCaller(person(4), OTHER, 'officer'),
} satisfies Record<string, Caller>
const ORGS = [
  { id: ORG, slug: 'review-coverage-realty', pack: 'ae.real_estate', officer: C.officer.userId },
  { id: OTHER, slug: 'review-coverage-other', pack: 'ae.real_estate', officer: C.otherOfficer.userId },
]

/** The same context, except that appending an event fails, as a dropped connection or a refused row would. */
function eventsFail(ctx: Ctx): Ctx {
  return {
    ...ctx,
    store: {
      ...ctx.store,
      events: {
        ...ctx.store.events,
        append: async () => {
          throw new Error('Demo failure: the event could not be appended')
        },
      },
    },
  }
}

function suite(name: string, open: () => Promise<TestDatabase>) {
  describe(name, () => {
    let db: TestDatabase | null = null
    afterEach(async () => {
      await db?.close()
      db = null
    })

    async function setUp() {
      db = await open()
      const world = await boundWorld(db, ORGS, Object.values(C), { atomically: true })
      const agent = world.as(C.agent)
      const { deal } = await createDeal(agent, { type: 'sale', emirate: 'Dubai', community: 'Demo Review Court', unit: '4', tenure: 'freehold', priceAed: 1_500_000, permitOrTitleReference: 'DEMO-PERMIT-7710' })
      const { party } = await addParty(agent, { dealId: deal.id, side: 'buyer', kind: 'individual', displayName: 'Demo Buyer Review', residenceCountry: 'AE', nationalityCountry: 'AE' })
      return { ...world, agent, dealId: deal.id, partyId: party.id }
    }

    it('leaves no check row and no provider reference when the check could not be recorded', async () => {
      const { bare, agent, partyId } = await setUp()
      expect(await code(startVerification(eventsFail(agent), { partyId }))).toMatch(/Demo failure/)
      expect(await bare.verifications.list(ORG, { partyId })).toEqual([])
      expect((await bare.parties.get(ORG, partyId))?.sumsubApplicantId ?? null).toBeNull()
      /* Run again, it is recorded with its event. */
      expect(await code(startVerification(agent, { partyId }))).toBe('ok')
      expect(await bare.verifications.list(ORG, { partyId })).toHaveLength(1)
    }, 120_000)

    it('leaves the check as it was when its result could not be recorded, and refuses a viewer', async () => {
      const { bare, agent, as, partyId } = await setUp()
      const { verificationId } = await startVerification(agent, { partyId })
      const before = await bare.verifications.get(ORG, verificationId)
      expect(before?.status).toBe('pending')
      expect(await code(applyVerificationResult(as(C.viewer), { verificationId }))).toMatch(/^(not_permitted|not_found)$/)
      expect(await bare.verifications.get(ORG, verificationId)).toEqual(before)
      expect(await code(applyVerificationResult(eventsFail(agent), { verificationId }))).toMatch(/Demo failure/)
      expect(await bare.verifications.get(ORG, verificationId)).toEqual(before)
      expect(await code(applyVerificationResult(as(C.otherOfficer), { verificationId }))).toMatch(/^(not_permitted|not_found)$/)
      expect(await bare.verifications.get(ORG, verificationId)).toEqual(before)
      /* The agent's own call stores it, with its event. */
      expect(await code(applyVerificationResult(agent, { verificationId }))).toBe('ok')
      expect((await bare.verifications.get(ORG, verificationId))?.status).toBe('completed')
    }, 120_000)

    it('lets nobody signed in make, take over or read a deal of the API client', async () => {
      const { bare, raw, as, dealId } = await setUp()
      const deal = await bare.deals.get(ORG, dealId)
      if (deal === null) throw new Error('no deal')
      const { id: _id, createdAt: _created, ...fields } = deal
      /* As the API would, through the service role: a deal of the API client. */
      const apiDeal = await bare.deals.insert(ORG, { ...fields, agentUserId: API_CLIENT_USER_ID, unit: '5' })
      expect(apiDeal.agentUserId).toBe(API_CLIENT_USER_ID)
      /* Through the Data API, as the agent: no deal of the API client can be made, and their own cannot become one. */
      for (const who of [C.agent, C.officer, C.viewer]) {
        expect(await code(raw(who.userId).deals.insert(ORG, { ...fields, agentUserId: API_CLIENT_USER_ID }))).not.toBe('ok')
      }
      expect(await code(raw(C.agent.userId).deals.update(ORG, dealId, { agentUserId: API_CLIENT_USER_ID }))).not.toBe('ok')
      expect((await bare.deals.get(ORG, dealId))?.agentUserId).toBe(C.agent.userId)
      /* Nobody hands the API's deal to a person. */
      for (const who of [C.agent, C.officer]) {
        await code(raw(who.userId).deals.update(ORG, apiDeal.id, { agentUserId: C.agent.userId }))
        expect((await bare.deals.get(ORG, apiDeal.id))?.agentUserId).toBe(API_CLIENT_USER_ID)
      }
      /* The agent reads no deal of the API client, through the app or the Data API; another organisation reads nothing. */
      expect(await raw(C.agent.userId, 'aal1').deals.get(ORG, apiDeal.id)).toBeNull()
      expect((await raw(C.agent.userId, 'aal1').deals.list(ORG, { agentUserId: API_CLIENT_USER_ID })).map((row) => row.id)).toEqual([])
      expect((await as(C.agent).store.deals.list(ORG)).map((row) => row.id)).not.toContain(apiDeal.id)
      expect(await raw(C.otherOfficer.userId).deals.get(ORG, apiDeal.id)).toBeNull()
      /* The officer reads it as any other deal. */
      expect((await as(C.officer).store.deals.get(ORG, apiDeal.id))?.agentUserId).toBe(API_CLIENT_USER_ID)
    }, 120_000)
  })
}

suite('coverage review on a store bound to the person (PGlite)', createTestDatabase)

const serverUrl = process.env['IDENTLAYER_TEST_DATABASE_URL']
if (serverUrl !== undefined && serverUrl.length > 0) {
  suite('coverage review on a store bound to the person (Postgres server)', () => createServerTestDatabase(serverUrl))
}
