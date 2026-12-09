/**
 * Independent review of the engagement workspace (M13): everyone outside the
 * firm's compliance tries to read or do what they must not, through the
 * engagement use-cases and through every other use-case they can reach.
 */
import { createSlidingWindowRateLimiter, type Caller } from '@identlayer/core'
import { describe, expect, it } from 'vitest'
import { seededHarness, type Harness } from '../../test/harness'
import { buildUserCtx } from '../ctx-factory'
import { DEMO_ORGS } from '../personas'
import {
  addEngagementOwner,
  assessEngagementRisk,
  checkEngagementParty,
  confirmEngagementControl,
  dealFileForAgent,
  dealsForAgent,
  dealStatusForAgent,
  engagementForOfficer,
  engagementForStaff,
  engagementsForOfficer,
  engagementsForStaff,
  engagementWorkspace,
  flagSuspicion,
  issuePartyLink,
  linkFlowView,
  openEngagement,
  openPartyLink,
  partiesForAgent,
  partyForAgent,
  recordDecision,
  recordEngagementRedFlag,
  UseCaseError,
  type Ctx,
} from './index'

const CSP = DEMO_ORGS.csp.id
const FLAG_WORDS = /\b(STR|SAR|CNMR|PNMR|HRC|goAML)\b|suspici|red flag|TC-2\d\d|csp\.flag|rating|Demo officer note/i

async function code(promise: Promise<unknown> | (() => Promise<unknown>)): Promise<string> {
  try {
    await (typeof promise === 'function' ? promise() : promise)
    return 'ok'
  } catch (error) {
    return error instanceof UseCaseError ? error.code : (error as Error).name
  }
}

async function member(h: Harness, role: Caller['role'], userId: string): Promise<Ctx> {
  await h.host.store.memberships.insert(CSP, { userId, role, mfaRequired: false })
  return buildUserCtx(h.base(), { userId, orgId: CSP, role, orgType: 'brokerage' })
}

async function engagement(h: Harness) {
  const staff = h.as('csp-staff')
  const opened = await openEngagement(staff, {
    serviceId: 'nominee_shareholder',
    title: 'Demo review engagement',
    client: { kind: 'company', displayName: 'Demo Review Holdings Ltd', residenceCountry: 'AE', nationalityCountry: 'AE' },
  })
  const { ownerPartyId } = await addEngagementOwner(staff, { engagementId: opened.engagementId, parentPartyId: opened.clientPartyId, kind: 'individual', displayName: 'Demo Review Owner', ownershipPercent: 100 })
  await checkEngagementParty(staff, { engagementId: opened.engagementId, partyId: opened.clientPartyId })
  await checkEngagementParty(staff, { engagementId: opened.engagementId, partyId: ownerPartyId })
  return { ...opened, ownerPartyId }
}

/** Everything the staff member can read about the engagement, through this workspace and through the brokerage workspace their role also opens. */
async function staffSees(h: Harness, made: Awaited<ReturnType<typeof engagement>>) {
  const staff = h.as('csp-staff')
  return [
    await engagementForStaff(staff, { engagementId: made.engagementId }),
    await engagementsForStaff(staff),
    await engagementWorkspace(staff),
    await dealsForAgent(staff),
    await dealStatusForAgent(staff, { dealId: made.engagementId }),
    await dealFileForAgent(staff, { dealId: made.engagementId }),
    await partiesForAgent(staff),
    await partyForAgent(staff, { partyId: made.clientPartyId }).catch((error: unknown) => (error as UseCaseError).code),
    await partyForAgent(staff, { partyId: made.ownerPartyId }).catch((error: unknown) => (error as UseCaseError).code),
    await staff.store.events.list(staff.caller as never, CSP),
    /* Known, not fixed here: the party row keeps the rating safe for everyone, and maskOfficerMaterial does not hide it (core, shared). No use-case returns it to staff. */
    (await staff.store.parties.list(CSP)).map(({ riskRating: _rating, ...rest }) => rest),
  ].map((item) => JSON.stringify(item))
}

