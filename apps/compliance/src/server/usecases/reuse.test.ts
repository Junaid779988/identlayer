/**
 * Reusing a verified identity across brokerages (M10), use-case by use-case:
 * the flag, the consent naming the receiving brokerage, what crosses and what
 * never does, the receiving officer's own work, and withdrawal.
 */
import { createSlidingWindowRateLimiter, isReusedVerification, type EventRecord } from '@identlayer/core'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import reuseMessages from '../../messages/en/reuse.json'
import { createLocalHost } from '../local-host'
import { seedDemo } from '../seed'
import { seededHarness, TEST_BASE_URL, TEST_CLOCK, type Harness } from '../../test/harness'
import { createMemoryGateways } from '../gateways'
import { createNotConfiguredReuseGateway } from '../gateways/identity-reuse'
import { DEMO_ORGS } from '../personas'
import {
  addParty,
  assessPartyRisk,
  createDeal,
  issuePartyLink,
  linkFlowView,
  openPartyLink,
  recordDecision,
  reusedIdentitiesForOfficer,
  REUSE_CONSENT_VERSION,
  reuseOfferForLink,
  runScreening,
  shareReusedIdentity,
  UseCaseError,
  withdrawReuseConsent,
  type Ctx,
} from './index'

const REALTY = DEMO_ORGS.realty.id
const ESTATES = DEMO_ORGS.estates.id
const FATIMA = 'user-demo-managed-officer'
const FLAG = 'IDENTLAYER_FLAG_REUSABLE_IDENTITY'
const consent = { textVersion: REUSE_CONSENT_VERSION, agreed: true } as const
/* Words and records that belong to Demo Realty's own work. None of them may reach Demo Estates. */
const REALTY_MATERIAL = /Demo Realty|org-demo-realty|user-demo-officer|Sara Demo|Demo reason|Demo note|Demo grounds|STR|report|suspici|risk_assessment|false_positive|partial/i

let h: Harness

async function code(promise: Promise<unknown>): Promise<string> {
  try {
    await promise
  } catch (error) {
    if (error instanceof UseCaseError) return error.code
    return (error as Error).name
  }
  return 'no error'
}

async function open(token: string): Promise<Ctx> {
  const limiter = createSlidingWindowRateLimiter({
    limit: 500,
    windowMs: 60_000,
    now: () => h.now.getTime(),
  })
  const opened = await openPartyLink({ system: h.system, now: h.now, rateLimiter: limiter }, { token, clientKey: 'test' })
  if (!opened.ok) throw new Error(opened.reason)
  return h.viaLink(opened.actor)
}

const estatesAgent = () => h.asUser('user-demo-estates-agent')
const estatesOfficer = () => h.asUser(FATIMA, ESTATES)

/** A deal at Demo Estates whose buyer is the same person as `sourcePartyId` at Demo Realty, with an open link. */
async function sameBuyerAtEstates(sourcePartyId: string, displayName: string, kind: 'individual' | 'company' = 'individual') {
  const { deal } = await createDeal(estatesAgent(), {
    type: 'sale',
    emirate: 'Dubai',
    community: 'Demo Reuse Court',
    unit: '1',
    tenure: 'freehold',
    priceAed: 900_000,
  })
  const { party } = await addParty(estatesAgent(), {
    dealId: deal.id,
    side: 'buyer',
    kind,
    displayName,
    residenceCountry: 'AE',
    nationalityCountry: 'AE',
  })
  const link = await issuePartyLink(estatesAgent(), {
    partyId: party.id,
    dealId: deal.id,
  })
  const passed = (await h.host.store.verifications.list(REALTY, { partyId: sourcePartyId })).find((row) => row.reviewAnswer === 'GREEN')
  if (!passed) throw new Error('No passed check at the source')
  h.gateways.reuse.register({
    sourceOrgId: REALTY,
    sourcePartyId,
    verifiedAt: passed.createdAt,
    alsoHeldBy: [{ orgId: ESTATES, partyId: party.id }],
  })
  return { deal, party, token: link.token, verifiedAt: passed.createdAt }
}

async function partyIdByName(orgId: string, name: string): Promise<string> {
  const row = (await h.host.store.parties.list(orgId)).find((party) => party.displayName === name)
  if (!row) throw new Error(`No party ${name}`)
  return row.id
}

