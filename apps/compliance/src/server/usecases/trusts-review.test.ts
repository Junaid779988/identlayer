/**
 * Adversarial review of the trusts pass (11 December 2026): who may record a
 * trust's parties and its class of beneficiaries, from where, and how often.
 * Each case here would fail if the hole it names existed.
 */
import { createSlidingWindowRateLimiter } from '@identlayer/core'
import { beforeEach, describe, expect, it } from 'vitest'
import { seededHarness, type Harness } from '../../test/harness'
import { DEMO_ORGS } from '../personas'
import {
  addOwner,
  addParty,
  createDeal,
  declareOwner,
  declareSourceOfFunds,
  giveLinkConsent,
  issuePartyLink,
  LINK_CONSENT_VERSION,
  linkFlowView,
  openPartyLink,
  recordBeneficiaryClass,
  submitLinkFlow,
  runIdentityCheck,
  UseCaseError,
  type Ctx,
} from './index'

const REALTY = DEMO_ORGS.realty.id
let h: Harness

beforeEach(async () => {
  h = await seededHarness()
})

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
  const limiter = createSlidingWindowRateLimiter({ limit: 500, windowMs: 60_000, now: () => h.now.getTime() })
  const opened = await openPartyLink({ system: h.system, now: h.now, rateLimiter: limiter }, { token, clientKey: 'test' })
  if (!opened.ok) throw new Error(opened.reason)
  return h.viaLink(opened.actor)
}

const consent = { textVersion: LINK_CONSENT_VERSION, agreed: true } as const
const tokenOf = (url: string) => url.slice(url.lastIndexOf('/') + 1)

async function trustDeal(persona: 'agent' | 'agent-2', unit: string, name: string) {
  const agent = h.as(persona)
  const { deal } = await createDeal(agent, { type: 'sale', emirate: 'Dubai', community: 'Demo Trust Court', unit, tenure: 'freehold', priceAed: 2_100_000 })
  const { party } = await addParty(agent, { dealId: deal.id, side: 'buyer', kind: 'legal_arrangement', displayName: name, residenceCountry: 'GB', nationalityCountry: 'GB' })
  const { token } = await issuePartyLink(agent, { partyId: party.id, dealId: deal.id })
  return { deal, trust: party, token }
}

async function classEvents(partyId: string) {
  const officer = h.as('officer')
  const events = await officer.store.events.list(officer.caller as never, REALTY, { subjectId: partyId })
  return events.filter((event) => event.kind === 'arrangement.beneficiary_class_recorded')
}

describe('who may record a trust\'s class of beneficiaries', () => {
  it('refuses the holder of one trust\'s link writing on another customer\'s trust in the same organisation', async () => {
    const mine = await trustDeal('agent', '31', 'Demo Avon Family Trust')
    const theirs = await trustDeal('agent', '32', 'Demo Wye Family Trust')
    await giveLinkConsent(await open(mine.token), consent)
    expect(await code(recordBeneficiaryClass(await open(mine.token), { partyId: theirs.trust.id, beneficiaryClass: 'Demo heirs of someone else' }))).toBe('not_found')
    expect(await code(declareOwner(await open(mine.token), { parentPartyId: theirs.trust.id, type: 'person', role: 'trustee', displayName: 'Demo Trustee Planted' }))).toBe('not_found')
    expect(await classEvents(theirs.trust.id)).toHaveLength(0)
  })

  it('refuses an agent writing on a trust on another agent\'s deal, and staff of another organisation', async () => {
    const { trust } = await trustDeal('agent', '33', 'Demo Avon Family Trust')
    /* Trusts leftovers pass: an agent records no class at all, so is refused before the trust is read. */
    expect(await code(recordBeneficiaryClass(h.as('agent-2'), { partyId: trust.id, beneficiaryClass: 'Demo heirs' }))).toBe('not_permitted')
    expect(await code(addOwner(h.as('agent-2'), { parentPartyId: trust.id, kind: 'individual', displayName: 'Demo Trustee Planted', role: 'trustee' }))).toBe('not_found')
    expect(await code(recordBeneficiaryClass(h.as('dealer-officer'), { partyId: trust.id, beneficiaryClass: 'Demo heirs' }))).toBe('not_found')
    expect(await classEvents(trust.id)).toHaveLength(0)
  })

  it('refuses someone named in the trust writing the trust\'s class from their own link', async () => {
    const { trust, token } = await trustDeal('agent', '34', 'Demo Avon Family Trust')
    await giveLinkConsent(await open(token), consent)
    const trustee = await declareOwner(await open(token), { parentPartyId: trust.id, type: 'person', role: 'trustee', displayName: 'Demo Trustee Lindqvist' })
    const own = tokenOf(trustee.ownerLink!.url)
    await giveLinkConsent(await open(own), consent)
    expect(await code(recordBeneficiaryClass(await open(own), { partyId: trust.id, beneficiaryClass: 'Demo heirs' }))).not.toBe('no error')
    expect(await code(declareOwner(await open(own), { parentPartyId: trust.id, type: 'person', role: 'beneficiary', displayName: 'Demo Beneficiary Planted' }))).not.toBe('no error')
    expect(await classEvents(trust.id)).toHaveLength(0)
  })

  it('refuses the holder once the link is sent', async () => {
    const { trust, token } = await trustDeal('agent', '35', 'Demo Avon Family Trust')
    await giveLinkConsent(await open(token), consent)
    await runIdentityCheck(await open(token), { simulatedOutcome: 'pass' })
    await declareOwner(await open(token), { parentPartyId: trust.id, type: 'person', role: 'trustee', displayName: 'Demo Trustee Lindqvist' })
    await declareOwner(await open(token), { parentPartyId: trust.id, type: 'person', role: 'settlor', displayName: 'Demo Settlor Moreau' })
    await declareOwner(await open(token), { parentPartyId: trust.id, type: 'person', role: 'beneficiary', displayName: 'Demo Beneficiary Moreau' })
    await declareSourceOfFunds(await open(token), { sourceType: 'savings', amountAed: 2_100_000, description: 'Demo savings of the trust, held at a demo bank in London.' })
    expect(await code(submitLinkFlow(await open(token)))).toBe('no error')
    /* A sent link no longer opens, or refuses the write: either way nothing is recorded after the send. */
    let after: string
    try {
      after = await code(recordBeneficiaryClass(await open(token), { partyId: trust.id, beneficiaryClass: 'Demo heirs added later' }))
    } catch (error) {
      after = (error as Error).message
    }
    expect(after).not.toBe('no error')
    expect(await classEvents(trust.id)).toHaveLength(0)
  })

  it('records one event however often the same class is sent at once (double tap, replayed action)', async () => {
    const { trust, token } = await trustDeal('agent', '36', 'Demo Avon Family Trust')
    await giveLinkConsent(await open(token), consent)
    const input = { partyId: trust.id, beneficiaryClass: 'Demo grandchildren of the settlor' }
    const results = await Promise.all([1, 2, 3].map(async () => code(recordBeneficiaryClass(await open(token), input))))
    expect(results.filter((result) => result === 'no error')).toHaveLength(1)
    expect(await classEvents(trust.id)).toHaveLength(1)
    /* A plain second send, the same words: refused, no second event. */
    expect(await code(recordBeneficiaryClass(await open(token), input))).toBe('conflict')
    expect(await classEvents(trust.id)).toHaveLength(1)
    expect((await linkFlowView(await open(token))).owners?.entities[0]?.beneficiaryClass).toBe('Demo grandchildren of the settlor')
  })
})
