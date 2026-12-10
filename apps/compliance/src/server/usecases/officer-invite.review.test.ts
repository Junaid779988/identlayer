/**
 * Review of the invited officer (bound store coverage, part 6). Naming a new
 * officer sends an invitation (in supabase mode, an email from Supabase Auth)
 * and adds a membership. A step that can fail without the officer, storing
 * the approval document, ran after the invitation: when it failed, the
 * invited person was left as an officer of the organisation with no approval,
 * and the owner could neither invite the same email again ("taken") nor name
 * them as the current officer (no approval names them). So the document is
 * stored first, and a failure there sends no invitation and writes nothing.
 *
 * The team page (/app/team) is where the owner sees who their officer is. It
 * listed every approval row, so an upload and the platform's acceptance of it
 * showed as two officers, one "Approval not recorded yet"; and it named only
 * the demo personas, so in supabase mode every member was "Name not on file".
 */
import { beforeEach, describe, expect, it } from 'vitest'
import { seededHarness, type Harness } from '../../test/harness'
import { buildUserCtx } from '../ctx-factory'
import { chooseSector, reviewOfficerApproval, saveOrganisationDetails, signUpOrganisation, submitOfficerApproval, teamForOrg, UseCaseError } from './index'

const PDF = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34, 0x0a, 0x25, 0x25, 0x45, 0x4f, 0x46])
const OFFICER_EMAIL = 'officer@demo-invite.test'

let h: Harness

beforeEach(async () => {
  h = await seededHarness()
})

async function code(promise: Promise<unknown>): Promise<string> {
  try {
    await promise
    return 'ok'
  } catch (error) {
    return error instanceof UseCaseError ? error.code : 'error'
  }
}

describe('naming a new officer', () => {
  it('sends no invitation and writes nothing when the approval document cannot be stored, and can be tried again', async () => {
    const { orgId, userId } = await signUpOrganisation({ system: h.system, accounts: h.gateways.accounts, now: h.now }, { name: 'Demo Invite Owner', email: 'owner@demo-invite.test', organisationName: 'Demo Invite Brokerage' })
    const caller = { userId, orgId, role: 'owner' as const, orgType: 'brokerage' as const }
    const owner = buildUserCtx(h.base(), caller)
    await saveOrganisationDetails(owner, { name: 'Demo Invite Brokerage', tradeLicenceNumber: 'DEMO-TL-9301', licensingAuthority: 'Demo Licensing Authority', jurisdictionKind: 'mainland' })
    await chooseSector(owner, { sectorPackId: 'ae.real_estate' })

    const invited: string[] = []
    const accounts = { ...h.gateways.accounts, create: async (input: Parameters<typeof h.gateways.accounts.create>[0]) => (invited.push(input.email), h.gateways.accounts.create(input)) }
    const broken = buildUserCtx({ ...h.base(), gateways: { ...h.gateways, accounts, storage: { ...h.gateways.storage, put: async () => Promise.reject(new Error('Demo storage is down')) } } }, caller)
    const submit = (ctx: typeof owner) => submitOfficerApproval(ctx, { officer: { kind: 'new', name: 'Demo Invite Officer', email: OFFICER_EMAIL }, contentType: 'application/pdf', bytes: PDF, supervisorReference: 'DEMO-MOET-9301' })

    expect(await code(submit(broken))).not.toBe('ok')
    expect(invited).toEqual([])
    expect(await h.gateways.accounts.findByEmail(OFFICER_EMAIL)).toBeNull()
    expect((await h.host.store.memberships.list(orgId)).map((row) => row.role)).toEqual(['owner'])
    expect(await h.host.store.officerApprovals.list(orgId)).toEqual([])

    /* With storage back, the owner names the same person: nothing is left in the way. */
    expect(await code(submit(owner))).toBe('ok')
    const officer = await h.gateways.accounts.findByEmail(OFFICER_EMAIL)
    expect(officer).not.toBeNull()
    expect((await h.host.store.memberships.list(orgId, { userId: officer?.userId ?? '' })).map((row) => row.role)).toEqual(['officer'])
  })
})

describe('the team page after a real onboarding', () => {
  it('shows one officer, approved, and every member by the name the accounts gateway holds', async () => {
    const { orgId, userId } = await signUpOrganisation({ system: h.system, accounts: h.gateways.accounts, now: h.now }, { name: 'Demo Team Owner', email: 'owner@demo-team.test', organisationName: 'Demo Team Brokerage' })
    const owner = buildUserCtx(h.base(), { userId, orgId, role: 'owner', orgType: 'brokerage' })
    await saveOrganisationDetails(owner, { name: 'Demo Team Brokerage', tradeLicenceNumber: 'DEMO-TL-9302', licensingAuthority: 'Demo Licensing Authority', jurisdictionKind: 'mainland' })
    await chooseSector(owner, { sectorPackId: 'ae.real_estate' })
    const { submissionId } = await submitOfficerApproval(owner, { officer: { kind: 'new', name: 'Demo Team Officer', email: 'officer@demo-team.test' }, contentType: 'application/pdf', bytes: PDF })

    const waiting = await teamForOrg(owner)
    expect(waiting.officers).toEqual([expect.objectContaining({ kind: 'officer', name: 'Demo Team Officer', approvedAt: null })])

    await reviewOfficerApproval(h.as('platform-admin'), { orgId, submissionId, outcome: 'approved' })
    const team = await teamForOrg(owner)
    /* The upload and its acceptance are one officer, approved. */
    expect(team.officers).toHaveLength(1)
    expect(team.officers[0]).toMatchObject({ kind: 'officer', name: 'Demo Team Officer' })
    expect(team.officers[0]?.approvedAt).not.toBeNull()
    expect(team.members.map((member) => member.name).sort()).toEqual(['Demo Team Officer', 'Demo Team Owner'])
  })
})
