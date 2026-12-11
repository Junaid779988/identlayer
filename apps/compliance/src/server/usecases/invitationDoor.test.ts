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
import { signUpWithInvitation } from '../auth/sign-up'
import { acceptInvitation, acceptInvitationBySignUp, invitationView, inviteMember, refuseUnlessThroughInvitationDoor, UseCaseError, type InvitationPass } from './index'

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
    await expect(refuseUnlessThroughInvitationDoor({ door })).resolves.toEqual({ counted: true })
    const error = await refuseUnlessThroughInvitationDoor({ door }).catch((caught: unknown) => caught)
    expect(error).toBeInstanceOf(UseCaseError)
    expect(error).toMatchObject({ code: 'blocked', details: ['rate_limited'] })
  })

  /*
   * Doors pass (11 December 2026): the use-cases themselves need the door's
   * pass, as requestWalkthrough does, so no caller but the two actions can
   * skip the limit. A pass not from the door, or one already spent (by an
   * acceptance or a refusal), is refused before the token is looked up.
   */
  describe('every acceptance needs a pass from the door, spent once', () => {
    const open = { rateLimiter: limiter(600), clientKey: 'demo-address' }
    const deps = () => ({ system: counted(), accounts: h.gateways.accounts, now: h.now })
    const forged = (): InvitationPass => Object.freeze({ counted: true as const })
    const refusal = (run: Promise<unknown>) => run.then(() => 'accepted', (error: unknown) => (error instanceof UseCaseError ? error.code : 'other'))

    it('refuses acceptInvitation without a pass, and with a made-up one, looking nothing up', async () => {
      const account = await h.gateways.accounts.create({ orgId: 'DEMO-ORG-OTHER', displayName: 'Demo Door Agent', email: 'demo.door.agent@demo.identlayer.test' })
      const person = { token, userId: account.userId, email: 'demo.door.agent@demo.identlayer.test' }
      expect(await refusal(acceptInvitation(deps(), undefined as unknown as InvitationPass, person))).toBe('not_permitted')
      expect(await refusal(acceptInvitation(deps(), forged(), person))).toBe('not_permitted')
      expect(lookups).toBe(0)
      expect(await invitationView({ system: h.system, now: h.now, door: open }, token)).toMatchObject({ state: 'pending' })
      /* With a pass from the door it accepts; the same pass a second time is refused. */
      const pass = await refuseUnlessThroughInvitationDoor({ door: open })
      expect(await acceptInvitation(deps(), pass, person)).toMatchObject({ role: 'agent' })
      expect(await refusal(acceptInvitation(deps(), pass, person))).toBe('not_permitted')
    })

    it('spends a pass on a refusal too, so one counted try cannot be repeated against other tokens', async () => {
      const pass = await refuseUnlessThroughInvitationDoor({ door: open })
      const person = { userId: 'user-demo-nobody', email: 'demo.nobody@demo.identlayer.test' }
      expect(await refusal(acceptInvitation(deps(), pass, { ...person, token: 'y'.repeat(43) }))).toBe('not_found')
      expect(await refusal(acceptInvitation(deps(), pass, { ...person, token: 'z'.repeat(43) }))).toBe('not_permitted')
      const signUp = await refuseUnlessThroughInvitationDoor({ door: open })
      expect(await refusal(acceptInvitationBySignUp(deps(), signUp, { token: 'y'.repeat(43), name: 'Demo Nobody', email: 'demo.nobody@demo.identlayer.test' }))).toBe('not_found')
      const before = lookups
      expect(await refusal(acceptInvitationBySignUp(deps(), signUp, { token, name: 'Demo Nobody', email: 'demo.nobody@demo.identlayer.test' }))).toBe('not_permitted')
      expect(lookups).toBe(before)
    })

    it('refuses the local and the supabase sign-up without a pass, before any account is made', async () => {
      const made: string[] = []
      const accounts = { ...h.gateways.accounts, create: async (...args: Parameters<typeof h.gateways.accounts.create>) => { made.push('account'); return h.gateways.accounts.create(...args) } }
      const input = { token, name: 'Demo Door Joiner', email: 'demo.door.agent@demo.identlayer.test' }
      expect(await refusal(acceptInvitationBySignUp({ ...deps(), accounts }, forged(), input))).toBe('not_permitted')
      const auth = { mode: 'supabase', signUp: async () => { made.push('auth'); return { ok: false as const, reason: 'other' as const } } } as unknown as Parameters<typeof signUpWithInvitation>[0]['auth']
      expect(await refusal(signUpWithInvitation({ system: counted(), accounts, auth, now: h.now, redirectTo: 'http://localhost/auth/callback' }, forged(), { ...input, password: 'demo-password-long' }))).toBe('not_permitted')
      expect(made).toEqual([])
      expect(lookups).toBe(0)
    })
  })
})
