/**
 * The invitation door on the two invite actions themselves (review of the
 * writer pass, 11 December 2026; brief 16: "rate limits on public links").
 * invitationDoor.test.ts proves the door; this proves each action goes
 * through it first: over the limit, nothing is accepted, no account is made,
 * the session is not read, and the answer is the rate_limited reason only.
 */
import { createSlidingWindowRateLimiter } from '@identlayer/core'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const calls: string[] = []
vi.mock('next/headers', () => ({ cookies: async () => ({ get: () => undefined, set: () => undefined, delete: () => undefined }) }))
vi.mock('next-intl/server', () => ({ getTranslations: async () => (key: string) => key }))
const limiter = { current: createSlidingWindowRateLimiter({ limit: 1, windowMs: 60_000, now: () => 0 }) }
vi.mock('@/server/context', () => ({
  getInvitationDeps: async () => ({
    system: { organisationType: async () => 'brokerage' },
    accounts: { get: async () => ({ email: 'demo.agent@invite.demo' }) },
    door: { rateLimiter: limiter.current, clientKey: 'demo-address' },
  }),
}))
vi.mock('@/server/session', async (actual) => ({
  ...(await actual<typeof import('@/server/session')>()),
  getCaller: async () => {
    calls.push('session')
    return { userId: 'user-local-demo-agent', orgId: 'DEMO-ORG', role: 'agent', orgType: 'brokerage' }
  },
}))
vi.mock('@/server/usecases', async () => {
  const door = await vi.importActual<typeof import('@/server/usecases/invitations')>('@/server/usecases/invitations')
  const ctx = await vi.importActual<typeof import('@/server/usecases/_ctx')>('@/server/usecases/_ctx')
  return {
    UseCaseError: ctx.UseCaseError,
    refuseUnlessThroughInvitationDoor: door.refuseUnlessThroughInvitationDoor,
    acceptInvitation: async () => {
      calls.push('accept')
      return { orgId: 'DEMO-ORG-INVITE', role: 'agent' }
    },
    acceptInvitationBySignUp: async () => {
      calls.push('sign-up')
      return { userId: 'user-local-demo-agent', orgId: 'DEMO-ORG-INVITE', role: 'agent' }
    },
  }
})

import { acceptInvitationAction, signUpFromInvitationAction } from './actions'

beforeEach(() => {
  calls.length = 0
  limiter.current = createSlidingWindowRateLimiter({ limit: 1, windowMs: 60_000, now: () => 0 })
  vi.stubEnv('IDENTLAYER_DATA_MODE', 'local')
})

const limited = { ok: false, code: 'blocked', details: ['invite.reasons.rate_limited'] }

describe('the invite actions go through the invitation door first', () => {
  it('accept: within the limit accepts; over it reads no session, accepts nothing and says rate_limited only', async () => {
    expect(await acceptInvitationAction('DEMO-TOKEN')).toMatchObject({ ok: true })
    expect(calls).toEqual(['session', 'accept'])
    calls.length = 0
    expect(await acceptInvitationAction('DEMO-OTHER-TOKEN')).toMatchObject(limited)
    expect(calls).toEqual([])
  })

  it('join: over the limit makes no account and says rate_limited only', async () => {
    await signUpFromInvitationAction('DEMO-TOKEN', { name: 'Demo Agent', email: 'demo.agent@invite.demo' }).catch(() => undefined)
    calls.length = 0
    expect(await signUpFromInvitationAction('DEMO-TOKEN', { name: 'Demo Agent', email: 'demo.agent@invite.demo' })).toMatchObject(limited)
    expect(calls).toEqual([])
  })
})
