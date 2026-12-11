/**
 * Team invitations become memberships (open question 54; seats 129, 153):
 * pending record with a hashed single-use token, accepted after sign-up or
 * sign-in by the invited address only, refused when wrong, run out, used or
 * withdrawn; withdrawing frees the seat; two invitations at once never both
 * take the last seat. Local store; the database side is
 * packages/db/src/invitations.test.ts and
 * supabase/tests/99_team_invitations_and_states.sql.
 */
import { beforeEach, describe, expect, it } from 'vitest'
import { seededHarness, type Harness } from '../../test/harness'
import billingWords from '../../messages/en/billing.json'
import { DEMO_ORGS } from '../personas'
import { acceptInvitation, acceptInvitationBySignUp, invitationsForTeam, invitationView, inviteMember, seatsUsed, teamForOrg, refuseUnlessThroughInvitationDoor, UseCaseError, withdrawInvitation } from './index'

const ORG = DEMO_ORGS.realty.id

let h: Harness
beforeEach(async () => {
  h = await seededHarness()
})

async function failure(run: Promise<unknown>): Promise<{ code: string; details?: string[] }> {
  try {
    await run
    return { code: 'ok' }
  } catch (error) {
    if (error instanceof UseCaseError) return { code: error.code, ...(error.details !== undefined ? { details: [...error.details] } : {}) }
    throw error
  }
}

async function tokenFor(address: string): Promise<string> {
  const email = (await h.gateways.email.list()).filter((item) => item.tag === 'member_invite' && item.to === address).at(-1)
  const token = /\/invite\/([A-Za-z0-9_-]{43})/.exec(email?.text ?? '')?.[1]
  if (token === undefined) throw new Error('no invitation email')
  return token
}

const open = { hit: async () => ({ allowed: true, remaining: 1, resetAt: 0 }), size: () => 0 }
/** A pass from the invitation door, which every acceptance needs (doors pass). */
const pass = () => refuseUnlessThroughInvitationDoor({ door: { rateLimiter: open, clientKey: 'demo-address' } })
/** The page's state for a view: the door is always open in these tests. */
const viewState = (view: Awaited<ReturnType<typeof invitationView>>) => (view === null || view === 'rate_limited' ? view : view.state)
const deps = () => ({ system: h.system, accounts: h.gateways.accounts, now: h.now, door: { rateLimiter: open, clientKey: 'demo-address' } })

async function subscribeWithSeats(quantity: number) {
  await h.gateways.billingRecords.append({
    kind: 'subscription',
    orgId: ORG,
    sourceId: `evt_demo_${String(quantity)}`,
    customerId: 'cus_demo',
    subscriptionId: 'sub_demo',
    status: 'active',
    planId: 'brokerage',
    quantity,
    managedService: false,
    periodStart: '2026-12-01T00:00:00.000Z',
    periodEnd: '2027-01-01T00:00:00.000Z',
    observedAt: h.now.toISOString(),
  })
}

