/**
 * A signed-in local account accepts a team invitation (hardening pass, 10
 * December 2026). Before, a local account's session read only the
 * organisation the account was made for: after "Accept invitation" the
 * person was sent to the new organisation's home while still signed in to
 * the old one, as its owner. Now the accepted organisation is chosen with the
 * same cookie supabase mode uses (ORG_COOKIE), which selects among the
 * account's own memberships only; sign-in, sign-up from an invitation and
 * sign-out clear it. With the test-only local second factor on, a role that
 * needs one and a session that has not given it goes to the second factor.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { seededHarness, type Harness } from '@/test/harness'

const jar = new Map<string, string>()
vi.mock('next/headers', () => ({
  cookies: async () => ({
    get: (name: string) => (jar.has(name) ? { name, value: jar.get(name) } : undefined),
    set: (name: string, value: string) => void jar.set(name, value),
    delete: (name: string) => void jar.delete(name),
  }),
}))
vi.mock('next/navigation', () => ({
  redirect: (to: string) => {
    throw new Error(`redirect:${to}`)
  },
}))
vi.mock('next-intl/server', () => ({ getTranslations: async () => (key: string) => key }))
let h: Harness
vi.mock('@/server/context', () => ({ getInvitationDeps: async () => ({ system: h.system, accounts: h.gateways.accounts, now: h.now, door: { rateLimiter: { hit: async () => ({ allowed: true }) }, clientKey: 'demo-address' } }) }))
vi.mock('@/server/data', async (original) => ({ ...(await original<object>()), getStore: async () => h.host.store }))
vi.mock('@/server/gateways', async (original) => ({ ...(await original<object>()), getGateways: () => h.gateways }))

import { ORG_COOKIE } from '@/server/auth/supabase-session'
import { startLocalSecondFactorSession } from '@/server/auth/local-second-factor'
import { DEMO_ORGS } from '@/server/personas'
import { ACCOUNT_COOKIE, getCaller } from '@/server/session'
import { signOutAction } from '@/server/session-actions'
import { inviteMember, signUpOrganisation } from '@/server/usecases'
import { acceptInvitationAction } from './actions'

const REALTY = DEMO_ORGS.realty.id
const ADDRESS = 'demo.joiner@demo.identlayer.test'
let dir = ''
let own = { userId: '', orgId: '' }

async function tokenFor(address: string): Promise<string> {
  const email = (await h.gateways.email.list()).filter((item) => item.tag === 'member_invite' && item.to === address).at(-1)
  const token = /\/invite\/([A-Za-z0-9_-]{43})/.exec(email?.text ?? '')?.[1]
  if (token === undefined) throw new Error('no invitation email')
  return token
}

beforeEach(async () => {
  jar.clear()
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hardening-invite-'))
  vi.stubEnv('IDENTLAYER_DATA_MODE', 'local')
  vi.stubEnv('IDENTLAYER_DATA_DIR', dir)
  h = await seededHarness()
  /* An account made on the sign-up page, signed in to its own new brokerage as its owner. */
  own = await signUpOrganisation({ system: h.system, accounts: h.gateways.accounts, now: h.now }, { name: 'Demo Joiner', email: ADDRESS, organisationName: 'Demo Joiner Realty' })
  jar.set(ACCOUNT_COOKIE, own.userId)
})
afterEach(() => {
  vi.unstubAllEnvs()
  fs.rmSync(dir, { recursive: true, force: true })
})

describe('a signed-in local account accepting an invitation', () => {
  it('is signed in to the organisation it joined, with the invited role, and can go back to its own', async () => {
    expect(await getCaller()).toMatchObject({ userId: own.userId, orgId: own.orgId, role: 'owner' })
    await inviteMember(h.as('owner'), { email: ADDRESS, role: 'agent' })
    const result = await acceptInvitationAction(await tokenFor(ADDRESS))
    expect(result).toEqual({ ok: true, data: { next: '/app' } })
    expect(jar.get(ORG_COOKIE)).toBe(REALTY)
    expect(await getCaller()).toMatchObject({ userId: own.userId, orgId: REALTY, role: 'agent', orgName: 'Demo Realty', aal: 'aal2' })

    /* The cookie selects among the account's own memberships only: its own organisation, yes; one it does not belong to, never. */
    jar.set(ORG_COOKIE, own.orgId)
    expect(await getCaller()).toMatchObject({ orgId: own.orgId, role: 'owner' })
    jar.set(ORG_COOKIE, DEMO_ORGS.estates.id)
    expect(await getCaller()).toMatchObject({ orgId: own.orgId, role: 'owner' })
    jar.set(ORG_COOKIE, 'not-an-organisation')
    expect(await getCaller()).toMatchObject({ orgId: own.orgId, role: 'owner' })

    /* Sign-out ends the choice with the session. */
    jar.set(ORG_COOKIE, REALTY)
    await expect(signOutAction()).rejects.toThrow('redirect:/sign-in')
    expect(jar.has(ORG_COOKIE)).toBe(false)
    expect(await getCaller()).toBeNull()
  })

  it('sends a role that needs a second factor to set one up first, with the test-only local second factor on', async () => {
    vi.stubEnv('IDENTLAYER_TEST_LOCAL_SECOND_FACTOR', '1')
    await startLocalSecondFactorSession(own.userId)
    await inviteMember(h.as('owner'), { email: ADDRESS, role: 'admin' })
    const result = await acceptInvitationAction(await tokenFor(ADDRESS))
    expect(result).toEqual({ ok: true, data: { next: '/auth/second-factor' } })
    expect(await getCaller()).toMatchObject({ userId: own.userId, orgId: REALTY, role: 'admin', aal: 'aal1' })
  })

  it('refuses a persona, who has no address on record, and leaves the session as it was', async () => {
    await inviteMember(h.as('owner'), { email: ADDRESS, role: 'agent' })
    jar.delete(ACCOUNT_COOKIE)
    jar.set('il_persona', 'agent-2')
    const result = await acceptInvitationAction(await tokenFor(ADDRESS))
    expect(result).toMatchObject({ ok: false, code: 'blocked' })
    expect(jar.has(ORG_COOKIE)).toBe(false)
    expect(await getCaller()).toMatchObject({ userId: 'user-demo-agent-2', orgId: REALTY, role: 'agent' })
  })
})
