/**
 * The file spine on an engagement as staff see it (brief 6.7; rule 3, no
 * tipping off). Parity pass, 10 December 2026.
 */
import { describe, expect, it } from 'vitest'
import { seededHarness, type Harness } from '../../test/harness'
import { addEngagementOwner, applyVerificationResult, checkEngagementParty, engagementForStaff, flagSuspicion, openEngagement, recordDecision, recordEngagementRedFlag, runScreening, startVerification } from './index'

async function engagement(h: Harness) {
  const staff = h.as('csp-staff')
  const opened = await openEngagement(staff, {
    serviceId: 'nominee_shareholder',
    title: 'Demo spine engagement',
    client: { kind: 'company', displayName: 'Demo Spine Holdings Ltd', residenceCountry: 'AE', nationalityCountry: 'AE' },
  })
  const { ownerPartyId } = await addEngagementOwner(staff, { engagementId: opened.engagementId, parentPartyId: opened.clientPartyId, kind: 'individual', displayName: 'Demo Spine Owner', ownershipPercent: 100 })
  await checkEngagementParty(staff, { engagementId: opened.engagementId, partyId: opened.clientPartyId })
  await checkEngagementParty(staff, { engagementId: opened.engagementId, partyId: ownerPartyId })
  return { ...opened, ownerPartyId }
}

