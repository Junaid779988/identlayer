/**
 * A trust on the Postgres store (trusts pass, 11 December 2026), on PGlite
 * with every migration and, when IDENTLAYER_TEST_DATABASE_URL names a
 * throwaway Postgres server, on that server too.
 *
 * The same walk as usecases/trusts.test.ts in local mode: the trust's link
 * names its trustee and settlor by role and describes its beneficiaries as a
 * group; each agrees and sends on their own link, with a passed Sumsub check
 * written as the server writes one (the simulator's provider is not one the
 * database accepts); and the officer is offered "proceed". Then the database's own rules
 * (supabase/migrations/20261211213100_trust_parties.sql): a trust role only
 * beneath a trust, and a class of beneficiaries written once, refused with
 * IL001 even to the server's own connection. The database stamps events with
 * its own clock, so dates here are built from the real date.
 */
import { createSlidingWindowRateLimiter, type Caller, type OrgType, type Store } from '@identlayer/core'
import { atomically, createPostgresStore, DatabaseRuleError, lockOrganisationRow } from '@identlayer/db'
import { createServerTestDatabase, createTestDatabase, type TestDatabase } from '@identlayer/db/testing'
import { afterEach, describe, expect, it } from 'vitest'
import { TEST_BASE_URL } from '../test/harness'
import { storeBoundToPerson } from './auth/bound-store'
import { buildLinkCtx, buildUserCtx } from './ctx-factory'
import { createMemoryGateways } from './gateways'
import { createSystemPort } from './system'
import {
  addParty,
  createDeal,
  dealForDecision,
  declareOwner,
  declareSourceOfFunds,
  giveLinkConsent,
  issuePartyLink,
  LINK_CONSENT_VERSION,
  linkFlowView,
  openPartyLink,
  partyForOfficer,
  recordBeneficiaryClass,
  recordPayment,
  runScreening,
  submitLinkFlow,
  UseCaseError,
  verifySourceOfFunds,
  type Ctx,
} from './usecases'