beforeEach(async () => {
  vi.stubEnv(FLAG, 'demo')
  vi.stubEnv('IDENTLAYER_SEED_REUSE_DEMO', '1')
  h = await seededHarness()
})

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('the reuse demo seed', () => {
  it('scripts the Demo Estates link for the buyer verified at Demo Realty, only when asked', async () => {
    expect(h.seed.reuse).toBeDefined()
    const view = await reuseOfferForLink(await open(h.seed.reuse?.token ?? ''))
    expect(view.state).toBe('offer')
    vi.stubEnv('IDENTLAYER_SEED_REUSE_DEMO', '')
    const host = await createLocalHost()
    const plain = await seedDemo(host, {
      clock: TEST_CLOCK,
      gateways: createMemoryGateways(),
      baseUrl: TEST_BASE_URL,
    })
    expect(plain.reuse).toBeUndefined()
  })
})

describe('reuseOfferForLink', () => {
  it('offers the identity verified at another brokerage, without naming it', async () => {
    const source = await partyIdByName(REALTY, 'Demo Buyer Haddad')
    const { token, verifiedAt } = await sameBuyerAtEstates(source, 'Demo Buyer Haddad')
    const view = await reuseOfferForLink(await open(token))
    expect(view).toEqual({
      state: 'offer',
      organisation: 'Demo Estates',
      verifiedAt,
      consentVersion: REUSE_CONSENT_VERSION,
      simulated: true,
    })
    expect(JSON.stringify(view)).not.toMatch(REALTY_MATERIAL)
  })

  it('shows nothing while the flag is off, and refuses the share', async () => {
    const source = await partyIdByName(REALTY, 'Demo Buyer Haddad')
    const { token } = await sameBuyerAtEstates(source, 'Demo Buyer Haddad')
    vi.stubEnv(FLAG, '')
    expect(await reuseOfferForLink(await open(token))).toEqual({
      state: 'none',
    })
    expect(await code(shareReusedIdentity(await open(token), consent))).toBe('not_permitted')
    vi.stubEnv(FLAG, 'on')
    expect(await reuseOfferForLink(await open(token))).toEqual({
      state: 'none',
    })
  })

  it('shows nothing for a person with no identity elsewhere, for a company, or in the same brokerage', async () => {
    const view = await reuseOfferForLink(await open(h.seed.openLink.token))
    expect(view).toEqual({ state: 'none' })
    const source = await partyIdByName(REALTY, 'Demo Buyer Haddad')
    const company = await sameBuyerAtEstates(source, 'Demo Reuse Holdings', 'company')
    expect(await reuseOfferForLink(await open(company.token))).toEqual({
      state: 'none',
    })
    /* Demo Realty's own new link for the same person: reuse is between brokerages, never inside one. */
    const agent = h.as('agent')
    const { deal } = await createDeal(agent, {
      type: 'sale',
      emirate: 'Dubai',
      community: 'Demo Same Court',
      unit: '2',
      tenure: 'freehold',
      priceAed: 700_000,
    })
    const { party } = await addParty(h.as('agent'), {
      dealId: deal.id,
      side: 'buyer',
      kind: 'individual',
      displayName: 'Demo Buyer Haddad',
      residenceCountry: 'AE',
      nationalityCountry: 'AE',
    })
    const link = await issuePartyLink(h.as('agent'), {
      partyId: party.id,
      dealId: deal.id,
    })
    h.gateways.reuse.register({
      sourceOrgId: REALTY,
      sourcePartyId: source,
      verifiedAt: TEST_CLOCK.toISOString(),
      alsoHeldBy: [{ orgId: REALTY, partyId: party.id }],
    })
    expect(await reuseOfferForLink(await open(link.token))).toEqual({
      state: 'none',
    })
  })

  it('reads as nothing to reuse when the provider seam is not connected', async () => {
    const source = await partyIdByName(REALTY, 'Demo Buyer Haddad')
    const { token } = await sameBuyerAtEstates(source, 'Demo Buyer Haddad')
    const ctx = await open(token)
    ctx.gateways = {
      ...ctx.gateways,
      reuse: createNotConfiguredReuseGateway(),
    }
    expect(await reuseOfferForLink(ctx)).toEqual({ state: 'none' })
    expect(await code(shareReusedIdentity(ctx, consent))).toBe('conflict')
  })

  it('is for link holders only', async () => {
    expect(await code(reuseOfferForLink(h.as('officer')))).toBe('not_permitted')
    expect(await code(shareReusedIdentity(h.as('agent'), consent))).toBe('not_permitted')
    expect(await code(withdrawReuseConsent(estatesOfficer()))).toBe('not_permitted')
  })
})

