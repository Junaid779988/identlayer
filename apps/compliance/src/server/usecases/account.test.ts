/**
 * The account side: sign-up, onboarding with the officer approval upload,
 * the platform's check, billing without prices, the platform admin's views,
 * the emergency switch and the desk basics.
 */
import { OFFICER_APPROVAL_RETURN_REASONS, type Role } from '@identlayer/core'
import { beforeEach, describe, expect, it } from 'vitest'
import { seededHarness, type Harness } from '../../test/harness'
import { buildUserCtx } from '../ctx-factory'
import { createSupabaseAccounts } from '../gateways/accounts'
import { DEMO_ORGS } from '../personas'
import {
  addHandoffNote,
  addSampleDeal,
  approvalsForPlatform,
  billingOverview,
  chooseSector,
  choosePlan,
  completeOnboarding,
  deskClient,
  deskQueue,
  emergencyForPlatform,
  finishTeamStep,
  listsForPlatform,
  OFFICER_NOT_APPROVED,
  officerApprovalDocumentForPlatform,
  officerApprovalForOrg,
  onboardingForOwner,
  onboardingNextStep,
  openBillingPortal,
  packsForPlatform,
  platformOrganisation,
  platformOrganisations,
  plansForPlatform,
  recordDecision,
  reviewOfficerApproval,
  saveOrganisationDetails,
  setOrganisationEmergencyState,
  signUpOrganisation,
  startCheckout,
  submitOfficerApproval,
  usageForPlatform,
  UseCaseError,
  type Ctx,
} from './index'

/** The first bytes of a PDF, then filler: enough for the type check. */
const PDF = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34, 0x0a, 0x25, 0x25, 0x45, 0x4f, 0x46])

async function code(promise: Promise<unknown>): Promise<string> {
  try {
    await promise
    return 'ok'
  } catch (error) {
    if (error instanceof UseCaseError) return error.code
    throw error
  }
}

async function refusal(promise: Promise<unknown>): Promise<UseCaseError> {
  try {
    await promise
  } catch (error) {
    if (error instanceof UseCaseError) return error
    throw error
  }
  throw new Error('expected a refusal')
}

let h: Harness

beforeEach(async () => {
  h = await seededHarness()
})

function userCtx(userId: string, orgId: string, role: Role): Ctx {
  return buildUserCtx(h.base(), { userId, orgId, role, orgType: 'brokerage' })
}

async function signUp(email = 'owner@demo-brokerage.test', organisationName = 'Demo New Brokerage') {
  const result = await signUpOrganisation({ system: h.system, accounts: h.gateways.accounts, now: h.now }, { name: 'Demo New Owner', email, organisationName })
  return { ...result, owner: userCtx(result.userId, result.orgId, 'owner') }
}

async function throughOfficer(owner: Ctx) {
  await saveOrganisationDetails(owner, { name: 'Demo New Brokerage', tradeLicenceNumber: 'DEMO-TL-9001', licensingAuthority: 'Demo Licensing Authority', jurisdictionKind: 'mainland' })
  await chooseSector(owner, { sectorPackId: 'ae.real_estate' })
  const { submissionId } = await submitOfficerApproval(owner, { officer: { kind: 'new', name: 'Demo New Officer', email: 'officer@demo-brokerage.test' }, supervisorReference: 'DEMO-MOET-9001', contentType: 'application/pdf', bytes: PDF })
  const account = await h.gateways.accounts.findByEmail('officer@demo-brokerage.test')
  if (account === null) throw new Error('no officer account')
  return { submissionId, officerUserId: account.userId }
}