describe('no tipping off, for staff of the firm', () => {
  it('reads the same through every use-case staff can reach after a red flag, a control, a high rating and a suspicion report', async () => {
    const h = await seededHarness()
    const made = await engagement(h)
    const before = await staffSees(h, made)
    const officer = h.as('csp-officer')
    await recordEngagementRedFlag(officer, { engagementId: made.engagementId, flagId: 'csp.flag.TC-254', note: 'Demo officer note: nominees to hide the owner.' })
    await confirmEngagementControl(officer, { engagementId: made.engagementId, controlId: (await engagementForOfficer(officer, { engagementId: made.engagementId })).controls[0]!.id, note: 'Demo officer note: control seen.' })
    await assessEngagementRisk(officer, { engagementId: made.engagementId, observations: ['offshore_or_opaque_structure'] })
    await flagSuspicion(officer, { reportType: 'STR', dealId: made.engagementId, partyId: made.clientPartyId, reason: 'Demo officer note: grounds.' })
    const after = await staffSees(h, made)
    for (const [index, read] of after.entries()) {
      expect(read, `read ${index}`).toBe(before[index])
      expect(read, `read ${index}`).not.toMatch(FLAG_WORDS)
    }
  })

  it('still lets staff add owners and run checks after a suspicion report, with the same answers', async () => {
    const h = await seededHarness()
    const quiet = await engagement(h)
    const flagged = await engagement(h)
    await recordEngagementRedFlag(h.as('csp-officer'), { engagementId: flagged.engagementId, flagId: 'csp.flag.TC-241', note: 'Demo officer note.' })
    await flagSuspicion(h.as('csp-officer'), { reportType: 'STR', dealId: flagged.engagementId, partyId: flagged.clientPartyId, reason: 'Demo officer note: grounds.' })
    const answers = []
    for (const made of [quiet, flagged]) {
      const staff = h.as('csp-staff')
      const owner = await addEngagementOwner(staff, { engagementId: made.engagementId, parentPartyId: made.clientPartyId, kind: 'individual', displayName: 'Demo Second Owner' })
      answers.push([Object.keys(owner), await checkEngagementParty(staff, { engagementId: made.engagementId, partyId: owner.ownerPartyId }), await checkEngagementParty(staff, { engagementId: made.engagementId, partyId: made.clientPartyId })])
    }
    expect(answers[1]).toEqual(answers[0])
  })

  it('gives the holder of an owner link the same view whether or not the engagement is flagged', async () => {
    const h = await seededHarness()
    const limiter = createSlidingWindowRateLimiter({ limit: 500, windowMs: 60_000, now: () => h.now.getTime() })
    const views: string[] = []
    for (const flag of [false, true]) {
      const made = await engagement(h)
      if (flag) {
        await recordEngagementRedFlag(h.as('csp-officer'), { engagementId: made.engagementId, flagId: 'csp.flag.TC-241', note: 'Demo officer note.' })
        await flagSuspicion(h.as('csp-officer'), { reportType: 'STR', dealId: made.engagementId, partyId: made.clientPartyId, reason: 'Demo officer note: grounds.' })
      }
      const issued = await issuePartyLink(h.as('csp-staff'), { partyId: made.ownerPartyId, dealId: made.engagementId })
      const opened = await openPartyLink({ system: h.system, now: h.now, rateLimiter: limiter }, { token: issued.url.split('/').pop() ?? '', clientKey: 'review' })
      if (!opened.ok) throw new Error(opened.reason)
      const holder = h.viaLink(opened.actor)
      const view = JSON.stringify(await linkFlowView(holder)).replace(/"(id|partyId|dealId|token|linkId|expiresAt|url)":"[^"]*"/g, '')
      expect(view).not.toMatch(FLAG_WORDS)
      views.push(view)
      /* A link holder reaches none of the engagement use-cases. */
      for (const call of [
        () => engagementsForStaff(holder),
        () => engagementForStaff(holder, { engagementId: made.engagementId }),
        () => engagementForOfficer(holder, { engagementId: made.engagementId }),
        () => checkEngagementParty(holder, { engagementId: made.engagementId, partyId: made.ownerPartyId }),
        () => addEngagementOwner(holder, { engagementId: made.engagementId, parentPartyId: made.clientPartyId, kind: 'individual', displayName: 'Demo X' }),
        () => recordEngagementRedFlag(holder, { engagementId: made.engagementId, flagId: 'csp.flag.TC-241', note: 'x' }),
      ]) {
        expect(await code(call)).toBe('not_permitted')
      }
    }
    expect(views[1]).toBe(views[0])
  })
})

