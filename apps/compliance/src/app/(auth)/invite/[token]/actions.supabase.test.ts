/**
 * Accepting an invitation in supabase mode while signed in (sumsub pass,
 * 10 December 2026). A role that needs a second factor (brief section 5:
 * everyone but agents and viewers) and a session at `aal1` must go to the
 * second-factor screens first, which set an authenticator app up before they
 * ask for its code. Before, the person was sent to the new home, where the
 * gate showed "Enter your code" out of order.
 */
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest'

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
const accepted = { orgId: 'DEMO-ORG-INVITE', role: 'admin' as 'admin' | 'agent' | 'viewer' }
vi.mock('@/server/usecases', () => ({
  UseCaseError: class extends Error {},
  /* The door is tested in invitationDoor.test.ts and actions-door.test.ts. */
  refuseUnlessThroughInvitationDoor: async () => undefined,
  acceptInvitation: async () => accepted,
  acceptInvitationBySignUp: async () => ({ userId: 'user-demo-joined', ...accepted }),
}))
const session = { aal: 'aal1' as 'aal1' | 'aal2' }
vi.mock('@/server/auth/supabase-session', () => ({
  ORG_COOKIE: 'il_org',
  getAuthProvider: async () => ({ currentUser: async () => ({ userId: 'user-demo-invited', email: 'demo.invited@invite.demo', displayName: 'Demo Invited', aal: session.aal }) }),
}))

import { acceptInvitationAction } from './actions'

beforeEach(() => {
  jar.clear()
  vi.stubEnv('IDENTLAYER_DATA_MODE', 'supabase')
})
afterEach(() => {
  vi.unstubAllEnvs()
})

describe('accepting an invitation in supabase mode', () => {
  it('sends a role that needs a second factor at aal1 to the second factor first, in the new organisation', async () => {
    accepted.role = 'admin'
    session.aal = 'aal1'
    expect(await acceptInvitationAction('DEMO-TOKEN')).toMatchObject({ ok: true, data: { next: '/auth/second-factor' } })
    expect(jar.get('il_org')).toBe(accepted.orgId)
  })

  it('sends the same role home once the session has passed the second factor', async () => {
    accepted.role = 'admin'
    session.aal = 'aal2'
    expect(await acceptInvitationAction('DEMO-TOKEN')).toMatchObject({ ok: true, data: { next: '/app' } })
  })

  it('sends a role that needs no second factor home at aal1', async () => {
    for (const role of ['agent', 'viewer'] as const) {
      accepted.role = role
      session.aal = 'aal1'
      const result = await acceptInvitationAction('DEMO-TOKEN')
      expect(result).toMatchObject({ ok: true })
      expect(result.ok && result.data.next).not.toBe('/auth/second-factor')
    }
  })
})
