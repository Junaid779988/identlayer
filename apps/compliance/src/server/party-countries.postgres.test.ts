/**
 * A party's countries on the Postgres store (countries pass, 11 December
 * 2026), on PGlite with every migration and, when
 * IDENTLAYER_TEST_DATABASE_URL names a throwaway Postgres server, on that
 * server too.
 *
 * Signed-in people give countries when a party is made and may not update
 * them afterwards (20261211262000_party_country_writes.sql): an agent's own
 * connection is refused. The officer and the link holder set or correct them
 * through recordPartyCountry, which the system port writes with its event, as
 * the server; a rating already made is marked as needing a new assessment in
 * the same transaction. The database stamps events with its own clock, so
 * dates here are built from the real date.
 */
import { createSlidingWindowRateLimiter, PARTY_COUNTRY_RECORDED_EVENT, type Caller, type OrgType, type Store } from '@identlayer/core'
import { atomically, createPostgresStore, lockOrganisationRow } from '@identlayer/db'
import { createServerTestDatabase, createTestDatabase, type TestDatabase } from '@identlayer/db/testing'
import { afterEach, describe, expect, it } from 'vitest'
import { TEST_BASE_URL } from '../test/harness'
import { storeBoundToPerson } from './auth/bound-store'
import { buildLinkCtx, buildUserCtx } from './ctx-factory'
import { createMemoryGateways } from './gateways'
import { createSystemPort, STALE_RATING_EVENT } from './system'
import { addParty, assessPartyRisk, createDeal, giveLinkConsent, issuePartyLink, LINK_CONSENT_VERSION, openPartyLink, partyForOfficer, recordPartyCountry, startDeal, UseCaseError, type Ctx } from './usecases'

const ORG = '8091a2b3-c4d5-4e6f-87a8-b9c0d1e2f3a4'
const person = (n: number) => `91a2b3c4-d5e6-4f70-8819-${String(n).padStart(12, '0')}`
const OFFICER: Caller = { userId: person(1), orgId: ORG, role: 'officer', orgType: 'brokerage' }
const AGENT: Caller = { userId: person(2), orgId: ORG, role: 'agent', orgType: 'brokerage' }

const organisation = (id: string, slug: string, type: OrgType) => ({
  id,
  type,
  name: `Demo ${slug}`,
  slug,
  tradeLicenceNumber: null,
  licensingAuthority: null,
  jurisdictionKind: null,
  goamlOrgReference: null,
  branding: {},
  sectorPackIds: ['ae.real_estate'],
  plan: null,
})

async function code(promise: Promise<unknown>): Promise<string> {
  try {
    await promise
  } catch (error) {
    if (error instanceof UseCaseError) return error.code
    return 'refused'
  }
  return 'no error'
}

