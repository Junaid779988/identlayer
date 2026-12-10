import { beforeEach, describe, expect, it } from 'vitest'
import { seededHarness, type Harness } from '../../test/harness'
import { DEMO_ORGS } from '../personas'
import { developerBilling, developerTeam, inviteDeveloperMember, openDeveloperBillingPortal, pathAfterSignUp, signUpOrganisation, startDeveloperCheckout, UseCaseError } from './index'

const DEVELOPMENTS = DEMO_ORGS.developments.id

async function code(run: () => Promise<unknown>): Promise<string> {
  try {
    await run()
    return 'ok'
  } catch (error) {
    if (error instanceof UseCaseError) return error.code
    throw error
  }
}

let h: Harness
beforeEach(async () => {
  h = await seededHarness()
})

describe('developer sign-up', () => {
  it('starts a developer organisation with its owner and sends them to the developer settings', async () => {
    const { orgId } = await signUpOrganisation(
      { system: h.system, accounts: h.gateways.accounts, now: h.now },
      { name: 'Demo Developer Owner', email: 'demo.developer.owner@example.test', organisationName: 'Demo Skyline Developments', organisationKind: 'developer' },
    )
    expect((await h.host.store.organisations.get(orgId))?.type).toBe('developer')
    expect((await h.host.store.memberships.list(orgId)).map((row) => row.role)).toEqual(['owner'])
    expect(pathAfterSignUp('developer')).toBe('/developer/settings')
    expect(pathAfterSignUp('brokerage')).toBe('/onboarding')
  })

  it('still starts a brokerage when no kind is given', async () => {
    const { orgId } = await signUpOrganisation({ system: h.system, accounts: h.gateways.accounts, now: h.now }, { name: 'Demo Broker Owner', email: 'demo.broker.owner@example.test', organisationName: 'Demo Brokers' })
    expect((await h.host.store.organisations.get(orgId))?.type).toBe('brokerage')
  })
})

describe('developer team', () => {
  it('lets the owner invite an admin or viewer, with an event', async () => {
    expect(await inviteDeveloperMember(h.as('developer-owner'), { name: 'Demo Site Viewer', email: 'demo.site.viewer@example.test', role: 'viewer' })).toEqual({ invited: true })
    const team = await developerTeam(h.as('developer-owner'))
    expect(team.members.map((member) => member.role)).toEqual(['owner', 'viewer', 'viewer'])
    expect(team.canInvite && team.canBill).toBe(true)
    const events = await h.host.store.events.list({ userId: 'user-demo-developer-owner', orgId: DEVELOPMENTS, role: 'owner', orgType: 'developer' }, DEVELOPMENTS)
    expect(events.filter((event) => event.kind === 'membership.added' && event.actor === 'user-demo-developer-owner')).toHaveLength(1)
  })

  it('refuses an invitation from a viewer, an officer role, and a brokerage member', async () => {
    expect(await code(() => inviteDeveloperMember(h.as('developer-member'), { name: 'Demo Other', email: 'demo.other@example.test', role: 'viewer' }))).toBe('not_permitted')
    expect(await code(() => inviteDeveloperMember(h.as('developer-owner'), { name: 'Demo Other', email: 'demo.other@example.test', role: 'officer' as never }))).toBe('invalid_input')
    expect(await code(() => inviteDeveloperMember(h.as('owner'), { name: 'Demo Other', email: 'demo.other@example.test', role: 'viewer' }))).toBe('not_permitted')
    expect((await developerTeam(h.as('developer-member'))).canInvite).toBe(false)
  })

  it('refuses an email that already has an account', async () => {
    await inviteDeveloperMember(h.as('developer-owner'), { name: 'Demo Site Viewer', email: 'demo.site.viewer@example.test', role: 'viewer' })
    expect(await code(() => inviteDeveloperMember(h.as('developer-owner'), { name: 'Demo Site Viewer', email: 'demo.site.viewer@example.test', role: 'admin' }))).toBe('conflict')
  })
})

describe('developer billing', () => {
  it('shows the owner the developer plan and keeps checkout and the portal closed without Stripe', async () => {
    const view = await developerBilling(h.as('developer-owner'))
    expect(view.gateway).toBe('not_configured')
    expect(view.subscription).toBeNull()
    expect(view.portalOpen).toBe(false)
    expect(await code(() => startDeveloperCheckout(h.as('developer-owner')))).toBe('not_configured')
    expect(await code(() => openDeveloperBillingPortal(h.as('developer-owner')))).toBe('not_configured')
  })

  it('is the owner\'s alone', async () => {
    expect(await code(() => developerBilling(h.as('developer-member')))).toBe('not_permitted')
    expect(await code(() => developerBilling(h.as('owner')))).toBe('not_permitted')
  })
})
