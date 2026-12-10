/**
 * The buyer's status page after they send their details (brief 7.3, 7.6),
 * and the tipping-off sweep across every hold and decision state: whatever
 * compliance does, the page the buyer reads stays the same, word for word.
 */
import { createSlidingWindowRateLimiter } from '@identlayer/core'
import { beforeEach, describe, expect, it } from 'vitest'
import { seededHarness, type Harness } from '../../test/harness'
import { DEMO_ORGS } from '../personas'
import {
  addParty,
  assessPartyRisk,
  createDeal,
  declareOwner,
  declareSourceOfFunds,
  flagSuspicion,
  giveLinkConsent,
  issuePartyLink,
  LINK_CONSENT_VERSION,
  linkFlowView,
  linkStatusForHolder,
  openPartyLink,
  placeLegalHold,
  recordDecision,
  releaseLegalHold,
  runIdentityCheck,
  submitLinkFlow,
  submitLinkFlowWithStatus,
  UseCaseError,
  type Ctx,
} from './index'

const REALTY = DEMO_ORGS.realty.id
let h: Harness

beforeEach(async () => {
  h = await seededHarness()
})

const limiter = () => createSlidingWindowRateLimiter({ limit: 5000, windowMs: 60_000, now: () => h.now.getTime() })

/** Open a link as its holder; `allowUsed` as the status page does. */
async function open(token: string, allowUsed = false): Promise<Ctx> {
  const opened = await openPartyLink({ system: h.system, now: h.now, rateLimiter: limiter() }, { token, clientKey: 'status' }, { allowUsed })
  if (!opened.ok) throw new Error(opened.reason)
  return h.viaLink(opened.actor)
}

async function code(promise: Promise<unknown>): Promise<string> {
  try {
    await promise
    return 'no error'
  } catch (error) {
    return error instanceof UseCaseError ? error.code : (error as Error).name
  }
}

/** A company buying, two owners named (one finishes their own link, one does not), and the company's details sent. */
async function submittedCompany() {
  const agent = () => h.as('agent')
  const { deal } = await createDeal(agent(), { type: 'sale', emirate: 'Dubai', community: 'Demo Status Court', unit: '9', tenure: 'freehold', priceAed: 2_000_000 })
  const { party } = await addParty(agent(), { dealId: deal.id, side: 'buyer', kind: 'company', displayName: 'Demo Status Holdings', residenceCountry: 'AE', nationalityCountry: 'AE' })
  const { token } = await issuePartyLink(agent(), { partyId: party.id, dealId: deal.id })
  await giveLinkConsent(await open(token), { textVersion: LINK_CONSENT_VERSION, agreed: true })
  await runIdentityCheck(await open(token), { simulatedOutcome: 'pass' })
  const one = await declareOwner(await open(token), { parentPartyId: party.id, type: 'person', displayName: 'Demo Status Owner One', ownershipPercent: 60 })
  const two = await declareOwner(await open(token), { parentPartyId: party.id, type: 'person', displayName: 'Demo Status Owner Two', ownershipPercent: 40 })
  await declareSourceOfFunds(await open(token), { sourceType: 'savings', amountAed: 2_000_000, description: 'Demo company savings.' })
  /* Owner one finishes their own link. Owner two never opens theirs. */
  const oneToken = one.ownerLink?.url.split('/').pop() ?? ''
  await giveLinkConsent(await open(oneToken), { textVersion: LINK_CONSENT_VERSION, agreed: true })
  await runIdentityCheck(await open(oneToken), { simulatedOutcome: 'pass' })
  await submitLinkFlow(await open(oneToken))
  /* As the send action does: the send, then the status read in the same request. */
  const ctx = await open(token)
  expect(await submitLinkFlow(ctx)).toEqual({ submitted: true })
  const sent = { status: await linkStatusForHolder(ctx) }
  return { deal, party, token, sent, ownerOne: one.ownerPartyId, ownerTwo: two.ownerPartyId }
}