describe('the staff spine on an engagement', () => {
  it('lists what staff did and the checks run, newest first, with a full hash each', async () => {
    const h = await seededHarness()
    const made = await engagement(h)
    const view = await engagementForStaff(h.as('csp-staff'), { engagementId: made.engagementId })
    const kinds = view.spine.map((entry) => entry.kind)
    for (const kind of ['engagement.opened', 'party.added', 'owner.added', 'verification.started', 'screening.run'] as const) expect(kinds).toContain(kind)
    expect(kinds).not.toContain('decision.recorded')
    expect(view.spine.every((entry) => /^[0-9a-f]{64}$/.test(entry.hash))).toBe(true)
    const times = view.spine.map((entry) => entry.at)
    expect(times).toEqual([...times].sort().reverse())
    expect(view.spine.find((entry) => entry.kind === 'engagement.opened')?.actor).toEqual({ kind: 'you' })
  })

  it('does not move when compliance records a red flag, a suspicion report or a hold', async () => {
    const h = await seededHarness()
    const made = await engagement(h)
    const before = (await engagementForStaff(h.as('csp-staff'), { engagementId: made.engagementId })).spine
    const officer = h.as('csp-officer')
    await recordEngagementRedFlag(officer, { engagementId: made.engagementId, flagId: 'csp.flag.TC-254', note: 'Demo officer note.' })
    await flagSuspicion(officer, { reportType: 'STR', dealId: made.engagementId, partyId: made.clientPartyId, reason: 'Demo officer note: grounds.' })
    await recordDecision(officer, { subjectType: 'deal', subjectId: made.engagementId, decision: 'hold', reason: 'Demo reason: held.' })
    expect((await engagementForStaff(h.as('csp-staff'), { engagementId: made.engagementId })).spine).toEqual(before)
  })

  it('shows a decline as the outcome staff see, by compliance, never by the officer name', async () => {
    const h = await seededHarness()
    const made = await engagement(h)
    await recordDecision(h.as('csp-officer'), { subjectType: 'deal', subjectId: made.engagementId, decision: 'decline', reason: 'Demo reason: declined.' })
    const view = await engagementForStaff(h.as('csp-staff'), { engagementId: made.engagementId })
    expect(view.outcome).toBe('declined')
    const decisions = view.spine.filter((entry) => entry.kind === 'decision.recorded')
    expect(decisions).toEqual([expect.objectContaining({ outcome: 'declined', actor: { kind: 'compliance' } })])
    expect(JSON.stringify(view.spine)).not.toMatch(/Hamdan|Demo reason/)
  })

  it('does not move when compliance screens the client again (review, 10 December 2026)', async () => {
    const h = await seededHarness()
    const made = await engagement(h)
    const before = (await engagementForStaff(h.as('csp-staff'), { engagementId: made.engagementId })).spine
    /* An officer looking into the file screens the client and the owner again, out of sight of staff. */
    h.now = new Date(h.now.getTime() + 60 * 60 * 1000)
    await runScreening(h.as('csp-officer'), { partyId: made.clientPartyId })
    await runScreening(h.as('csp-officer'), { partyId: made.ownerPartyId })
    expect((await engagementForStaff(h.as('csp-staff'), { engagementId: made.engagementId })).spine).toEqual(before)
  })

  it('never shows an identity check compliance started as "started by Compliance" (rule 3, question 199; surfaces pass)', async () => {
    const h = await seededHarness()
    const staff = h.as('csp-staff')
    const opened = await openEngagement(staff, {
      serviceId: 'nominee_shareholder',
      title: 'Demo officer check engagement',
      client: { kind: 'company', displayName: 'Demo Officer Check Ltd', residenceCountry: 'AE', nationalityCountry: 'AE' },
    })
    const before = (await engagementForStaff(staff, { engagementId: opened.engagementId })).spine
    /* The officer starts the client's identity check, out of sight of staff. */
    h.now = new Date(h.now.getTime() + 60 * 60 * 1000)
    const started = await startVerification(h.as('csp-officer'), { partyId: opened.clientPartyId })
    const during = (await engagementForStaff(staff, { engagementId: opened.engagementId })).spine
    expect(during).toEqual(before)
    expect(during.some((entry) => entry.kind === 'verification.started')).toBe(false)
    /* The provider's answer is what the page shows anyway: it appears, by identlayer, never by compliance. */
    await applyVerificationResult(h.as('csp-officer'), { verificationId: started.verificationId })
    const after = (await engagementForStaff(staff, { engagementId: opened.engagementId })).spine
    expect(after.some((entry) => entry.kind === 'verification.started')).toBe(false)
    expect(after.filter((entry) => entry.actor.kind === 'compliance')).toEqual([])
    expect(after.find((entry) => entry.kind === 'verification.passed' || entry.kind === 'verification.failed')?.actor).toEqual({ kind: 'system' })
    /* Staff's own check still shows, by them. */
    h.now = new Date(h.now.getTime() + 60 * 60 * 1000)
    await startVerification(staff, { partyId: opened.clientPartyId })
    const own = (await engagementForStaff(staff, { engagementId: opened.engagementId })).spine
    expect(own.filter((entry) => entry.kind === 'verification.started').map((entry) => entry.actor)).toEqual([{ kind: 'you' }])
  })

  it('adds nothing when compliance re-checks a person whose check passed and it passes again (review of the surfaces pass)', async () => {
    const h = await seededHarness()
    const staff = h.as('csp-staff')
    const opened = await openEngagement(staff, {
      serviceId: 'nominee_shareholder',
      title: 'Demo recheck engagement',
      client: { kind: 'company', displayName: 'Demo Recheck Ltd', residenceCountry: 'AE', nationalityCountry: 'AE' },
    })
    const own = await startVerification(staff, { partyId: opened.clientPartyId })
    await applyVerificationResult(staff, { verificationId: own.verificationId })
    const before = (await engagementForStaff(staff, { engagementId: opened.engagementId })).spine
    expect(before.filter((entry) => entry.kind === 'verification.passed')).toHaveLength(1)
    h.now = new Date(h.now.getTime() + 60 * 60 * 1000)
    const recheck = await startVerification(h.as('csp-officer'), { partyId: opened.clientPartyId })
    h.now = new Date(h.now.getTime() + 60 * 1000)
    /* The webhook's system actor fetches the answer, as in production. */
    await applyVerificationResult(h.asSystem(h.as('csp-officer').orgId, 'identity-webhook'), { verificationId: recheck.verificationId })
    expect((await engagementForStaff(staff, { engagementId: opened.engagementId })).spine).toEqual(before)
  })
})
