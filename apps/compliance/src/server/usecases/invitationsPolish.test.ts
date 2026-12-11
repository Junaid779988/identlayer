/**
 * Team polish pass (10 December 2026), local store; the database side is
 * supabase/tests/99_team_polish.sql:
 *  - "Resend" gives a pending invitation a new token: the old link stops
 *    working, the seat count does not move, one email per resend;
 *  - an invitation is withdrawn, with an event, when the person who sent it
 *    leaves or is no longer an owner or admin;
 *  - expected payment methods are written once, and the agent sees them.
 */
import { ExpectedPaymentMethodsWrittenError } from '@identlayer/core'
import { beforeEach, describe, expect, it } from 'vitest'
import { callerOf, seededHarness, type Harness } from '../../test/harness'
import { buildUserCtx } from '../ctx-factory'
import { DEMO_ORGS } from '../personas'
import { INVITATION_EVENT } from '../system-account'
import { acceptInvitation, changeRole, createDeal, dealFileForAgent, invitationView, inviteMember, resendInvitation, seatsUsed, teamForOrg, refuseUnlessThroughInvitationDoor, UseCaseError } from './index'

const ORG = DEMO_ORGS.realty.id
const ADDRESS = 'demo.resend@demo.identlayer.test'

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

async function invites(address: string) {
  return (await h.gateways.email.list()).filter((item) => item.tag === 'member_invite' && item.to.toLowerCase() === address)
}

async function tokenFor(address: string): Promise<string> {
  const token = /\/invite\/([A-Za-z0-9_-]{43})/.exec((await invites(address)).at(-1)?.text ?? '')?.[1]
  if (token === undefined) throw new Error('no invitation email')
  return token
}

const open = { hit: async () => ({ allowed: true, remaining: 1, resetAt: 0 }), size: () => 0 }
/** A pass from the invitation door, which every acceptance needs (doors pass). */
const pass = () => refuseUnlessThroughInvitationDoor({ door: { rateLimiter: open, clientKey: 'demo-address' } })
/** The page's state for a view: the door is always open in these tests. */
const viewState = (view: Awaited<ReturnType<typeof invitationView>>) => (view === null || view === 'rate_limited' ? view : view.state)
const deps = () => ({ system: h.system, accounts: h.gateways.accounts, now: h.now, door: { rateLimiter: open, clientKey: 'demo-address' } })

async function events(kind: string) {
  return (await h.host.store.events.list(callerOf('user-demo-owner'), ORG)).filter((event) => event.kind === kind)
}

/** Agent 2 made an admin by the owner, and a context for them as an admin. */
async function anAdmin() {
  const row = (await h.host.store.memberships.list(ORG, { userId: 'user-demo-agent-2' }))[0]
  if (row === undefined) throw new Error('no membership')
  await changeRole(h.as('owner'), { membershipId: row.id, role: 'admin' })
  return { membershipId: row.id, ctx: buildUserCtx(h.base(), { ...callerOf('user-demo-agent-2'), role: 'admin' }) }
}

describe('resending an invitation', () => {
  it('sends a new token, closes the old link, keeps the seat count and writes both events', async () => {
    const { invitationId } = await inviteMember(h.as('owner'), { email: ADDRESS, role: 'agent' })
    const oldToken = await tokenFor(ADDRESS)
    const seats = await seatsUsed(h.as('owner'))

    const resent = await resendInvitation(h.as('owner'), { invitationId, email: ' Demo.Resend@demo.identlayer.test ' })
    const newToken = await tokenFor(ADDRESS)
    expect(newToken).not.toBe(oldToken)
    expect(resent.invitationId).not.toBe(invitationId)
    expect(await seatsUsed(h.as('owner'))).toBe(seats)
    expect(viewState(await invitationView(deps(), oldToken))).toBe('withdrawn')
    expect(viewState(await invitationView(deps(), newToken))).toBe('pending')
    const team = await teamForOrg(h.as('owner'))
    expect(team.invitations.map((row) => [row.id, row.state])).toEqual(expect.arrayContaining([[invitationId, 'withdrawn'], [resent.invitationId, 'pending']]))

    expect(await failure(acceptInvitation(deps(), await pass(), { token: oldToken, userId: 'user-demo-viewer', email: ADDRESS }))).toMatchObject({ code: 'blocked', details: ['withdrawn'] })
    expect((await events(INVITATION_EVENT.resent)).map((event) => event.subjectId)).toEqual([resent.invitationId])
    expect((await events(INVITATION_EVENT.withdrawn)).map((event) => event.subjectId)).toEqual([invitationId])
  })

  it('sends one email per resend: a second press finds the old invitation closed and sends nothing', async () => {
    const { invitationId } = await inviteMember(h.as('owner'), { email: ADDRESS, role: 'viewer' })
    await resendInvitation(h.as('owner'), { invitationId, email: ADDRESS })
    expect(await failure(resendInvitation(h.as('owner'), { invitationId, email: ADDRESS }))).toMatchObject({ code: 'conflict' })
    expect((await invites(ADDRESS)).length).toBe(2)
    const keys = (await h.gateways.email.list()).filter((item) => item.tag === 'member_invite').map((item) => item.idempotencyKey)
    expect(new Set(keys).size).toBe(keys.length)
  })

  it('two resends at once give one new invitation and one email', async () => {
    const { invitationId } = await inviteMember(h.as('owner'), { email: ADDRESS, role: 'agent' })
    const results = await Promise.all([resendInvitation(h.as('owner'), { invitationId, email: ADDRESS }).then(() => 'ok', () => 'refused'), resendInvitation(h.as('owner'), { invitationId, email: ADDRESS }).then(() => 'ok', () => 'refused')])
    expect(results.sort()).toEqual(['ok', 'refused'])
    expect((await invites(ADDRESS)).length).toBe(2)
    expect((await h.system.invitationsOf(ORG, h.now)).filter((row) => row.state === 'pending').length).toBe(1)
  })

  it('needs the address it was sent to, and only an owner or admin may resend', async () => {
    const { invitationId } = await inviteMember(h.as('owner'), { email: ADDRESS, role: 'agent' })
    expect(await failure(resendInvitation(h.as('owner'), { invitationId, email: 'demo.someone.else@demo.identlayer.test' }))).toMatchObject({ code: 'invalid_input', details: ['email'] })
    for (const persona of ['agent', 'officer', 'viewer'] as const) expect((await failure(resendInvitation(h.as(persona), { invitationId, email: ADDRESS }))).code).toBe('not_permitted')
    expect((await failure(resendInvitation(h.as('owner'), { invitationId: 'no-such-invitation', email: ADDRESS }))).code).toBe('not_found')
    expect((await invites(ADDRESS)).length).toBe(1)
    expect((await h.system.invitationsOf(ORG, h.now)).find((row) => row.id === invitationId)?.state).toBe('pending')
  })
})

