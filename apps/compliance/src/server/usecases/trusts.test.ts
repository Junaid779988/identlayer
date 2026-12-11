/**
 * A trust buying, from its link to the officer's decision (trusts pass, 11
 * December 2026).
 *
 * Every pack's legal_arrangement checks ask for the trustee, the settlor and
 * the beneficiaries or a class of them (arrangement_parties, ER-058, DG-204).
 * Before this pass a stored party link could carry none of those roles, so
 * cddCompleteness always asked for them and no trust could be cleared. Here
 * the trust's own link names its trustee and settlor and describes its
 * beneficiaries as a group; each person proves who they are on their own
 * link; and the officer is offered "proceed". The software decides nothing:
 * the decision itself is the officer's.
 */
import { createSlidingWindowRateLimiter } from '@identlayer/core'
import { beforeEach, describe, expect, it } from 'vitest'
import { seededHarness, type Harness } from '../../test/harness'
import { DEMO_ORGS } from '../personas'
import {
  addOwner,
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
  runIdentityCheck,
  runScreening,
  submitLinkFlow,
  UseCaseError,
  verifySourceOfFunds,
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

/** A deal with one buyer, a trust, holding an open link. */
async function trustDeal() {
  const agent = h.as('agent')
  const { deal } = await createDeal(agent, { type: 'sale', emirate: 'Dubai', community: 'Demo Trust Court', unit: '12', tenure: 'freehold', priceAed: 2_800_000 })
  const { party } = await addParty(agent, { dealId: deal.id, side: 'buyer', kind: 'legal_arrangement', displayName: 'Demo Avon Family Trust', residenceCountry: 'GB', nationalityCountry: 'GB' })
  const { token } = await issuePartyLink(agent, { partyId: party.id, dealId: deal.id })
  return { deal, trust: party, token }
}

describe('a trust on its own link', () => {
  it('asks for the trustee, the settlor and the beneficiaries, in the pack\'s words, and takes each by role with no share', async () => {
    const { trust, token } = await trustDeal()
    await giveLinkConsent(await open(token), consent)
    const before = await linkFlowView(await open(token))
    expect(before.steps).toEqual(['consent', 'identity', 'owners', 'funds', 'review'])
    expect(before.owners).toMatchObject({ complete: false, managingOfficialAccepted: false, arrangement: { requiredRoles: ['trustee', 'settlor', 'beneficiary'], optionalRoles: ['protector'] } })
    expect(before.owners?.needs.map((need) => [need.kind, need.role])).toEqual([
      ['role_missing', 'trustee'],
      ['role_missing', 'settlor'],
      ['role_missing', 'beneficiary'],
    ])
    expect(before.owners?.entities[0]).toMatchObject({ partyId: trust.id, kind: 'legal_arrangement', beneficiaryClass: null, owners: [] })

    /* No role, or a share in place of a role: refused. */
    expect(await code(declareOwner(await open(token), { parentPartyId: trust.id, type: 'person', displayName: 'Demo Trustee Lindqvist', ownershipPercent: 50 }))).toBe('invalid_input')
    expect(await code(declareOwner(await open(token), { parentPartyId: trust.id, type: 'managing_official', displayName: 'Demo Trustee Lindqvist' }))).toBe('invalid_input')

    const trustee = await declareOwner(await open(token), { parentPartyId: trust.id, type: 'person', role: 'trustee', displayName: 'Demo Trustee Lindqvist' })
    expect(trustee.ownerLink).not.toBeNull()
    await declareOwner(await open(token), { parentPartyId: trust.id, type: 'person', role: 'settlor', displayName: 'Demo Settlor Moreau' })
    const middle = await linkFlowView(await open(token))
    expect(middle.owners?.needs.map((need) => need.role)).toEqual(['beneficiary'])
    expect(middle.owners?.entities[0]?.owners.map((owner) => [owner.displayName, owner.arrangementRole, owner.ownershipPercent])).toEqual([
      ['Demo Trustee Lindqvist', 'trustee', null],
      ['Demo Settlor Moreau', 'settlor', null],
    ])

    await recordBeneficiaryClass(await open(token), { partyId: trust.id, beneficiaryClass: 'Demo grandchildren of the settlor' })
    const after = await linkFlowView(await open(token))
    expect(after.owners).toMatchObject({ complete: true, needs: [] })
    expect(after.owners?.entities[0]?.beneficiaryClass).toBe('Demo grandchildren of the settlor')
    expect(after.stepsDone).toContain('owners')

    /* Recorded once: a second description is refused, and the first stays. */
    expect(await code(recordBeneficiaryClass(await open(token), { partyId: trust.id, beneficiaryClass: 'Demo anyone else' }))).toBe('conflict')
    expect((await linkFlowView(await open(token))).owners?.entities[0]?.beneficiaryClass).toBe('Demo grandchildren of the settlor')

    const officer = h.as('officer')
    const events = await officer.store.events.list(officer.caller as never, REALTY, { subjectId: trust.id })
    const recorded = events.filter((event) => event.kind === 'arrangement.beneficiary_class_recorded')
    expect(recorded).toHaveLength(1)
    expect(events.filter((event) => event.kind === 'owner.added').map((event) => event.summary)).toEqual(['Trust party added', 'Trust party added'])
  })

  it('tells someone named behind the trust that they were named in a trust, not a company', async () => {
    const { trust, token } = await trustDeal()
    await giveLinkConsent(await open(token), consent)
    const added = await declareOwner(await open(token), { parentPartyId: trust.id, type: 'person', role: 'trustee', displayName: 'Demo Trustee Lindqvist' })
    const view = await linkFlowView(await open(tokenOf(added.ownerLink!.url)))
    expect(view).toMatchObject({ role: 'owner', namedInTrust: true, steps: ['consent', 'identity', 'review'] })
  })

  it('refuses a trust role beneath a company, and a group of beneficiaries for anything but a trust', async () => {
    const agent = h.as('agent')
    const { deal } = await createDeal(agent, { type: 'sale', emirate: 'Dubai', community: 'Demo Trust Court', unit: '14', tenure: 'freehold', priceAed: 1_900_000 })
    const { party: company } = await addParty(agent, { dealId: deal.id, side: 'buyer', kind: 'company', displayName: 'Demo Severn Holdings Limited', residenceCountry: 'GB', nationalityCountry: 'GB' })
    const { token } = await issuePartyLink(agent, { partyId: company.id, dealId: deal.id })
    await giveLinkConsent(await open(token), consent)
    expect(await code(declareOwner(await open(token), { parentPartyId: company.id, type: 'person', role: 'trustee', displayName: 'Demo Trustee Lindqvist', ownershipPercent: 50 }))).toBe('invalid_input')
    expect(await code(addOwner(h.as('officer'), { parentPartyId: company.id, kind: 'individual', displayName: 'Demo Settlor Moreau', role: 'settlor' }))).toBe('invalid_input')
    expect(await code(recordBeneficiaryClass(await open(token), { partyId: company.id, beneficiaryClass: 'Demo heirs' }))).toBe('invalid_input')
    expect(await code(recordBeneficiaryClass(h.as('viewer'), { partyId: company.id, beneficiaryClass: 'Demo heirs' }))).toBe('not_permitted')
  })

  it('records the group only after the holder agrees to the checks', async () => {
    const { trust, token } = await trustDeal()
    expect(await code(recordBeneficiaryClass(await open(token), { partyId: trust.id, beneficiaryClass: 'Demo grandchildren of the settlor' }))).toBe('blocked')
  })
})

describe('a trust reaching the officer', () => {
  it('is offered "proceed" once its trustee and settlor are verified and screened and its beneficiaries are recorded as a group', async () => {
    const { deal, trust, token } = await trustDeal()
    const holder = async () => open(token)
    await giveLinkConsent(await holder(), consent)
    await runIdentityCheck(await holder(), { simulatedOutcome: 'pass' })
    const people: string[] = []
    for (const [role, name] of [['trustee', 'Demo Trustee Lindqvist'], ['settlor', 'Demo Settlor Moreau']] as const) {
      const added = await declareOwner(await holder(), { parentPartyId: trust.id, type: 'person', role, displayName: name })
      people.push(added.ownerPartyId)
      const own = tokenOf(added.ownerLink!.url)
      await giveLinkConsent(await open(own), consent)
      await runIdentityCheck(await open(own), { simulatedOutcome: 'pass' })
      await submitLinkFlow(await open(own))
    }

    const officer = h.as('officer')
    const blocked = await partyForOfficer(officer, { partyId: trust.id })
    expect(blocked.missing.map((item) => item.text)).toContain('Record the beneficiaries, or the class of beneficiaries, of Demo Avon Family Trust.')

    await recordBeneficiaryClass(await holder(), { partyId: trust.id, beneficiaryClass: 'Demo grandchildren of the settlor' })
    const { sourceOfFundsId } = await declareSourceOfFunds(await holder(), { sourceType: 'savings', amountAed: 2_800_000, description: 'Demo savings of the trust, held at a demo bank in London.' })
    await submitLinkFlow(await holder())
    await verifySourceOfFunds(officer, { sourceOfFundsId, note: 'Demo: trust deed and bank statement seen.' })
    for (const partyId of [trust.id, ...people]) await runScreening(officer, { partyId })
    await recordPayment(h.as('agent'), { dealId: deal.id, method: 'bank_transfer', amountAed: 2_800_000, paidOn: '2026-12-09', payerPartyId: trust.id })

    const view = await partyForOfficer(officer, { partyId: trust.id })
    expect(view.missing).toEqual([])
    expect(view.ownership?.beneficiaryClass).toBe('Demo grandchildren of the settlor')
    expect(view.ownership?.tree.children.map((child) => [child.name, child.role])).toEqual([
      ['Demo Trustee Lindqvist', 'trustee'],
      ['Demo Settlor Moreau', 'settlor'],
    ])
    const decision = await dealForDecision(officer, { dealId: deal.id })
    expect(decision.blockerList).toEqual([])
    expect(decision.mayChoose).toContain('proceed')
  })
})
