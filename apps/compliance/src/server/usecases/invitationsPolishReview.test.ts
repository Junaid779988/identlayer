/**
 * Review of the team polish pass (10 December 2026), local store; the
 * database side is supabase/tests/99_team_polish_review.sql. Only the owner
 * appoints admins (memberships policies, 20261208100400_hardening.sql
 * section 3), so routing every member through invitations (open question
 * 153) must not let an admin make an admin: not by inviting one, not by
 * resending the owner's admin invitation (which would make the admin its
 * sender), and an admin learns nothing about that invitation's address.
 */
import { beforeEach, describe, expect, it } from 'vitest'
import { callerOf, seededHarness, type Harness } from '../../test/harness'
import { buildUserCtx } from '../ctx-factory'
import { DEMO_ORGS } from '../personas'
import { changeRole, inviteMember, resendInvitation, teamForOrg, UseCaseError } from './index'

const ORG = DEMO_ORGS.realty.id
const ADDRESS = 'demo.review.admin@demo.identlayer.test'

let h: Harness
beforeEach(async () => {
  h = await seededHarness()
})

async function code(run: Promise<unknown>): Promise<string> {
  try {
    await run
    return 'ok'
  } catch (error) {
    if (error instanceof UseCaseError) return error.code
    throw error
  }
}

async function anAdmin() {
  const row = (await h.host.store.memberships.list(ORG, { userId: 'user-demo-agent-2' }))[0]
  if (row === undefined) throw new Error('no membership')
  await changeRole(h.as('owner'), { membershipId: row.id, role: 'admin' })
  return buildUserCtx(h.base(), { ...callerOf('user-demo-agent-2'), role: 'admin' })
}

describe('only the owner appoints admins, through invitations too', () => {
  it('refuses an admin inviting an admin, and writes and sends nothing', async () => {
    const admin = await anAdmin()
    const before = (await teamForOrg(h.as('owner'))).invitations.length
    expect(await code(inviteMember(admin, { email: ADDRESS, role: 'admin' }))).toBe('not_permitted')
    expect((await teamForOrg(h.as('owner'))).invitations).toHaveLength(before)
    expect((await h.gateways.email.list()).filter((item) => item.to.toLowerCase() === ADDRESS)).toHaveLength(0)
    expect(await code(inviteMember(admin, { email: ADDRESS, role: 'agent' }))).toBe('ok')
  })

  it('refuses an admin resending the owner\'s admin invitation, whether or not the address is right', async () => {
    const admin = await anAdmin()
    const { invitationId } = await inviteMember(h.as('owner'), { email: ADDRESS, role: 'admin' })
    expect(await code(resendInvitation(admin, { invitationId, email: 'demo.wrong@demo.identlayer.test' }))).toBe('not_permitted')
    expect(await code(resendInvitation(admin, { invitationId, email: ADDRESS }))).toBe('not_permitted')
    const still = (await teamForOrg(h.as('owner'))).invitations.find((row) => row.id === invitationId)
    expect(still?.state).toBe('pending')
    expect(await code(resendInvitation(h.as('owner'), { invitationId, email: ADDRESS }))).toBe('ok')
  })

  it('refuses an admin making a viewer an admin', async () => {
    const admin = await anAdmin()
    const viewer = (await h.host.store.memberships.list(ORG)).find((row) => row.role === 'viewer')
    if (viewer === undefined) throw new Error('no viewer')
    expect(await code(changeRole(admin, { membershipId: viewer.id, role: 'admin' }))).not.toBe('ok')
    expect((await h.host.store.memberships.get(ORG, viewer.id))?.role).toBe('viewer')
  })
})