describe('shareReusedIdentity', () => {
  it('records the consent naming the receiving brokerage, receives the result and documents, and marks the identity as reused', async () => {
    const source = await partyIdByName(REALTY, 'Demo Buyer Haddad')
    const { token, party, verifiedAt } = await sameBuyerAtEstates(source, 'Demo Buyer Haddad')
    expect(
      await code(
        shareReusedIdentity(await open(token), {
          textVersion: 'en-old',
          agreed: true,
        }),
      ),
    ).toBe('conflict')
    expect(
      await code(
        shareReusedIdentity(await open(token), {
          textVersion: REUSE_CONSENT_VERSION,
          agreed: false as never,
        }),
      ),
    ).toBe('invalid_input')

    const result = await shareReusedIdentity(await open(token), consent)
    expect(result).toEqual({ state: 'shared', verifiedAt, documents: 1 })

    const rows = await h.host.store.verifications.list(ESTATES, {
      partyId: party.id,
    })
    expect(rows).toHaveLength(1)
    expect(isReusedVerification(rows[0] ?? { level: null })).toBe(true)
    expect(rows[0]).toMatchObject({
      status: 'completed',
      reviewAnswer: 'GREEN',
      provider: 'simulator',
    })

    /* The link flow now reads identity as done: the person goes straight on to their other steps. */
    const flow = await linkFlowView(await open(token))
    expect(flow.identity.state).toBe('passed')
    expect(flow.stepsDone).toContain('identity')

    /* The record: the consent names Demo Estates, then the identity arrives. The party is not cleared. */
    const officer = estatesOfficer()
    const events = (await officer.store.events.list(officer.caller as never, ESTATES, { subjectId: party.id })) as EventRecord[]
    const kinds = events.map((event) => event.kind)
    expect(kinds).toEqual(expect.arrayContaining(['consent.reuse_identity', 'identity.reused']))
    expect(kinds.indexOf('consent.reuse_identity')).toBeLessThan(kinds.indexOf('identity.reused'))
    expect((await h.host.store.parties.get(ESTATES, party.id))?.status).toBe('in_progress')
    expect(await h.host.store.decisions.list(ESTATES, { subjectId: party.id })).toEqual([])

    /* Demo Estates keeps its own copy of the document, under its own organisation. */
    const paths = (h.gateways.storage as unknown as { paths(): string[] }).paths().filter((path) => path.startsWith(`reuse/${ESTATES}/${party.id}/`))
    expect(paths.some((path) => path.endsWith('.pdf'))).toBe(true)
    expect(paths.some((path) => path.endsWith('.json'))).toBe(true)

    /* A second share of the same identity is refused: it is already here. */
    expect(await code(shareReusedIdentity(await open(token), consent))).toBe('conflict')
    expect((await reuseOfferForLink(await open(token))).state).toBe('shared')
  })

  it('never carries the other brokerage’s screening, matches, risk, decisions or reports, even where it filed one', async () => {
    /* Demo Buyer Volkov: at Demo Realty, a partial match call, a high rating, a suspicion flagged and a decline. */
    const source = await partyIdByName(REALTY, 'Demo Buyer Volkov')
    const { token, party } = await sameBuyerAtEstates(source, 'Demo Buyer Volkov')
    const offered = await reuseOfferForLink(await open(token))
    expect(offered.state).toBe('offer')
    await shareReusedIdentity(await open(token), consent)

    const view = await reusedIdentitiesForOfficer(estatesOfficer())
    const item = view.items.find((entry) => entry.partyId === party.id)
    expect(item).toBeDefined()
    expect(item?.own).toEqual({
      screenedAt: null,
      openMatches: 0,
      rating: null,
      decision: null,
    })
    expect(JSON.stringify(view)).not.toMatch(REALTY_MATERIAL)
    expect(await h.host.store.screenings.list(ESTATES, { partyId: party.id })).toEqual([])
    expect(await h.host.store.riskAssessments.list(ESTATES, { subjectId: party.id })).toEqual([])
    expect(await h.host.store.matchDecisions.list(ESTATES, { partyId: party.id })).toEqual([])

    /* What the person sees is the same whatever Demo Realty did: a clean buyer gets the same shape of answer. */
    const clean = await sameBuyerAtEstates(await partyIdByName(REALTY, 'Demo Buyer Rahman'), 'Demo Buyer Rahman')
    const other = await reuseOfferForLink(await open(clean.token))
    expect(Object.keys(other).sort()).toEqual(Object.keys(offered).sort())
  })
})