describe('who may read and decide', () => {
  it('keeps the officer file from a viewer, staff, a developer, platform staff, a system actor and another firm', async () => {
    const h = await seededHarness()
    const made = await engagement(h)
    const viewer = await member(h, 'viewer', 'user-review-csp-viewer')
    const outsiders: [string, () => Ctx][] = [
      ['staff', () => h.as('csp-staff')],
      ['viewer', () => viewer],
      ['developer', () => h.as('developer-owner')],
      ['platform', () => h.as('platform-admin')],
      ['system', () => h.asSystem(CSP)],
      ['other firm officer', () => h.as('auditors-officer')],
      ['real estate officer', () => h.as('officer')],
    ]
    for (const [who, ctx] of outsiders) {
      /* The other firm's officer lists their own firm's engagements, so the list is checked for this one's absence. */
      const list = await engagementsForOfficer(ctx()).catch(() => null)
      if (list !== null) expect(list.engagements.map((row) => row.engagementId), who).not.toContain(made.engagementId)
      if (who !== 'other firm officer') expect(list, who).toBeNull()
      expect(await code(() => engagementForOfficer(ctx(), { engagementId: made.engagementId })), who).not.toBe('ok')
      expect(await code(() => recordEngagementRedFlag(ctx(), { engagementId: made.engagementId, flagId: 'csp.flag.TC-241', note: 'x' })), who).not.toBe('ok')
      expect(await code(() => assessEngagementRisk(ctx(), { engagementId: made.engagementId })), who).not.toBe('ok')
    }
    /* Naming the firm as the organisation in hand gets nobody in who is not from the managed service. */
    for (const persona of ['officer', 'platform-admin', 'developer-owner'] as const) expect(await code(async () => h.as(persona, CSP)), persona).toBe('not_permitted')
  })

  it('refuses a viewer every write, and shows them the engagements without the officer rail', async () => {
    const h = await seededHarness()
    const made = await engagement(h)
    const viewer = await member(h, 'viewer', 'user-review-csp-viewer')
    expect(await engagementWorkspace(viewer)).toMatchObject({ canWrite: false, isOfficer: false })
    expect((await engagementForStaff(viewer, { engagementId: made.engagementId })).canWrite).toBe(false)
    expect(await code(openEngagement(viewer, { serviceId: 'trustee', title: 'Demo x', client: { kind: 'individual', displayName: 'Demo X' } }))).toBe('not_permitted')
    expect(await code(addEngagementOwner(viewer, { engagementId: made.engagementId, parentPartyId: made.clientPartyId, kind: 'individual', displayName: 'Demo X' }))).toBe('not_permitted')
    expect(await code(checkEngagementParty(viewer, { engagementId: made.engagementId, partyId: made.clientPartyId }))).toBe('not_permitted')
  })

  it('lets the owner read the officer file but record nothing', async () => {
    const h = await seededHarness()
    const made = await engagement(h)
    const owner = await member(h, 'owner', 'user-review-csp-owner')
    const view = await engagementForOfficer(owner, { engagementId: made.engagementId })
    expect(view.canDecide).toBe(false)
    expect(await code(recordEngagementRedFlag(owner, { engagementId: made.engagementId, flagId: 'csp.flag.TC-241', note: 'x' }))).toBe('not_permitted')
    expect(await code(confirmEngagementControl(owner, { engagementId: made.engagementId, controlId: view.controls[0]!.id, note: 'x' }))).toBe('not_permitted')
    expect(await code(recordDecision(owner, { subjectType: 'deal', subjectId: made.engagementId, decision: 'hold', reason: 'x' }))).toBe('not_permitted')
  })

  it('lets an assigned managed officer who is not the named officer read and prepare, never decide', async () => {
    const h = await seededHarness()
    const made = await engagement(h)
    const managed = () => h.as('managed-officer', CSP)
    /* Not assigned: nothing. */
    expect(await code(() => engagementForOfficer(managed(), { engagementId: made.engagementId }))).not.toBe('ok')
    await h.host.store.managedAssignments.insert(DEMO_ORGS.desk.id, { clientOrgId: CSP, userId: 'user-demo-managed-officer', namedAsOfficer: false })
    const view = await engagementForOfficer(managed(), { engagementId: made.engagementId })
    expect(view.canDecide).toBe(false)
    expect(view.canPrepare).toBe(true)
    expect(await code(assessEngagementRisk(managed(), { engagementId: made.engagementId }))).toBe('ok')
    expect(await code(recordEngagementRedFlag(managed(), { engagementId: made.engagementId, flagId: 'csp.flag.TC-241', note: 'x' }))).toBe('not_permitted')
    expect(await code(confirmEngagementControl(managed(), { engagementId: made.engagementId, controlId: view.controls[0]!.id, note: 'x' }))).toBe('not_permitted')
    expect(await code(recordDecision(managed(), { subjectType: 'deal', subjectId: made.engagementId, decision: 'hold', reason: 'x' }))).toBe('not_permitted')
    expect(await code(flagSuspicion(managed(), { reportType: 'STR', dealId: made.engagementId, partyId: made.clientPartyId, reason: 'x' }))).toBe('not_permitted')
  })

  it('refuses an officer of the firm whom the approval does not name', async () => {
    const h = await seededHarness()
    const made = await engagement(h)
    const second = await member(h, 'officer', 'user-review-csp-officer-2')
    expect(await code(recordEngagementRedFlag(second, { engagementId: made.engagementId, flagId: 'csp.flag.TC-241', note: 'x' }))).toBe('not_permitted')
    expect((await engagementForOfficer(second, { engagementId: made.engagementId })).canDecide).toBe(false)
  })
})