describe('sign-up', () => {
  it('creates the organisation, the account and the owner, and refuses the same email twice', async () => {
    const { orgId, userId, owner } = await signUp()
    expect(userId.startsWith('user-local-')).toBe(true)
    const view = await onboardingForOwner(owner)
    expect(view.organisation.name).toBe('Demo New Brokerage')
    expect(view.progress.next).toBe('organisation')
    expect((await h.host.store.memberships.list(orgId)).map((row) => row.role)).toEqual(['owner'])
    expect(await code(signUpOrganisation({ system: h.system, accounts: h.gateways.accounts, now: h.now }, { name: 'Demo Again', email: 'OWNER@demo-brokerage.test', organisationName: 'Demo Again' }))).toBe('conflict')
  })

  it('is not configured without the Supabase Auth seam, and writes nothing', async () => {
    const before = (await h.host.store.organisations.list()).length
    expect(await code(signUpOrganisation({ system: h.system, accounts: createSupabaseAccounts(), now: h.now }, { name: 'Demo X', email: 'x@demo.test', organisationName: 'Demo X' }))).toBe('not_configured')
    expect((await h.host.store.organisations.list()).length).toBe(before)
  })

  it('validates its input', async () => {
    expect(await code(signUpOrganisation({ system: h.system, accounts: h.gateways.accounts, now: h.now }, { name: 'D', email: 'not an email', organisationName: '' }))).toBe('invalid_input')
  })
})

describe('onboarding', () => {
  it('is resumable, step by step, and only for the owner', async () => {
    const { owner, orgId } = await signUp()
    expect(await code(chooseSector(owner, { sectorPackId: 'ae.real_estate' }))).toBe('blocked')
    await saveOrganisationDetails(owner, { name: 'Demo New Brokerage', tradeLicenceNumber: 'DEMO-TL-9001', licensingAuthority: 'Demo Licensing Authority', jurisdictionKind: 'mainland' })
    expect(await onboardingNextStep(owner)).toBe('sector')
    expect(await code(chooseSector(owner, { sectorPackId: 'ae.dpms' }))).toBe('invalid_input')
    await chooseSector(owner, { sectorPackId: 'ae.real_estate' })
    const view = await onboardingForOwner(owner)
    expect(view.progress.next).toBe('officer')
    expect(view.sectors.filter((sector) => sector.selectable).map((sector) => sector.id)).toEqual(['ae.real_estate'])
    /* The step shows the pack's rule and its sources. */
    expect(view.officer.rule?.sources.map((source) => (source.kind === 'confirmed' ? source.requirementId : 'unconfirmed'))).toEqual(['ER-087', 'ER-093', 'DG-083'])

    expect(await code(submitOfficerApproval(owner, { officer: { kind: 'new', name: 'Demo New Officer', email: 'officer@demo-brokerage.test' }, contentType: 'application/pdf', bytes: new Uint8Array([1, 2, 3]) }))).toBe('invalid_input')
    const { officerUserId } = await throughOfficerFrom(owner)
    expect((await h.host.store.memberships.list(orgId, { userId: officerUserId })).map((row) => row.role)).toEqual(['officer'])
    expect(await onboardingNextStep(owner)).toBe('team')
    expect(await code(submitOfficerApproval(owner, { officer: { kind: 'current' }, contentType: 'application/pdf', bytes: PDF }))).toBe('conflict')

    const officer = userCtx(officerUserId, orgId, 'officer')
    expect(await onboardingNextStep(officer)).toBeNull()
    expect(await code(onboardingForOwner(officer))).toBe('not_permitted')

    await finishTeamStep(owner)
    expect(await code(choosePlan(owner, { planId: 'developer' }))).toBe('invalid_input')
    expect(await code(completeOnboarding(owner))).toBe('blocked')
    await choosePlan(owner, { planId: 'brokerage' })
    await completeOnboarding(owner)
    expect((await onboardingForOwner(owner)).progress.completed).toBe(true)
    expect(await onboardingNextStep(owner)).toBeNull()
  })

  it('stores the approval document under a path built from its hash', async () => {
    const { owner, orgId } = await signUp()
    await throughOfficer(owner)
    const [row] = await h.host.store.officerApprovals.list(orgId)
    expect(row?.documentPath).toMatch(new RegExp(`^uploads/${orgId}/officer/[0-9a-f]{64}\\.pdf$`))
    expect(row?.approvedAt).toBeNull()
  })
})

