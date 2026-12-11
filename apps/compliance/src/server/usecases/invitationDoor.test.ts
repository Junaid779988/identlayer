/**
 * The invitation door (writer pass, 11 December 2026; brief 16: "rate
 * limits on public links"). /invite/[token] (invitationView) and its two
 * actions (refuseUnlessThroughInvitationDoor) count one try before the token
 * is looked up, per address and for everyone together, as the party link
 * does. A limited try reads the same for a good, an unknown and a malformed
 * token, and nothing is looked up.
 */
import { createSlidingWindowRateLimiter } from '@identlayer/core'
import { beforeEach, describe, expect, it } from 'vitest'
import { seededHarness, type Harness } from '../../test/harness'
import { invitationView, inviteMember, refuseUnlessThroughInvitationDoor, UseCaseError } from './index'

let h: Harness
let token = ''
let lookups = 0

beforeEach(async () => {
  h = await seededHarness()
  await inviteMember(h.as('owner'), { email: 'demo.door.agent@demo.identlayer.test', role: 'agent' })
  const email = (await h.gateways.email.list()).filter((item) => item.tag === 'member_invite').at(-1)
  token = /\/invite\/([A-Za-z0-9_-]{43})/.exec(email?.text ?? '')?.[1] ?? ''
  lookups = 0
})

const limiter = (limit: number) => createSlidingWindowRateLimiter({ limit, windowMs: 60_000, now: () => h.now.getTime() })
/** The system port with its token lookup counted. */
const counted = () => ({
  ...h.system,
  invitationForToken: async (...args: Parameters<typeof h.system.invitationForToken>) => {
    lookups += 1
    return h.system.invitationForToken(...args)
  },
})

describe('the invitation door', () => {
  it('shows the invitation within the limit, then rate_limited for every token, looking nothing up', async () => {
    const door = { rateLimiter: limiter(2), globalRateLimiter: limiter(600), clientKey: 'demo-address' }
    const deps = { system: counted(), now: h.now, door }
    expect(await invitationView(deps, token)).toMatchObject({ organisation: 'Demo Realty', role: 'agent', state: 'pending' })
    expect(await invitationView(deps, 'x'.repeat(43))).toBeNull()
    const before = lookups
    expect(await invitationView(deps, token)).toBe('rate_limited')
    expect(await invitationView(deps, 'x'.repeat(43))).toBe('rate_limited')
    expect(await invitationView(deps, 'not a token')).toBe('rate_limited')
    expect(lookups).toBe(before)
    /* Another address has its own count. */
    expect(await invitationView({ ...deps, door: { ...door, clientKey: 'demo-other-address' } }, token)).toMatchObject({ state: 'pending' })
  })

  it('holds the limit for everyone together when each try writes a different address', async () => {
    const shared = { rateLimiter: limiter(20), globalRateLimiter: limiter(3) }
    const answers: Array<Awaited<ReturnType<typeof invitationView>>> = []
    for (let n = 0; n < 5; n += 1) answers.push(await invitationView({ system: counted(), now: h.now, door: { ...shared, clientKey: `demo-made-up-${n}` } }, token))
    expect(answers.map((answer) => (answer === 'rate_limited' || answer === null ? answer : answer.state))).toEqual(['pending', 'pending', 'pending', 'rate_limited', 'rate_limited'])
  })

  it('refuses an action over the limit with rate_limited only', async () => {
    const door = { rateLimiter: limiter(1), clientKey: 'demo-address' }
    await expect(refuseUnlessThroughInvitationDoor({ door })).resolves.toBeUndefined()
    const error = await refuseUnlessThroughInvitationDoor({ door }).catch((caught: unknown) => caught)
    expect(error).toBeInstanceOf(UseCaseError)
    expect(error).toMatchObject({ code: 'blocked', details: ['rate_limited'] })
  })
})