describe('linkStatusForHolder', () => {
  it('comes back from sending: the steps sent and how far each owner got, nothing else', async () => {
    const { sent } = await submittedCompany()
    expect(sent.status).toMatchObject({
      organisation: 'Demo Realty',
      name: 'Demo Status Holdings',
      stepsSent: ['consent', 'identity', 'owners', 'funds'],
      ownersToFinish: 1,
    })
    expect(sent.status.owners.map((owner) => [owner.displayName, owner.progress])).toEqual([
      ['Demo Status Owner One', 'sent'],
      ['Demo Status Owner Two', 'waiting'],
    ])
    expect(Object.keys(sent.status).sort()).toEqual(['name', 'organisation', 'owners', 'ownersToFinish', 'sentAt', 'stepsSent'])
  })

  it('opens again on the used link until it expires, and the used link does nothing else', async () => {
    const { token, sent } = await submittedCompany()
    expect(await code(openPartyLink({ system: h.system, now: h.now, rateLimiter: limiter() }, { token, clientKey: 'status' }).then((opened) => (opened.ok ? 'opened' : Promise.reject(new Error(opened.reason)))))).toBe('Error')
    const holder = await open(token, true)
    expect(await linkStatusForHolder(holder)).toEqual(sent.status)
    expect(await code(submitLinkFlow(holder))).toBe('conflict')
    /* After expiry the status page closes too: one calm page for every link that does not open. */
    h.now = new Date(h.now.getTime() + 400 * 24 * 60 * 60 * 1000)
    expect(await openPartyLink({ system: h.system, now: h.now, rateLimiter: limiter() }, { token, clientKey: 'status' }, { allowUsed: true })).toEqual({ ok: false, reason: 'unavailable' })
  })

  it('is refused before the details are sent, and to anyone who is not the link holder', async () => {
    const agent = h.as('agent')
    const { deal } = await createDeal(agent, { type: 'sale', emirate: 'Dubai', community: 'Demo Status Lane', unit: '1', tenure: 'freehold', priceAed: 1_000_000 })
    const { party } = await addParty(agent, { dealId: deal.id, side: 'buyer', kind: 'individual', displayName: 'Demo Status Person', residenceCountry: 'AE', nationalityCountry: 'AE' })
    const { token } = await issuePartyLink(agent, { partyId: party.id, dealId: deal.id })
    expect(await code(linkStatusForHolder(await open(token)))).toBe('blocked')
    expect(await code(linkStatusForHolder(h.as('agent')))).toBe('not_permitted')
    expect(await code(linkStatusForHolder(h.as('officer')))).toBe('not_permitted')
    expect(await code(linkStatusForHolder(h.asSystem(REALTY)))).toBe('not_permitted')
  })
})

describe('no tipping off on the status page, across every hold and decision state', () => {
  const REPORT_TYPES = /\b(REAR|STR|SAR|HRCA?|CNMR|PNMR)\b/
  const WORDS = /\b(report\w*|suspici\w*|draft\w*|filed|hold|on_hold|declin\w*|clear\w*|proceed\w*|exit\w*|risk|rating|match\w*|screen\w*|sanction\w*|decision\w*|reject\w*|fail\w*|enhanced|legal)\b/i

  it('reads the same after each thing compliance can do, for the company and for an owner who never sent anything', async () => {
    const { deal, party, token, ownerTwo } = await submittedCompany()
    const baseline = await linkStatusForHolder(await open(token, true))
    const flowOfOwner = async () => {
      /* The company's flow lists the owner too, from what the owner did, never from their status. */
      const owner = (await linkStatusForHolder(await open(token, true))).owners.find((row) => row.displayName === 'Demo Status Owner Two')
      return owner?.progress
    }
    const text = JSON.stringify(baseline)
    expect(text).not.toMatch(REPORT_TYPES)
    expect(text).not.toMatch(WORDS)

    const officer = () => h.as('officer')
    const steps: Array<[string, () => Promise<unknown>]> = [
      ['risk assessed high', () => assessPartyRisk(officer(), { partyId: party.id, dealId: deal.id, pep: 'foreign', onboardingChannel: 'non_face_to_face', observations: [{ code: 'financial_profile_mismatch' }, { code: 'offshore_or_opaque_structure' }] })],
      ['hold on the company', () => recordDecision(officer(), { subjectType: 'party', subjectId: party.id, decision: 'hold', reason: 'Demo hold reason' })],
      ['hold on the deal', () => recordDecision(officer(), { subjectType: 'deal', subjectId: deal.id, decision: 'hold', reason: 'Demo hold reason' })],
      ['owner declined before sending', () => recordDecision(officer(), { subjectType: 'party', subjectId: ownerTwo, decision: 'decline', reason: 'Demo decline reason' })],
      ['suspicion flagged', () => flagSuspicion(officer(), { reportType: 'STR', dealId: deal.id, partyId: party.id, reason: 'Demo grounds' })],
      ['legal hold placed', () => placeLegalHold(officer(), { subjectType: 'party', subjectId: party.id, reason: 'Demo legal hold' })],
      ['proceed after enhanced checks', () => recordDecision(officer(), { subjectType: 'party', subjectId: party.id, decision: 'proceed_after_enhanced_checks', reason: 'Demo reason' })],
      ['proceed', () => recordDecision(officer(), { subjectType: 'party', subjectId: party.id, decision: 'proceed', reason: 'Demo reason' })],
      ['decline', () => recordDecision(officer(), { subjectType: 'party', subjectId: party.id, decision: 'decline', reason: 'Demo reason' })],
      ['exit the relationship', () => recordDecision(officer(), { subjectType: 'party', subjectId: party.id, decision: 'exit_relationship', reason: 'Demo reason' })],
      ['decline the deal', () => recordDecision(officer(), { subjectType: 'deal', subjectId: deal.id, decision: 'decline', reason: 'Demo reason' })],
    ]
    const applied: string[] = []
    for (const [name, step] of steps) {
      /* A state the engine refuses from here (for example proceed while a hold blocks) is skipped; the ones that apply are listed below. */
      if ((await code(step())) === 'no error') applied.push(name)
      const now = await linkStatusForHolder(await open(token, true))
      expect(now, `after "${name}"`).toEqual(baseline)
      expect(await flowOfOwner(), `owner after "${name}"`).toBe('waiting')
    }
    /* Every kind of state was reached: a rating, holds, a decline before sending, a report, a legal hold and final decisions. */
    for (const name of ['risk assessed high', 'hold on the company', 'hold on the deal', 'owner declined before sending', 'suspicion flagged', 'legal hold placed', 'decline']) expect(applied).toContain(name)

    /* Releasing the legal hold is a state too. */
    const holds = await h.host.store.legalHolds.list(REALTY)
    const live = holds.find((row) => row.subjectId === party.id)
    expect(live).toBeDefined()
    expect(await code(releaseLegalHold(officer(), { holdId: live!.id, reason: 'Demo release' }))).toBe('no error')
    expect(await linkStatusForHolder(await open(token, true))).toEqual(baseline)
  })

  it("the link flow's own owner list reads an owner from what they did, not from a decision on them", async () => {
    const agent = () => h.as('agent')
    const { deal } = await createDeal(agent(), { type: 'sale', emirate: 'Dubai', community: 'Demo Status Rise', unit: '3', tenure: 'freehold', priceAed: 1_000_000 })
    const { party } = await addParty(agent(), { dealId: deal.id, side: 'buyer', kind: 'company', displayName: 'Demo Rise Holdings', residenceCountry: 'AE', nationalityCountry: 'AE' })
    const { token } = await issuePartyLink(agent(), { partyId: party.id, dealId: deal.id })
    await giveLinkConsent(await open(token), { textVersion: LINK_CONSENT_VERSION, agreed: true })
    const owner = await declareOwner(await open(token), { parentPartyId: party.id, type: 'person', displayName: 'Demo Rise Owner', ownershipPercent: 100 })
    const before = await linkFlowView(await open(token))
    await recordDecision(h.as('officer'), { subjectType: 'party', subjectId: owner.ownerPartyId, decision: 'decline', reason: 'Demo reason' })
    const after = await linkFlowView(await open(token))
    expect(after.owners?.entities[0]?.owners[0]?.progress).toBe('waiting')
    expect(after).toEqual(before)
  })
})