describe('invitations', () => {
  it('records a pending invitation that holds a seat, and stores neither the address nor the token', async () => {
    const before = await seatsUsed(h.as('owner'))
    const { invitationId } = await inviteMember(h.as('owner'), { email: 'demo.new.agent@demo.identlayer.test', role: 'agent' })
    expect(await seatsUsed(h.as('owner'))).toBe(before + 1)
    const team = await teamForOrg(h.as('owner'))
    expect(team.invitations).toEqual([expect.objectContaining({ id: invitationId, role: 'agent', state: 'pending' })])
    const token = await tokenFor('demo.new.agent@demo.identlayer.test')
    expect(JSON.stringify(team)).not.toContain(token)
    expect(JSON.stringify(await h.system.invitationsOf(ORG, h.now))).not.toContain('demo.new.agent')
    expect(await invitationView(deps(), token)).toEqual({ organisation: 'Demo Realty', organisationKind: 'brokerage', role: 'agent', state: 'pending' })
    expect(await invitationView(deps(), 'x'.repeat(43))).toBeNull()
    expect(await invitationView(deps(), 'not a token')).toBeNull()
  })

  it('becomes a membership of the inviting organisation with the invited role, once, after sign-up', async () => {
    await inviteMember(h.as('owner'), { email: 'demo.joiner@demo.identlayer.test', role: 'viewer' })
    const token = await tokenFor('demo.joiner@demo.identlayer.test')
    const joined = await acceptInvitationBySignUp(deps(), await pass(), { token, name: 'Demo Joiner', email: 'Demo.Joiner@demo.identlayer.test' })
    expect(joined).toMatchObject({ orgId: ORG, role: 'viewer' })
    const membership = (await h.host.store.memberships.list(ORG, { userId: joined.userId }))[0]
    expect(membership?.role).toBe('viewer')
    expect((await h.gateways.accounts.get(joined.userId))?.orgId).toBe(ORG)
    expect((await invitationsForTeam(h.as('owner')))[0]?.state).toBe('accepted')
    const events = await h.host.store.events.list({ userId: 'user-demo-owner', orgId: ORG, role: 'owner', orgType: 'brokerage' }, ORG)
    expect(events.filter((event) => event.kind === 'member.invitation_accepted' && event.actor === joined.userId)).toHaveLength(1)
    expect(events.filter((event) => event.kind === 'membership.added' && event.subjectId === membership?.id)).toHaveLength(1)
    expect((await h.host.store.events.verify(ORG)).ok).toBe(true)
    /* Single use: a second sign-up or a second acceptance is refused. */
    expect(await failure(acceptInvitationBySignUp(deps(), await pass(), { token, name: 'Demo Second', email: 'demo.second@demo.identlayer.test' }))).toEqual({ code: 'blocked', details: ['used'] })
    expect(await failure(acceptInvitation(deps(), await pass(), { token, userId: joined.userId, email: 'demo.joiner@demo.identlayer.test' }))).toEqual({ code: 'blocked', details: ['used'] })
  })

  it('accepts for a person already signed in with the invited address, and refuses another address', async () => {
    await inviteMember(h.as('owner'), { email: 'demo.existing@demo.identlayer.test', role: 'agent' })
    const token = await tokenFor('demo.existing@demo.identlayer.test')
    const other = await h.gateways.accounts.create({ orgId: DEMO_ORGS.estates.id, displayName: 'Demo Other', email: 'demo.other@demo.identlayer.test' })
    expect(await failure(acceptInvitation(deps(), await pass(), { token, userId: other.userId, email: 'demo.other@demo.identlayer.test' }))).toEqual({ code: 'blocked', details: ['wrong_email'] })
    expect(await failure(acceptInvitation(deps(), await pass(), { token, userId: other.userId, email: null }))).toEqual({ code: 'blocked', details: ['wrong_email'] })
    expect(await h.host.store.memberships.list(ORG, { userId: other.userId })).toEqual([])
    const existing = await h.gateways.accounts.create({ orgId: DEMO_ORGS.estates.id, displayName: 'Demo Existing', email: 'demo.existing@demo.identlayer.test' })
    expect(await acceptInvitation(deps(), await pass(), { token, userId: existing.userId, email: 'demo.existing@demo.identlayer.test' })).toEqual({ orgId: ORG, role: 'agent' })
    expect((await h.host.store.memberships.list(ORG, { userId: existing.userId }))[0]?.role).toBe('agent')
  })

  it('refuses a wrong address at sign-up and takes the new account back', async () => {
    await inviteMember(h.as('owner'), { email: 'demo.right@demo.identlayer.test', role: 'agent' })
    const token = await tokenFor('demo.right@demo.identlayer.test')
    expect(await failure(acceptInvitationBySignUp(deps(), await pass(), { token, name: 'Demo Wrong', email: 'demo.wrong@demo.identlayer.test' }))).toEqual({ code: 'blocked', details: ['wrong_email'] })
    expect(await h.gateways.accounts.findByEmail('demo.wrong@demo.identlayer.test')).toBeNull()
    expect((await invitationsForTeam(h.as('owner')))[0]?.state).toBe('pending')
  })

  it('refuses an invitation that has run out, and it stops holding a seat', async () => {
    await inviteMember(h.as('owner'), { email: 'demo.late@demo.identlayer.test', role: 'agent' })
    const token = await tokenFor('demo.late@demo.identlayer.test')
    const before = await seatsUsed(h.as('owner'))
    h.now = new Date(h.now.getTime() + 14 * 86_400_000)
    expect(await seatsUsed(h.as('owner'))).toBe(before - 1)
    expect(await failure(acceptInvitationBySignUp(deps(), await pass(), { token, name: 'Demo Late', email: 'demo.late@demo.identlayer.test' }))).toEqual({ code: 'blocked', details: ['expired'] })
    expect(viewState(await invitationView(deps(), token))).toBe('expired')
    /* The same address can be invited again. */
    expect(await inviteMember(h.as('owner'), { email: 'demo.late@demo.identlayer.test', role: 'agent' })).toMatchObject({ sent: true })
  })

  it('lets the owner or an admin withdraw a pending invitation: refused afterwards, and the seat is free', async () => {
    await subscribeWithSeats((await h.host.store.memberships.list(ORG)).length + 1)
    const { invitationId } = await inviteMember(h.as('owner'), { email: 'demo.withdrawn@demo.identlayer.test', role: 'agent' })
    expect(await failure(inviteMember(h.as('owner'), { email: 'demo.next@demo.identlayer.test', role: 'agent' }))).toEqual({ code: 'blocked', details: [billingWords.errors.seatsFull] })
    expect((await failure(withdrawInvitation(h.as('agent'), { invitationId }))).code).toBe('not_permitted')
    expect((await failure(withdrawInvitation(h.as('viewer'), { invitationId }))).code).toBe('not_permitted')
    expect((await failure(withdrawInvitation(h.as('developer-owner'), { invitationId }))).code).toBe('not_found')
    expect(await withdrawInvitation(h.as('owner'), { invitationId })).toEqual({ withdrawn: true })
    expect((await failure(withdrawInvitation(h.as('owner'), { invitationId }))).code).toBe('conflict')
    const token = await tokenFor('demo.withdrawn@demo.identlayer.test')
    expect(await failure(acceptInvitationBySignUp(deps(), await pass(), { token, name: 'Demo Withdrawn', email: 'demo.withdrawn@demo.identlayer.test' }))).toEqual({ code: 'blocked', details: ['withdrawn'] })
    expect(await inviteMember(h.as('owner'), { email: 'demo.next@demo.identlayer.test', role: 'agent' })).toMatchObject({ sent: true })
    const events = await h.host.store.events.list({ userId: 'user-demo-owner', orgId: ORG, role: 'owner', orgType: 'brokerage' }, ORG)
    expect(events.filter((event) => event.kind === 'member.invitation_withdrawn' && event.subjectId === invitationId)).toHaveLength(1)
  })

  it('never lets two invitations sent at once both take the last seat', async () => {
    await subscribeWithSeats((await h.host.store.memberships.list(ORG)).length + 1)
    const results = await Promise.all(
      ['demo.race.one@demo.identlayer.test', 'demo.race.two@demo.identlayer.test', 'demo.race.three@demo.identlayer.test'].map((email) => failure(inviteMember(h.as('owner'), { email, role: 'agent' }))),
    )
    expect(results.filter((item) => item.code === 'ok')).toHaveLength(1)
    expect(results.filter((item) => item.code === 'blocked')).toHaveLength(2)
    expect((await invitationsForTeam(h.as('owner'))).filter((item) => item.state === 'pending')).toHaveLength(1)
    /* Only the invitation that was made sent an email. */
    expect((await h.gateways.email.list()).filter((item) => item.tag === 'member_invite')).toHaveLength(1)
  })

  it('withdraws the invitation again when its email cannot be sent', async () => {
    const send = h.gateways.email.send.bind(h.gateways.email)
    h.gateways.email.send = async () => {
      throw new Error('demo outage')
    }
    await expect(inviteMember(h.as('owner'), { email: 'demo.unsent@demo.identlayer.test', role: 'agent' })).rejects.toThrow('demo outage')
    h.gateways.email.send = send
    expect((await invitationsForTeam(h.as('owner'))).map((item) => item.state)).toEqual(['withdrawn'])
  })

  it('keeps the list of invitations to the owner and admins', async () => {
    await inviteMember(h.as('owner'), { email: 'demo.listed@demo.identlayer.test', role: 'agent' })
    expect((await teamForOrg(h.as('agent'))).invitations).toEqual([])
    expect((await failure(invitationsForTeam(h.as('agent')))).code).toBe('not_permitted')
    expect((await failure(invitationsForTeam(h.as('officer')))).code).toBe('not_permitted')
  })

  it('answers an already member with conflict and changes nothing', async () => {
    await inviteMember(h.as('owner'), { email: 'demo.twice@demo.identlayer.test', role: 'agent' })
    const token = await tokenFor('demo.twice@demo.identlayer.test')
    const existing = await h.gateways.accounts.create({ orgId: ORG, displayName: 'Demo Twice', email: 'demo.twice@demo.identlayer.test' })
    await h.host.store.memberships.insert(ORG, { userId: existing.userId, role: 'viewer', mfaRequired: false })
    expect(await failure(acceptInvitation(deps(), await pass(), { token, userId: existing.userId, email: 'demo.twice@demo.identlayer.test' }))).toEqual({ code: 'conflict', details: ['already_member'] })
    expect((await invitationsForTeam(h.as('owner')))[0]?.state).toBe('pending')
  })
})