function suite(name: string, open: () => Promise<TestDatabase>) {
  describe(name, () => {
    let db: TestDatabase | null = null
    afterEach(async () => {
      await db?.close()
      db = null
    })

    it('takes countries when a party is made, refuses a signed-in update, and writes each correction with its event', async () => {
      db = await open()
      const opened = db
      const bare: Store = createPostgresStore(opened.client)
      for (const who of [OFFICER, AGENT]) await opened.superuser(`insert into auth.users (id) values ($1::uuid)`, [who.userId])
      await bare.organisations.insert(organisation(ORG, 'country-realty', 'brokerage'))
      await bare.officerApprovals.append(ORG, { userId: OFFICER.userId, kind: 'officer', outsourced: false, moetApprovalReference: 'DEMO-MOET-COUNTRIES', documentPath: null, approvedAt: new Date().toISOString() })
      await bare.memberships.insert(ORG, { userId: OFFICER.userId, role: 'officer', mfaRequired: true })
      await bare.memberships.insert(ORG, { userId: AGENT.userId, role: 'agent', mfaRequired: false })
      const system = createSystemPort(bare, { atomically: (fn) => atomically(opened.client, fn), lockOrganisation: (orgId) => lockOrganisationRow(opened.client, orgId) })
      const base = { gateways: createMemoryGateways(), baseUrl: TEST_BASE_URL, system }
      const as = (who: Caller, aal: 'aal1' | 'aal2'): Ctx => buildUserCtx({ ...base, now: new Date(), store: storeBoundToPerson(opened.client, { userId: who.userId, aal }) }, who)
      const limiter = createSlidingWindowRateLimiter({ limit: 500, windowMs: 60_000, now: () => Date.now() })
      const holder = async (token: string): Promise<Ctx> => {
        const opening = await openPartyLink({ system, now: new Date(), rateLimiter: limiter }, { token, clientKey: 'test' })
        if (!opening.ok) throw new Error(opening.reason)
        return buildLinkCtx({ ...base, now: new Date(), store: bare }, opening.actor)
      }

      /* Made on screen with countries: the wizard and the add party form. */
      const agent = as(AGENT, 'aal1')
      const made = await startDeal(agent, { type: 'sale', emirate: 'Dubai', community: 'Demo Country Court', unit: '3', parties: [{ side: 'buyer', kind: 'individual', displayName: 'Demo Buyer Lindqvist', residenceCountry: 'GB', nationalityCountry: 'GB' }] })
      const partyId = made.partyIds[0]!
      expect(await bare.parties.get(ORG, partyId)).toMatchObject({ residenceCountry: 'GB', nationalityCountry: 'GB' })
      const { deal } = await createDeal(agent, { type: 'sale', emirate: 'Dubai', community: 'Demo Country Court', unit: '5' })
      const { party: company } = await addParty(agent, { dealId: deal.id, side: 'buyer', kind: 'company', displayName: 'Demo Cedar Trading', residenceCountry: 'AE' })
      expect((await bare.parties.get(ORG, company.id))?.residenceCountry).toBe('AE')

      /* The agent's own connection may not change a country, and the use case refuses them too. */
      expect(await code(storeBoundToPerson(opened.client, { userId: AGENT.userId, aal: 'aal1' }).parties.update(ORG, partyId, { residenceCountry: 'IR' }))).toBe('refused')
      expect(await code(recordPartyCountry(agent, { partyId, residenceCountry: 'IR' }))).toBe('not_permitted')
      expect((await bare.parties.get(ORG, partyId))?.residenceCountry).toBe('GB')

      /* The officer rates, then corrects a country: the row, its event and the stale rating event, together. */
      const officer = as(OFFICER, 'aal2')
      await assessPartyRisk(officer, { partyId, dealId: made.dealId, onboardingChannel: 'face_to_face' })
      expect((await partyForOfficer(officer, { partyId })).risk?.reassessment).toBeNull()
      expect(await recordPartyCountry(as(OFFICER, 'aal2'), { partyId, residenceCountry: 'IR' })).toEqual({ partyId, changed: true })
      expect((await bare.parties.get(ORG, partyId))?.residenceCountry).toBe('IR')
      const recorded = await opened.superuser(`select summary, officer_only from public.events where subject_id = $1::uuid and kind = $2`, [partyId, PARTY_COUNTRY_RECORDED_EVENT])
      expect(recorded).toEqual([{ summary: 'Country of residence changed from GB to IR', officer_only: false }])
      const stale = await opened.superuser(`select officer_only from public.events where subject_id = $1::uuid and kind = $2`, [partyId, STALE_RATING_EVENT])
      expect(stale).toEqual([{ officer_only: true }])
      expect((await partyForOfficer(as(OFFICER, 'aal2'), { partyId })).risk?.reassessment).toBe('party_country_changed')

      /* The company's own link, after consent, corrects where it is based. */
      const { token } = await issuePartyLink(agent, { partyId: company.id, dealId: deal.id })
      await giveLinkConsent(await holder(token), { textVersion: LINK_CONSENT_VERSION, agreed: true })
      expect(await recordPartyCountry(await holder(token), { partyId: company.id, residenceCountry: 'GB' })).toEqual({ partyId: company.id, changed: true })
      expect((await bare.parties.get(ORG, company.id))?.residenceCountry).toBe('GB')
      expect(await code(recordPartyCountry(await holder(token), { partyId: company.id, nationalityCountry: 'GB' }))).toBe('invalid_input')
      expect((await bare.events.verify(ORG)).ok).toBe(true)
    }, 120_000)
  })
}

suite('party countries on the Postgres store (PGlite)', createTestDatabase)

const serverUrl = process.env['IDENTLAYER_TEST_DATABASE_URL']
if (serverUrl !== undefined && serverUrl.length > 0) suite('party countries on the Postgres store (Postgres server)', () => createServerTestDatabase(serverUrl))
