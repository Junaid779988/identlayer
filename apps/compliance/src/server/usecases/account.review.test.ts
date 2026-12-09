/**
 * The independent review of the account side: attacks on the ground rules
 * through the data layer, not only through the screens. Each test is a hole
 * the review found, written to fail before the fix.
 */
import { createSlidingWindowRateLimiter, EMERGENCY_EVENT, OFFICER_APPROVAL_EVENT, type Role } from '@identlayer/core'
import { beforeEach, describe, expect, it } from 'vitest'
import { seededHarness, type Harness } from '../../test/harness'
import { buildUserCtx } from '../ctx-factory'
import { DEMO_ORGS } from '../personas'
import {
  addParty,
  clientsForDesk,
  createDeal,
  deskClient,
  deskQueue,
  issuePartyLink,
  openPartyLink,
  recordConsent,
  recordDecision,
  reviewOfficerApproval,
  saveOrganisationDetails,
  chooseSector,
  setOrganisationEmergencyState,
  signUpOrganisation,
  submitOfficerApproval,
  UseCaseError,
  type Ctx,
} from './index'

const PDF = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34, 0x0a, 0x25, 0x25, 0x45, 0x4f, 0x46])
const REALTY = DEMO_ORGS.realty.id

let h: Harness
beforeEach(async () => {
  h = await seededHarness()
})

/** The code of a refusal, the error's name for anything thrown below the use-case, or `ok`. */
async function outcome(promise: Promise<unknown>): Promise<string> {
  try {
    await promise
    return 'ok'
  } catch (error) {
    if (error instanceof UseCaseError) return error.code
    return (error as Error).name
  }
}

function userCtx(userId: string, orgId: string, role: Role): Ctx {
  return buildUserCtx(h.base(), { userId, orgId, role, orgType: 'brokerage' })
}

async function newBrokerageWithUpload(email = 'owner@demo-review.test') {
  const { orgId, userId } = await signUpOrganisation({ system: h.system, accounts: h.gateways.accounts, now: h.now }, { name: 'Demo Review Owner', email, organisationName: 'Demo Review Brokerage' })
  const owner = userCtx(userId, orgId, 'owner')
  await saveOrganisationDetails(owner, { name: 'Demo Review Brokerage', tradeLicenceNumber: 'DEMO-TL-7001', licensingAuthority: 'Demo Licensing Authority', jurisdictionKind: 'mainland' })
  await chooseSector(owner, { sectorPackId: 'ae.real_estate' })
  const { submissionId } = await submitOfficerApproval(owner, { officer: { kind: 'new', name: 'Demo First Officer', email: `first.${email}` }, contentType: 'application/pdf', bytes: PDF })
  const first = await h.gateways.accounts.findByEmail(`first.${email}`)
  if (first === null) throw new Error('no officer')
  return { orgId, owner, submissionId, firstOfficerId: first.userId }
}

async function freshLink(persona: 'agent' = 'agent') {
  const { deal } = await createDeal(h.as(persona), { type: 'sale', emirate: 'Dubai', community: 'Demo Review Court', unit: '7', tenure: 'freehold', priceAed: 900_000 })
  const { party } = await addParty(h.as(persona), { dealId: deal.id, side: 'buyer', kind: 'individual', displayName: 'Demo Review Buyer', residenceCountry: 'AE', nationalityCountry: 'AE' })
  const link = await issuePartyLink(h.as(persona), { partyId: party.id, dealId: deal.id })
  const limiter = createSlidingWindowRateLimiter({ limit: 50, windowMs: 60_000, now: () => h.now.getTime() })
  const opened = await openPartyLink({ system: h.system, now: h.now, rateLimiter: limiter }, { token: link.token, clientKey: 'review' })
  if (!opened.ok) throw new Error(opened.reason)
  return { party, deal, holder: h.viaLink(opened.actor) }
}