describe('invitations of a held organisation (review)', () => {
  for (const state of ['suspended', 'read_only'] as const) {
    it(`refuses an acceptance while the organisation is ${state}, adds no member, and the invitation still waits`, async () => {
      await inviteMember(h.as('owner'), { email: 'demo.held.joiner@demo.identlayer.test', role: 'agent' })
      const token = await tokenFor('demo.held.joiner@demo.identlayer.test')
      const person = await h.gateways.accounts.create({ orgId: ORG, displayName: 'Demo Held Joiner', email: 'demo.held.joiner@demo.identlayer.test' })
      expect(await h.system.setEmergencyState({ orgId: ORG, state, actorUserId: 'user-demo-platform-admin', at: h.now, reasonHash: 'a'.repeat(64) })).toBe('recorded')
      expect(await failure(acceptInvitation(deps(), await pass(), { token, userId: person.userId, email: 'demo.held.joiner@demo.identlayer.test' }))).toEqual({ code: 'blocked', details: ['unavailable'] })
      expect(await failure(acceptInvitationBySignUp(deps(), await pass(), { token, name: 'Demo Other Joiner', email: 'demo.held.joiner2@demo.identlayer.test' }))).toMatchObject({ code: 'blocked' })
      expect(await h.host.store.memberships.list(ORG, { userId: person.userId })).toEqual([])
      expect((await h.system.invitationsOf(ORG, h.now))[0]?.state).toBe('pending')
      expect(await h.system.setEmergencyState({ orgId: ORG, state: 'active', actorUserId: 'user-demo-platform-admin', at: h.now, reasonHash: 'a'.repeat(64) })).toBe('recorded')
      expect(await acceptInvitation(deps(), await pass(), { token, userId: person.userId, email: 'demo.held.joiner@demo.identlayer.test' })).toEqual({ orgId: ORG, role: 'agent' })
    })
  }
})