describe('an invitation whose sender leaves or loses the right to invite', () => {
  it('is withdrawn, with an event, when its sender is no longer an admin; the owner\'s stay', async () => {
    const admin = await anAdmin()
    const { invitationId: theirs } = await inviteMember(admin.ctx, { email: 'demo.from.admin@demo.identlayer.test', role: 'viewer' })
    const { invitationId: owners } = await inviteMember(h.as('owner'), { email: 'demo.from.owner@demo.identlayer.test', role: 'agent' })
    const token = await tokenFor('demo.from.admin@demo.identlayer.test')

    await changeRole(h.as('owner'), { membershipId: admin.membershipId, role: 'agent' })
    const list = await h.system.invitationsOf(ORG, h.now)
    expect(list.find((row) => row.id === theirs)?.state).toBe('withdrawn')
    expect(list.find((row) => row.id === owners)?.state).toBe('pending')
    expect(viewState(await invitationView(deps(), token))).toBe('withdrawn')
    const withdrawn = await events(INVITATION_EVENT.withdrawn)
    expect(withdrawn.map((event) => [event.subjectId, event.actor])).toEqual([[theirs, 'system:database']])
    expect(await h.host.store.events.verify(ORG)).toMatchObject({ ok: true })
  })

  it('stays when the sender moves between owner and admin roles only', async () => {
    const admin = await anAdmin()
    const { invitationId } = await inviteMember(admin.ctx, { email: 'demo.kept@demo.identlayer.test', role: 'viewer' })
    await h.host.store.memberships.update(ORG, admin.membershipId, { mfaRequired: true })
    expect((await h.system.invitationsOf(ORG, h.now)).find((row) => row.id === invitationId)?.state).toBe('pending')
  })

  it('is withdrawn when the sender leaves the organisation', async () => {
    const admin = await anAdmin()
    const { invitationId } = await inviteMember(admin.ctx, { email: 'demo.orphan@demo.identlayer.test', role: 'agent' })
    await h.host.store.memberships.remove(ORG, admin.membershipId)
    expect((await h.system.invitationsOf(ORG, h.now)).find((row) => row.id === invitationId)?.state).toBe('withdrawn')
    expect((await events(INVITATION_EVENT.withdrawn)).map((event) => event.subjectId)).toEqual([invitationId])
  })
})

describe('expected payment methods', () => {
  it('are written once in the local store too, for every writer', async () => {
    const { deal } = await createDeal(h.as('agent'), { type: 'sale', emirate: 'Dubai', community: 'Demo Once Gardens', unit: '3', expectedPaymentMethods: ['bank_transfer'] })
    await expect(h.host.store.deals.update(ORG, deal.id, { expectedPaymentMethods: ['bank_transfer', 'cash'] })).rejects.toBeInstanceOf(ExpectedPaymentMethodsWrittenError)
    expect((await h.host.store.deals.get(ORG, deal.id))?.expectedPaymentMethods).toEqual(['bank_transfer'])
    /* The same value, or the deal's other facts, still go through. */
    expect((await h.host.store.deals.update(ORG, deal.id, { expectedPaymentMethods: ['bank_transfer'], unit: '4' })).unit).toBe('4')
  })

  it('show on the agent\'s deal page as they were named, with nothing of the officer\'s comparison', async () => {
    const { deal } = await createDeal(h.as('agent'), { type: 'sale', emirate: 'Dubai', community: 'Demo Seen Gardens', unit: '5', expectedPaymentMethods: ['mortgage', 'bank_transfer'] })
    const file = await dealFileForAgent(h.as('agent'), { dealId: deal.id })
    expect(file.expectedPaymentMethods).toEqual(['bank_transfer', 'mortgage'])
    expect(JSON.stringify(file)).not.toMatch(/as_expected|changed|unexpected|RE-076/)
    const { deal: none } = await createDeal(h.as('agent'), { type: 'sale', emirate: 'Dubai', community: 'Demo None Gardens', unit: '6' })
    expect((await dealFileForAgent(h.as('agent'), { dealId: none.id })).expectedPaymentMethods).toEqual([])
  })
})