async function throughOfficerFrom(owner: Ctx) {
  await saveOrganisationDetails(owner, { name: 'Demo New Brokerage', tradeLicenceNumber: 'DEMO-TL-9001', licensingAuthority: 'Demo Licensing Authority', jurisdictionKind: 'mainland' }).catch(() => undefined)
  const { submissionId } = await submitOfficerApproval(owner, { officer: { kind: 'new', name: 'Demo New Officer', email: 'officer@demo-brokerage.test' }, contentType: 'application/pdf', bytes: PDF })
  const account = await h.gateways.accounts.findByEmail('officer@demo-brokerage.test')
  if (account === null) throw new Error('no officer account')
  return { submissionId, officerUserId: account.userId }
}

describe('an organisation without an approved officer can work but cannot decide', () => {
  it('refuses a decision in plain words, then allows it once the platform accepts the upload', async () => {
    const { owner, orgId } = await signUp()
    const { submissionId, officerUserId } = await throughOfficer(owner)
    const { dealId } = await addSampleDeal(owner)
    expect((await addSampleDeal(owner)).dealId).toBe(dealId)
    const officer = userCtx(officerUserId, orgId, 'officer')
    expect((await officerApprovalForOrg(officer)).status).toBe('submitted')

    const refused = await refusal(recordDecision(officer, { subjectType: 'deal', subjectId: dealId, decision: 'hold', reason: 'Demo reason' }))
    expect(refused.code).toBe('blocked')
    expect(refused.details).toEqual([OFFICER_NOT_APPROVED])
    expect(await h.host.store.decisions.list(orgId)).toEqual([])

    const admin = h.as('platform-admin')
    const queue = await approvalsForPlatform(admin)
    expect(queue[0]).toMatchObject({ orgId, waiting: true })
    const document = await officerApprovalDocumentForPlatform(admin, { orgId, submissionId })
    expect(document.contentType).toBe('application/pdf')
    expect([...document.bytes]).toEqual([...PDF])
    await reviewOfficerApproval(admin, { orgId, submissionId, outcome: 'approved' })
    expect(await code(reviewOfficerApproval(admin, { orgId, submissionId, outcome: 'approved' }))).toBe('conflict')

    expect((await officerApprovalForOrg(officer)).mayDecide).toBe(true)
    await recordDecision(officer, { subjectType: 'deal', subjectId: dealId, decision: 'hold', reason: 'Demo reason' })
    expect((await h.host.store.decisions.list(orgId)).length).toBe(1)
  })

  it('returns an upload with a reason the owner sees, and takes a new one', async () => {
    const { owner, orgId } = await signUp()
    const { submissionId } = await throughOfficer(owner)
    const admin = h.as('platform-admin')
    expect(await code(reviewOfficerApproval(admin, { orgId, submissionId, outcome: 'returned', reason: 'made_up' as never }))).toBe('invalid_input')
    await reviewOfficerApproval(admin, { orgId, submissionId, outcome: 'returned', reason: 'not_signed' })
    const returned = await onboardingForOwner(owner)
    expect(returned.officer).toMatchObject({ status: 'returned', returnReason: 'not_signed', officerName: 'Demo New Officer' })
    await submitOfficerApproval(owner, { officer: { kind: 'current' }, contentType: 'application/pdf', bytes: PDF })
    expect((await onboardingForOwner(owner)).officer.status).toBe('submitted')
    expect(OFFICER_APPROVAL_RETURN_REASONS).toContain('not_signed')
  })

  it('keeps the platform check to platform staff', async () => {
    const { owner, orgId } = await signUp()
    const { submissionId } = await throughOfficer(owner)
    expect(await code(reviewOfficerApproval(owner, { orgId, submissionId, outcome: 'approved' }))).toBe('not_permitted')
    expect(await code(reviewOfficerApproval(h.as('officer'), { orgId, submissionId, outcome: 'approved' }))).toBe('not_permitted')
    expect(await code(officerApprovalDocumentForPlatform(h.as('managed-officer'), { orgId, submissionId }))).toBe('not_permitted')
  })

  it('leaves the seeded brokerages approved', async () => {
    expect((await officerApprovalForOrg(h.as('officer'))).mayDecide).toBe(true)
    expect((await officerApprovalForOrg(h.as('managed-officer', DEMO_ORGS.estates.id))).mayDecide).toBe(true)
    expect(await code(officerApprovalForOrg(h.as('agent')))).toBe('not_permitted')
  })
})