describe('the officer approval cannot be forged from inside the organisation', () => {
  it('refuses an approval row written by the brokerage itself, through the store', async () => {
    const { orgId, owner, firstOfficerId } = await newBrokerageWithUpload()
    const forged = owner.store.officerApprovals.append(orgId, { userId: firstOfficerId, kind: 'officer', outsourced: false, moetApprovalReference: null, documentPath: null, approvedAt: h.now.toISOString() })
    expect(await outcome(forged)).not.toBe('ok')
    const officer = userCtx(firstOfficerId, orgId, 'officer')
    const { deal } = await createDeal(owner, { type: 'sale', emirate: 'Dubai', community: 'Demo Review Court', unit: '1', tenure: 'freehold', priceAed: 500_000 })
    expect(await outcome(recordDecision(officer, { subjectType: 'deal', subjectId: deal.id, decision: 'hold', reason: 'Demo reason' }))).toBe('blocked')
  })

  it('refuses the platform-only event kinds from anyone inside an organisation', async () => {
    const owner = h.as('owner')
    for (const kind of [OFFICER_APPROVAL_EVENT.approved, `${OFFICER_APPROVAL_EVENT.returnedPrefix}unreadable`, EMERGENCY_EVENT.active, EMERGENCY_EVENT.read_only, EMERGENCY_EVENT.suspended]) {
      const forged = owner.store.events.append(REALTY, { subjectType: 'organisation', subjectId: REALTY, kind, actor: 'user-demo-owner', summary: 'Forged', payloadHash: '0'.repeat(64), at: h.now.toISOString(), officerOnly: false })
      expect(await outcome(forged)).not.toBe('ok')
    }
  })

  it('lets only the approved officer decide: an officer replaced by a newer approved upload cannot', async () => {
    const { orgId, owner, submissionId, firstOfficerId } = await newBrokerageWithUpload()
    const admin = h.as('platform-admin')
    await reviewOfficerApproval(admin, { orgId, submissionId, outcome: 'approved' })
    const { deal } = await createDeal(owner, { type: 'sale', emirate: 'Dubai', community: 'Demo Review Court', unit: '2', tenure: 'freehold', priceAed: 500_000 })
    const first = userCtx(firstOfficerId, orgId, 'officer')
    expect(await outcome(recordDecision(first, { subjectType: 'deal', subjectId: deal.id, decision: 'hold', reason: 'Demo reason' }))).toBe('ok')

    const second = await submitOfficerApproval(owner, { officer: { kind: 'new', name: 'Demo Second Officer', email: 'second@demo-review.test' }, contentType: 'application/pdf', bytes: PDF })
    await reviewOfficerApproval(admin, { orgId, submissionId: second.submissionId, outcome: 'approved' })
    const secondId = (await h.gateways.accounts.findByEmail('second@demo-review.test'))?.userId ?? ''
    expect(await outcome(recordDecision(userCtx(secondId, orgId, 'officer'), { subjectType: 'deal', subjectId: deal.id, decision: 'hold', reason: 'Demo reason' }))).toBe('ok')
    expect(await outcome(recordDecision(userCtx(firstOfficerId, orgId, 'officer'), { subjectType: 'deal', subjectId: deal.id, decision: 'hold', reason: 'Demo reason' }))).toBe('not_permitted')
  })
})

describe('the emergency switch holds in the data layer, for every kind of actor', () => {
  it('stops a link holder and a webhook from writing to a read-only organisation', async () => {
    const { party, holder } = await freshLink()
    await setOrganisationEmergencyState(h.as('platform-admin'), { orgId: REALTY, state: 'read_only', reason: 'Demo reason: checking a reported problem' })
    expect(await outcome(recordConsent(holder, { partyId: party.id, kind: 'checks', textVersion: 'v1', locale: 'en', accepted: true }))).toBe('blocked')
    const system = h.asSystem(REALTY, 'webhook:sumsub')
    expect(await outcome(system.store.events.append(REALTY, { subjectType: 'party', subjectId: party.id, kind: 'verification.result', actor: 'system:webhook:sumsub', summary: 'Demo', payloadHash: '0'.repeat(64), at: h.now.toISOString(), officerOnly: false }))).toBe('blocked')
  })

  it('stops a signed-in person whose context was built around the page gate', async () => {
    await setOrganisationEmergencyState(h.as('platform-admin'), { orgId: REALTY, state: 'suspended', reason: 'Demo reason: account under review' })
    expect(await outcome(createDeal(h.as('agent'), { type: 'sale', emirate: 'Dubai', community: 'Demo Review Court', unit: '3', tenure: 'freehold', priceAed: 500_000 }))).toBe('not_permitted')
  })

  it('opens everything again once reinstated', async () => {
    const admin = h.as('platform-admin')
    await setOrganisationEmergencyState(admin, { orgId: REALTY, state: 'read_only', reason: 'Demo reason: checking a reported problem' })
    await setOrganisationEmergencyState(admin, { orgId: REALTY, state: 'active', reason: 'Demo reason: review finished' })
    expect(await outcome(createDeal(h.as('agent'), { type: 'sale', emirate: 'Dubai', community: 'Demo Review Court', unit: '4', tenure: 'freehold', priceAed: 500_000 }))).toBe('ok')
  })
})

describe('the desk and the platform stay inside their lanes', () => {
  it('keeps a client queue closed to a managed officer who is only assigned', async () => {
    /* The seed names the managed officer for Demo Estates. Assign them to Demo Realty without naming them. */
    await h.host.store.managedAssignments.insert(DEMO_ORGS.desk.id, { clientOrgId: REALTY, userId: 'user-demo-managed-officer', namedAsOfficer: false })
    const officer = h.as('managed-officer')
    const client = await deskClient(officer, { orgId: REALTY })
    expect(client.queue).toBeNull()
    expect((await deskQueue(officer)).items.some((row) => row.clientOrgId === REALTY)).toBe(false)
    /* The client list does not give the size of a queue that stays closed to them. */
    expect((await clientsForDesk(officer)).find((row) => row.orgId === REALTY)).toMatchObject({ namedAsOfficer: false, waiting: null, urgent: null })
    const realtyDeal = h.seed.deals.marinaGate
    expect(await outcome(recordDecision(h.as('managed-officer', REALTY), { subjectType: 'deal', subjectId: realtyDeal, decision: 'proceed', reason: 'Demo reason' }))).toBe('not_permitted')
  })

  it('never lets platform staff read a brokerage through their own context', async () => {
    expect(await outcome(Promise.resolve().then(() => h.as('platform-admin', REALTY)))).toBe('not_permitted')
    const admin = h.as('platform-admin')
    expect(await admin.store.parties.list(REALTY)).toEqual([])
    expect(await admin.store.events.list(admin.caller as never, REALTY)).toEqual([])
  })
})