const ORG = '6e7f8091-a2b3-4c4d-95e6-f7a8b9c0d1e2'
const person = (n: number) => `7f8091a2-b3c4-4d5e-86f7-${String(n).padStart(12, '0')}`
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
    if (error instanceof DatabaseRuleError) return error.code
    return (error as Error).name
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

    it('clears a trust named by role with its beneficiaries as a group, and the database holds the trust rules', async () => {
      db = await open()
      const opened = db
      const bare: Store = createPostgresStore(opened.client)
      for (const who of [OFFICER, AGENT]) await opened.superuser(`insert into auth.users (id) values ($1::uuid)`, [who.userId])
      await bare.organisations.insert(organisation(ORG, 'trust-realty', 'brokerage'))
      const now = new Date()
      await bare.officerApprovals.append(ORG, { userId: OFFICER.userId, kind: 'officer', outsourced: false, moetApprovalReference: 'DEMO-MOET-TRUSTS', documentPath: null, approvedAt: now.toISOString() })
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
      const consent = { textVersion: LINK_CONSENT_VERSION, agreed: true } as const
      const tokenOf = (url: string) => url.slice(url.lastIndexOf('/') + 1)

      const agent = as(AGENT, 'aal1')
      const { deal } = await createDeal(agent, { type: 'sale', emirate: 'Dubai', community: 'Demo Trust Court', unit: '21', tenure: 'freehold', priceAed: 2_800_000 })
      const { party: trust } = await addParty(agent, { dealId: deal.id, side: 'buyer', kind: 'legal_arrangement', displayName: 'Demo Avon Family Trust', residenceCountry: 'GB', nationalityCountry: 'GB' })
      const { token } = await issuePartyLink(agent, { partyId: trust.id, dealId: deal.id })

      await giveLinkConsent(await holder(token), consent)
      /* The simulator's provider is not one the database accepts (verifications_provider_check): a passed Sumsub check is written as the server writes one. */
      let ref = 0
      const passed = async (partyId: string) => {
        ref += 1
        await bare.verifications.insert(ORG, { partyId, provider: 'sumsub', providerReference: `demotrustapplicant${String(ref).padStart(6, '0')}`, level: 'demo-level', status: 'completed', reviewAnswer: 'GREEN', resultHash: null })
      }
      await passed(trust.id)
      const people: string[] = []
      for (const [role, name] of [['trustee', 'Demo Trustee Lindqvist'], ['settlor', 'Demo Settlor Moreau']] as const) {
        const added = await declareOwner(await holder(token), { parentPartyId: trust.id, type: 'person', role, displayName: name })
        people.push(added.ownerPartyId)
        const own = tokenOf(added.ownerLink!.url)
        await giveLinkConsent(await holder(own), consent)
        await passed(added.ownerPartyId)
        await submitLinkFlow(await holder(own))
      }
      expect((await linkFlowView(await holder(token))).owners?.needs.map((need) => need.role)).toEqual(['beneficiary'])
      await recordBeneficiaryClass(await holder(token), { partyId: trust.id, beneficiaryClass: 'Demo grandchildren of the settlor' })
      expect(await code(recordBeneficiaryClass(await holder(token), { partyId: trust.id, beneficiaryClass: 'Demo anyone else' }))).toBe('conflict')
      expect((await linkFlowView(await holder(token))).owners).toMatchObject({ complete: true, needs: [] })

      const officer = as(OFFICER, 'aal2')
      const { sourceOfFundsId } = await declareSourceOfFunds(await holder(token), { sourceType: 'savings', amountAed: 2_800_000, description: 'Demo savings of the trust, held at a demo bank in London.' })
      await submitLinkFlow(await holder(token))
      await verifySourceOfFunds(officer, { sourceOfFundsId, note: 'Demo: trust deed and bank statement seen.' })
      for (const partyId of [trust.id, ...people]) await runScreening(officer, { partyId })
      await recordPayment(as(AGENT, 'aal1'), { dealId: deal.id, method: 'bank_transfer', amountAed: 2_800_000, paidOn: now.toISOString().slice(0, 10), payerPartyId: trust.id })

      const view = await partyForOfficer(officer, { partyId: trust.id })
      expect(view.missing).toEqual([])
      expect(view.ownership?.beneficiaryClass).toBe('Demo grandchildren of the settlor')
      const decision = await dealForDecision(officer, { dealId: deal.id })
      expect(decision.blockerList).toEqual([])
      expect(decision.mayChoose).toContain('proceed')

      /* The database's rules, to the server's own connection. */
      const company = await bare.parties.insert(ORG, { kind: 'company', displayName: 'Demo Severn Holdings Limited', residenceCountry: null, nationalityCountry: null, sumsubApplicantId: null, riskRating: null, status: 'invited' })
      for (const role of ['trustee', 'settlor', 'beneficiary', 'protector'] as const) {
        expect(await code(bare.partyLinks.insert(ORG, { parentPartyId: company.id, childPartyId: people[0]!, role, ownershipPercent: null, controlBasis: null, isNominee: false }))).toBe('IL001')
      }
      expect(await code(bare.parties.update(ORG, trust.id, { beneficiaryClass: 'Demo anyone else' }))).toBe('IL001')
      expect(await code(bare.parties.update(ORG, company.id, { beneficiaryClass: 'Demo heirs' }))).toBe('23514')
      expect((await bare.parties.get(ORG, trust.id))?.beneficiaryClass).toBe('Demo grandchildren of the settlor')
      const links = await bare.partyLinks.list(ORG, { parentPartyId: trust.id })
      expect(links.map((link) => link.role).sort()).toEqual(['settlor', 'trustee'])
      expect((await bare.events.verify(ORG)).ok).toBe(true)
    }, 120_000)

    /*
     * Adversarial review (11 December 2026): the same class sent twice at
     * once (a double tap, a replayed server action). Both sends read no class
     * before either writes; under read committed the second update waits for
     * the first, then runs. The database must refuse it, or each send commits
     * its own `arrangement.beneficiary_class_recorded` event. The two updates
     * are held until both sends have read (or a second has passed, where the
     * store runs one transaction at a time, as PGlite does).
     */
    it('records one event when the same class is sent twice at once', async () => {
      db = await open()
      const opened = db
      const bare: Store = createPostgresStore(opened.client)
      for (const who of [OFFICER, AGENT]) await opened.superuser(`insert into auth.users (id) values ($1::uuid)`, [who.userId])
      await bare.organisations.insert(organisation(ORG, 'trust-race', 'brokerage'))
      await bare.officerApprovals.append(ORG, { userId: OFFICER.userId, kind: 'officer', outsourced: false, moetApprovalReference: 'DEMO-MOET-TRUSTS', documentPath: null, approvedAt: new Date().toISOString() })
      await bare.memberships.insert(ORG, { userId: OFFICER.userId, role: 'officer', mfaRequired: true })
      await bare.memberships.insert(ORG, { userId: AGENT.userId, role: 'agent', mfaRequired: false })
      const system = createSystemPort(bare, { atomically: (fn) => atomically(opened.client, fn), lockOrganisation: (orgId) => lockOrganisationRow(opened.client, orgId) })
      const base = { gateways: createMemoryGateways(), baseUrl: TEST_BASE_URL, system }
      const agent = buildUserCtx({ ...base, now: new Date(), store: storeBoundToPerson(opened.client, { userId: AGENT.userId, aal: 'aal1' }) }, AGENT)
      const { deal } = await createDeal(agent, { type: 'sale', emirate: 'Dubai', community: 'Demo Trust Court', unit: '22', tenure: 'freehold', priceAed: 2_800_000 })
      const { party: trust } = await addParty(agent, { dealId: deal.id, side: 'buyer', kind: 'legal_arrangement', displayName: 'Demo Avon Family Trust', residenceCountry: 'GB', nationalityCountry: 'GB' })
      const { token } = await issuePartyLink(agent, { partyId: trust.id, dealId: deal.id })
      const limiter = createSlidingWindowRateLimiter({ limit: 500, windowMs: 60_000, now: () => Date.now() })

      let arrived = 0
      let release: () => void = () => undefined
      const gate = new Promise<void>((resolve) => {
        release = resolve
      })
      const held: Store = {
        ...bare,
        parties: {
          ...bare.parties,
          async update(orgId, id, patch) {
            if ('beneficiaryClass' in patch) {
              arrived += 1
              if (arrived >= 2) release()
              await Promise.race([gate, new Promise((resolve) => setTimeout(resolve, 1_000))])
            }
            return bare.parties.update(orgId, id, patch)
          },
        },
      }
      /* The class is written by the system port as the server (trusts on every surface pass), so the hold sits on the store under it. */
      const heldSystem = createSystemPort(held, { atomically: (fn) => atomically(opened.client, fn), lockOrganisation: (orgId) => lockOrganisationRow(opened.client, orgId) })
      const holder = async (store: Store, withSystem = system): Promise<Ctx> => {
        const opening = await openPartyLink({ system, now: new Date(), rateLimiter: limiter }, { token, clientKey: 'test' })
        if (!opening.ok) throw new Error(opening.reason)
        return buildLinkCtx({ ...base, system: withSystem, now: new Date(), store }, opening.actor)
      }
      await giveLinkConsent(await holder(bare), { textVersion: LINK_CONSENT_VERSION, agreed: true })

      const input = { partyId: trust.id, beneficiaryClass: 'Demo grandchildren of the settlor' }
      const [first, second] = await Promise.all([holder(bare, heldSystem), holder(bare, heldSystem)])
      const outcomes = await Promise.all([recordBeneficiaryClass(first!, input).then(() => null, (error: unknown) => error), recordBeneficiaryClass(second!, input).then(() => null, (error: unknown) => error)])
      const results = outcomes.map((error) => (error === null ? 'no error' : error instanceof UseCaseError ? error.code : (error as Error).name))
      expect(results.filter((result) => result === 'no error')).toHaveLength(1)
      /* The losing side is told the class is already recorded, not given a general error (trusts on every surface pass). */
      expect(results.filter((result) => result === 'conflict')).toHaveLength(1)
      const lost = outcomes.find((error) => error !== null) as UseCaseError
      expect(lost.message).toBe('The class of beneficiaries is already recorded')
      const events = await opened.superuser(`select id from public.events where subject_id = $1::uuid and kind = 'arrangement.beneficiary_class_recorded'`, [trust.id])
      expect(events).toHaveLength(1)
      expect((await bare.events.verify(ORG)).ok).toBe(true)
      expect((await bare.parties.get(ORG, trust.id))?.beneficiaryClass).toBe('Demo grandchildren of the settlor')
    }, 120_000)
  })
}

suite('a trust named by role, through to the officer (PGlite)', createTestDatabase)

const serverUrl = process.env['IDENTLAYER_TEST_DATABASE_URL']
if (serverUrl !== undefined && serverUrl.length > 0) suite('a trust named by role, through to the officer (Postgres server)', () => createServerTestDatabase(serverUrl))