describe('billing', () => {
  it('shows plans with no invented price and keeps checkout and the portal closed', async () => {
    const overview = await billingOverview(h.as('owner'))
    expect(overview.plans.length).toBeGreaterThan(0)
    expect(overview.plans.every((plan) => plan.monthlyPriceAed === null)).toBe(true)
    expect(overview.plans.some((plan) => plan.nameKey === 'developer')).toBe(false)
    expect(overview).toMatchObject({ currentPlanId: 'brokerage', gateway: 'not_configured', checkoutOpen: false, invoices: [] })
    expect(overview.usage.verifications).toBeGreaterThanOrEqual(0)
    expect(await code(startCheckout(h.as('owner'), { planId: 'brokerage' }))).toBe('not_configured')
    expect(await code(startCheckout(h.as('owner'), { planId: 'nope' }))).toBe('invalid_input')
    expect(await code(openBillingPortal(h.as('owner')))).toBe('not_configured')
    expect(await code(billingOverview(h.as('agent')))).toBe('not_permitted')
    expect(await code(billingOverview(h.as('officer')))).toBe('not_permitted')
  })
})

describe('platform admin', () => {
  it('lists organisations, plans, usage, packs and lists, and is closed to everyone else', async () => {
    const admin = h.as('platform-admin')
    const orgs = await platformOrganisations(admin)
    expect(orgs.find((org) => org.id === DEMO_ORGS.realty.id)?.approval.status).toBe('approved')
    const detail = await platformOrganisation(admin, { orgId: DEMO_ORGS.realty.id })
    expect(detail.organisation.roles['officer']).toBe(1)
    expect(await code(platformOrganisation(admin, { orgId: 'org-missing' }))).toBe('not_found')

    const plans = await plansForPlatform(admin)
    expect(plans.find((row) => row.plan.id === 'brokerage')?.organisations).toBe(1)
    expect(plans.every((row) => row.plan.monthlyPriceAed === null)).toBe(true)

    const usage = await usageForPlatform(admin)
    expect(usage.unitCosts).toEqual({ verification: null, screening: null })
    expect(usage.rows.every((row) => row.verificationCost === null && row.totalCost === null)).toBe(true)

    const packs = await packsForPlatform(admin)
    const realEstate = packs.find((pack) => pack.id === 'ae.real_estate')
    expect(realEstate?.status).toBe('built')
    expect(realEstate?.rules).toBeGreaterThan(0)

    const lists = await listsForPlatform(admin)
    expect(lists.minEntryRatio).toBe(0.8)
    expect(lists.lists[0]).toMatchObject({ demo: true, ruleState: 'no_previous' })

    for (const persona of ['owner', 'officer', 'agent', 'managed-officer', 'developer-owner'] as const) {
      expect(await code(platformOrganisations(h.as(persona)))).toBe('not_permitted')
      expect(await code(usageForPlatform(h.as(persona)))).toBe('not_permitted')
    }
  })

  it('never carries party names, decisions or reports', async () => {
    const admin = h.as('platform-admin')
    const text = JSON.stringify([
      await platformOrganisations(admin),
      await platformOrganisation(admin, { orgId: DEMO_ORGS.realty.id }),
      await approvalsForPlatform(admin),
      await usageForPlatform(admin),
      await emergencyForPlatform(admin),
    ])
    for (const party of await h.host.store.parties.list(DEMO_ORGS.realty.id)) expect(text).not.toContain(party.displayName)
    expect(text).not.toMatch(/\b(REAR|STR|SAR)\b|report\.|decision\.|match/i)
  })

  it('suspends, sets read only and reinstates, with a written reason on the record', async () => {
    const admin = h.as('platform-admin')
    const realty = DEMO_ORGS.realty.id
    expect(await code(setOrganisationEmergencyState(admin, { orgId: realty, state: 'read_only', reason: 'short' }))).toBe('invalid_input')
    await setOrganisationEmergencyState(admin, { orgId: realty, state: 'read_only', reason: 'Demo reason: checking a reported problem' })
    expect(await h.system.emergencyState(realty)).toBe('read_only')
    expect(await code(setOrganisationEmergencyState(admin, { orgId: realty, state: 'read_only', reason: 'Demo reason: checking a reported problem' }))).toBe('conflict')
    await setOrganisationEmergencyState(admin, { orgId: realty, state: 'suspended', reason: 'Demo reason: account under review' })
    expect(await h.system.emergencyState(realty)).toBe('suspended')
    await setOrganisationEmergencyState(admin, { orgId: realty, state: 'active', reason: 'Demo reason: review finished' })
    expect(await h.system.emergencyState(realty)).toBe('active')
    const { log, organisations } = await emergencyForPlatform(admin)
    expect(log.map((entry) => entry.state)).toEqual(['active', 'suspended', 'read_only'])
    expect(log[0]?.reason).toBe('Demo reason: review finished')
    expect(organisations.some((org) => org.id === DEMO_ORGS.platform.id)).toBe(false)
    expect(await code(setOrganisationEmergencyState(admin, { orgId: DEMO_ORGS.platform.id, state: 'suspended', reason: 'Demo reason: not allowed' }))).toBe('invalid_input')
    expect(await code(setOrganisationEmergencyState(h.as('owner'), { orgId: realty, state: 'suspended', reason: 'Demo reason: not allowed' }))).toBe('not_permitted')
  })
})