describe('reusedIdentitiesForOfficer', () => {
  it('shows the receiving officer the reused identity, its source date, and that screening, risk and the decision are still theirs', async () => {
    const source = await partyIdByName(REALTY, 'Demo Buyer Haddad')
    const { token, party, deal, verifiedAt } = await sameBuyerAtEstates(source, 'Demo Buyer Haddad')
    expect((await reusedIdentitiesForOfficer(estatesOfficer())).items).toEqual([])
    await shareReusedIdentity(await open(token), consent)

    const before = await reusedIdentitiesForOfficer(estatesOfficer())
    expect(before.flagOn).toBe(true)
    expect(before.items).toHaveLength(1)
    expect(before.items[0]).toMatchObject({
      partyId: party.id,
      name: 'Demo Buyer Haddad',
      sourceVerifiedAt: verifiedAt,
      simulated: true,
      consentVersion: REUSE_CONSENT_VERSION,
      documents: 1,
      withdrawnAt: null,
      deal: { dealId: deal.id },
      outstanding: ['screening', 'risk', 'decision'],
    })

    /* The officer screens, assesses and decides here. Reuse transferred none of it. */
    await runScreening(estatesOfficer(), { partyId: party.id })
    await assessPartyRisk(estatesOfficer(), {
      partyId: party.id,
      dealId: deal.id,
      onboardingChannel: 'non_face_to_face',
    })
    await recordDecision(estatesOfficer(), {
      subjectType: 'deal',
      subjectId: deal.id,
      decision: 'hold',
      reason: 'Demo reason: waiting for the source of funds.',
    })
    const after = (await reusedIdentitiesForOfficer(estatesOfficer())).items[0]
    expect(after?.outstanding).toEqual([])
    expect(after?.own.screenedAt).not.toBeNull()
    expect(after?.own.rating).not.toBeNull()
    expect(after?.own.decision).toBe('hold')
  })

  it('is for officers who may see officer material, of their own organisation only', async () => {
    const source = await partyIdByName(REALTY, 'Demo Buyer Haddad')
    const { token } = await sameBuyerAtEstates(source, 'Demo Buyer Haddad')
    await shareReusedIdentity(await open(token), consent)
    expect(await code(reusedIdentitiesForOfficer(estatesAgent()))).toBe('not_permitted')
    expect(await code(reusedIdentitiesForOfficer(h.as('agent')))).toBe('not_permitted')
    expect(await code(reusedIdentitiesForOfficer(h.as('viewer')))).toBe('not_permitted')
    expect(await code(reusedIdentitiesForOfficer(h.as('developer-owner')))).toBe('not_permitted')
    /* Demo Realty's officer sees nothing of what Demo Estates received. */
    expect((await reusedIdentitiesForOfficer(h.as('officer'))).items).toEqual([])
  })
})

describe('withdrawReuseConsent', () => {
  it('stops future shares, keeps what was received, and records the withdrawal', async () => {
    const source = await partyIdByName(REALTY, 'Demo Buyer Haddad')
    const first = await sameBuyerAtEstates(source, 'Demo Buyer Haddad')
    await shareReusedIdentity(await open(first.token), consent)
    expect(await code(withdrawReuseConsent(await open(h.seed.openLink.token)))).toBe('not_found')

    const { withdrawnAt } = await withdrawReuseConsent(await open(first.token))
    expect(withdrawnAt).toBe(h.now.toISOString())
    expect(await withdrawReuseConsent(await open(first.token))).toEqual({
      withdrawnAt,
    })

    const shared = await reuseOfferForLink(await open(first.token))
    expect(shared).toMatchObject({ state: 'shared', withdrawnAt })
    const item = (await reusedIdentitiesForOfficer(estatesOfficer())).items[0]
    expect(item?.withdrawnAt).toBe(withdrawnAt)
    expect(item?.documents).toBe(1)

    /* A later link for the same person: nothing is offered, and a share is refused. */
    const second = await sameBuyerAtEstates(source, 'Demo Buyer Haddad')
    expect(await reuseOfferForLink(await open(second.token))).toEqual({
      state: 'none',
    })
    expect(await code(shareReusedIdentity(await open(second.token), consent))).toBe('conflict')
  })
})

