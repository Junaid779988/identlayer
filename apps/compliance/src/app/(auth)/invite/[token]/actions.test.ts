/**
 * Joining from an invitation in local mode with the test-only local second
 * factor on (IDENTLAYER_TEST_LOCAL_SECOND_FACTOR, src/server/auth/local-second-factor.ts).
 * A role that needs a second factor (brief section 5: admin) must start its
 * own `aal1` session and be sent to the second-factor screens, never be left
 * with no session to set one up in, or with the previous person's.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const jar = new Map<string, string>()
vi.mock('next/headers', () => ({
  cookies: async () => ({
    get: (name: string) => (jar.has(name) ? { name, value: jar.get(name) } : undefined),
    set: (name: string, value: string) => void jar.set(name, value),
    delete: (name: string) => void jar.delete(name),
  }),
}))
vi.mock('next-intl/server', () => ({ getTranslations: async () => (key: string) => key }))
vi.mock('@/server/context', () => ({ getInvitationDeps: async () => ({ system: { organisationType: async () => 'brokerage' } }) }))
const joined = { userId: 'user-local-demo-admin', orgId: 'DEMO-ORG-INVITE', role: 'admin' as 'admin' | 'agent' }
vi.mock('@/server/usecases', () => ({
  UseCaseError: class extends Error {},
  /* The door is tested in invitationDoor.test.ts and actions-door.test.ts. */
  refuseUnlessThroughInvitationDoor: async () => undefined,
  acceptInvitation: async () => ({ orgId: joined.orgId, role: joined.role }),
  acceptInvitationBySignUp: async () => joined,
}))
vi.mock('@/server/gateways', () => ({
  getGateways: () => ({ accounts: { get: async (userId: string) => ({ userId, email: 'demo.admin@invite.demo', displayName: 'Demo Admin' }) } }),
}))

import { createFileFakeAuthBackend } from '@/server/auth/fake-provider'
import { LOCAL_SECOND_FACTOR_COOKIE, localSessionAal } from '@/server/auth/local-second-factor'
import { signUpFromInvitationAction } from './actions'

let dir = ''
beforeEach(() => {
  jar.clear()
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'invite-local-2fa-'))
  vi.stubEnv('IDENTLAYER_DATA_MODE', 'local')
  vi.stubEnv('IDENTLAYER_DATA_DIR', dir)
  vi.stubEnv('IDENTLAYER_TEST_LOCAL_SECOND_FACTOR', '1')
})
afterEach(() => {
  vi.unstubAllEnvs()
  fs.rmSync(dir, { recursive: true, force: true })
})

describe('joining from an invitation with the test-only local second factor', () => {
  it('starts an aal1 session of the person who joined and sends an admin to the second factor', async () => {
    joined.role = 'admin'
    /* The browser still holds someone else's session from before. */
    const store = createFileFakeAuthBackend(path.join(dir, 'local-second-factor.json'))
    store.write({ users: [{ id: 'user-local-demo-owner', email: 'demo.owner@invite.demo', password: '', displayName: 'Demo Owner', totp: null }], sessions: { 'old-token': { userId: 'user-local-demo-owner', aal: 'aal2' } } })
    jar.set(LOCAL_SECOND_FACTOR_COOKIE, 'old-token')

    const result = await signUpFromInvitationAction('DEMO-TOKEN', { name: 'Demo Admin', email: 'demo.admin@invite.demo' })
    expect(result).toMatchObject({ ok: true, data: { next: '/auth/second-factor' } })
    const token = jar.get(LOCAL_SECOND_FACTOR_COOKIE) ?? null
    expect(token).not.toBe('old-token')
    expect(store.read().sessions['old-token']).toBeUndefined()
    expect(store.read().sessions[token ?? '']).toEqual({ userId: joined.userId, aal: 'aal1' })
    expect(localSessionAal(store, token, joined.userId)).toBe('aal1')
  })

  it('sends a role that needs no second factor straight home', async () => {
    joined.role = 'agent'
    const result = await signUpFromInvitationAction('DEMO-TOKEN', { name: 'Demo Agent', email: 'demo.agent@invite.demo' })
    expect(result).toMatchObject({ ok: true, data: { next: '/app' } })
  })
})