describe('desk', () => {
  it('opens a client queue to its named officer, keeps notes on the desk record, and closes everyone else out', async () => {
    const officer = h.as('managed-officer')
    const queue = await deskQueue(officer)
    expect(queue.clientsNamed).toBe(1)
    expect(queue.items.every((row) => row.clientOrgId === DEMO_ORGS.estates.id)).toBe(true)
    const client = await deskClient(officer, { orgId: DEMO_ORGS.estates.id })
    expect(client).toMatchObject({ namedAsOfficer: true, officerApproved: true })
    expect(client.queue).not.toBeNull()

    await addHandoffNote(officer, { orgId: DEMO_ORGS.estates.id, note: 'Waiting on the bank letter for the open deal.' })
    const notes = (await deskClient(officer, { orgId: DEMO_ORGS.estates.id })).notes
    expect(notes).toHaveLength(1)
    expect(notes[0]).toMatchObject({ isYou: true, authorName: 'Fatima Demo' })
    /* The note is on the desk's record, officer-only, and nowhere in the client's. */
    const clientEvents = await h.host.store.events.list({ userId: 'user-demo-estates-owner', orgId: DEMO_ORGS.estates.id, role: 'owner', orgType: 'brokerage' }, DEMO_ORGS.estates.id)
    expect(clientEvents.some((event) => event.kind === 'desk.handoff_note')).toBe(false)

    expect(await code(deskClient(officer, { orgId: DEMO_ORGS.realty.id }))).toBe('not_found')
    expect(await code(addHandoffNote(officer, { orgId: DEMO_ORGS.realty.id, note: 'Not my client at all.' }))).toBe('not_found')
    expect(await code(deskQueue(h.asUser('user-demo-desk-owner')))).toBe('not_permitted')
    expect(await code(deskQueue(h.as('officer')))).toBe('not_permitted')
  })
})