describe('the consent wording', () => {
  it('names the version the use-case checks', () => {
    expect(reuseMessages.consent.version).toBe(REUSE_CONSENT_VERSION)
  })
})

describe('review: who may read and do what', () => {
  it('lets the owner of the receiving brokerage read the reused identities, as the rest of the console does', async () => {
    const source = await partyIdByName(REALTY, 'Demo Buyer Haddad')
    const { token } = await sameBuyerAtEstates(source, 'Demo Buyer Haddad')
    await shareReusedIdentity(await open(token), consent)
    const view = await reusedIdentitiesForOfficer(h.asUser('user-demo-estates-owner'))
    expect(view.items).toHaveLength(1)
    /* The owner reads; assessing risk stays with the officer. */
    expect(view.mayPrepare).toBe(false)
    expect((await reusedIdentitiesForOfficer(estatesOfficer())).mayPrepare).toBe(true)
  })

  it('refuses a managed officer for an organisation they are not assigned to', async () => {
    expect(await code(reusedIdentitiesForOfficer(h.asUser(FATIMA, DEMO_ORGS.dealer.id)))).toBe('not_found')
    /* Not assigned to Demo Realty in the default seed: refused, not handed an empty list. */
    expect(await code(reusedIdentitiesForOfficer(h.asUser(FATIMA, REALTY)))).toBe('not_found')
    /* Named for Demo Estates: may read there. */
    expect((await reusedIdentitiesForOfficer(estatesOfficer())).flagOn).toBe(true)
  })

  it('refuses the desk owner and platform staff', async () => {
    expect(await code(reusedIdentitiesForOfficer(h.asUser('user-demo-desk-owner', ESTATES)))).toBe('not_permitted')
    expect(await code(reusedIdentitiesForOfficer(h.as('platform-admin')))).toBe('not_permitted')
    expect(await code(reusedIdentitiesForOfficer(h.as('developer-member')))).toBe('not_permitted')
  })

  it('never lets a share replace a final identity refusal at the receiving brokerage', async () => {
    const source = await partyIdByName(REALTY, 'Demo Buyer Haddad')
    const { token, party } = await sameBuyerAtEstates(source, 'Demo Buyer Haddad')
    await h.host.store.verifications.insert(ESTATES, {
      partyId: party.id,
      provider: 'simulator',
      providerReference: 'DEMO-FINAL-RED',
      level: 'individual-standard',
      status: 'completed',
      reviewAnswer: 'RED',
      resultHash: null,
      rejectType: 'FINAL',
    })
    expect(await reuseOfferForLink(await open(token))).toEqual({
      state: 'none',
    })
    expect(await code(shareReusedIdentity(await open(token), consent))).toBe('conflict')
    expect((await h.host.store.verifications.list(ESTATES, { partyId: party.id })).some(isReusedVerification)).toBe(false)
  })

  it('answers a share and a withdrawal from a link of the same brokerage for a different party with nothing of the first', async () => {
    const source = await partyIdByName(REALTY, 'Demo Buyer Haddad')
    const { token } = await sameBuyerAtEstates(source, 'Demo Buyer Haddad')
    await shareReusedIdentity(await open(token), consent)
    /* Another buyer's link at Demo Estates cannot see or withdraw Haddad's share. */
    const other = await sameBuyerAtEstates(await partyIdByName(REALTY, 'Demo Buyer Rahman'), 'Demo Buyer Rahman')
    const otherView = await reuseOfferForLink(await open(other.token))
    expect(otherView.state).toBe('offer')
    expect(await code(withdrawReuseConsent(await open(other.token)))).toBe('not_found')
  })
})