describe('accepting through Supabase Auth (signUpWithInvitation)', () => {
  const NEW_USER = '6c8f1c4f-7a2e-4d66-8b4f-3e2d1c0b9a81'
  async function signUp(email: string, log: string[]) {
    const { createNotConfiguredAuthProvider } = await import('../auth/provider')
    const { signUpWithInvitation } = await import('../auth/sign-up')
    const auth = { ...createNotConfiguredAuthProvider(), mode: 'supabase' as const, signUp: async () => ({ ok: true as const, userId: NEW_USER, needsConfirmation: true }) }
    const accounts = {
      ...h.gateways.accounts,
      async remove(userId: string) {
        log.push(`remove:${userId}`)
      },
    }
    await inviteMember(h.as('owner'), { email: 'demo.cloud.joiner@demo.identlayer.test', role: 'agent' })
    const token = await tokenFor('demo.cloud.joiner@demo.identlayer.test')
    return signUpWithInvitation({ system: h.system, accounts, auth, now: h.now, redirectTo: 'https://app.example.test/auth/callback' }, await pass(), { token, name: 'Demo Cloud Joiner', email, password: 'a long demo password' })
  }

  it('adds the membership for the person Supabase Auth created', async () => {
    const log: string[] = []
    expect(await signUp('demo.cloud.joiner@demo.identlayer.test', log)).toEqual({ orgId: ORG, userId: NEW_USER, needsConfirmation: true })
    expect((await h.host.store.memberships.list(ORG, { userId: NEW_USER }))[0]?.role).toBe('agent')
    expect(log).toEqual([])
  })

  it('takes the new person back out when the address is not the invited one, and the invitation still waits', async () => {
    const log: string[] = []
    expect(await failure(signUp('demo.someone.else@demo.identlayer.test', log))).toEqual({ code: 'blocked', details: ['wrong_email'] })
    expect(log).toEqual([`remove:${NEW_USER}`])
    expect(await h.host.store.memberships.list(ORG, { userId: NEW_USER })).toEqual([])
    expect((await invitationsForTeam(h.as('owner')))[0]?.state).toBe('pending')
  })
})