describe('submitLinkFlowWithStatus', () => {
  it('keeps a committed send a success when the status read after it fails, and the page then shows the status on the used link', async () => {
    const agent = h.as('agent')
    const { deal } = await createDeal(agent, { type: 'sale', emirate: 'Dubai', community: 'Demo Status Walk', unit: '2', tenure: 'freehold', priceAed: 1_000_000 })
    const { party } = await addParty(agent, { dealId: deal.id, side: 'buyer', kind: 'individual', displayName: 'Demo Status Walker', residenceCountry: 'AE', nationalityCountry: 'AE' })
    const { token } = await issuePartyLink(agent, { partyId: party.id, dealId: deal.id })
    await giveLinkConsent(await open(token), { textVersion: LINK_CONSENT_VERSION, agreed: true })
    await runIdentityCheck(await open(token), { simulatedOutcome: 'pass' })
    await declareSourceOfFunds(await open(token), { sourceType: 'savings', amountAed: 1_000_000, description: 'Demo savings.' })
    const ctx = await open(token)
    /* The read after the send fails (a database hiccup): the send itself is already on the record. */
    const caller = ctx.caller as Extract<Ctx['caller'], { kind: 'link' }>
    const publicOrganisation = async (orgId: string) => {
      if ((await ctx.store.links.get(ctx.orgId, caller.linkId))?.usedAt !== null) throw new Error('Demo outage')
      return ctx.system.publicOrganisation(orgId)
    }
    const broken = { ...ctx, system: { ...ctx.system, publicOrganisation } } as Ctx
    expect(await submitLinkFlowWithStatus(broken)).toEqual({ submitted: true, status: null })
    /* Sent once: a second send is refused, and the used link opens the status page. */
    expect(await code(submitLinkFlow(await open(token, true)))).toBe('conflict')
    expect((await linkStatusForHolder(await open(token, true))).stepsSent).toContain('identity')
  })

  it('returns the status with the send when the read works', async () => {
    const agent = h.as('agent')
    const { deal } = await createDeal(agent, { type: 'sale', emirate: 'Dubai', community: 'Demo Status Way', unit: '3', tenure: 'freehold', priceAed: 1_000_000 })
    const { party } = await addParty(agent, { dealId: deal.id, side: 'buyer', kind: 'individual', displayName: 'Demo Status Wayfarer', residenceCountry: 'AE', nationalityCountry: 'AE' })
    const { token } = await issuePartyLink(agent, { partyId: party.id, dealId: deal.id })
    await giveLinkConsent(await open(token), { textVersion: LINK_CONSENT_VERSION, agreed: true })
    await runIdentityCheck(await open(token), { simulatedOutcome: 'pass' })
    await declareSourceOfFunds(await open(token), { sourceType: 'savings', amountAed: 1_000_000, description: 'Demo savings.' })
    const sent = await submitLinkFlowWithStatus(await open(token))
    expect(sent.submitted).toBe(true)
    expect(sent.status?.name).toBe('Demo Status Wayfarer')
  })
})
