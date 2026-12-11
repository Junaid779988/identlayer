'use server'

/**
 * Accepting a team invitation (/invite/<token>). The token is the only thing
 * taken from the page; who accepts and their address come from the session
 * (local mode: the account on this computer; supabase mode: Supabase Auth),
 * never from a form field.
 */
import { cookies } from 'next/headers'
import { getTranslations } from 'next-intl/server'
import { homePathFor, roleRequiresMfa, SECOND_FACTOR_PATH } from '@/server/access'
import { toActionResult, type ActionResult } from '@/server/action-result'
import { endLocalSecondFactorSession, localAccountAal, localSecondFactorOn, startLocalSecondFactorSession } from '@/server/auth/local-second-factor'
import { signUpWithInvitation } from '@/server/auth/sign-up'
import { getAuthProvider, ORG_COOKIE } from '@/server/auth/supabase-session'
import { getInvitationDeps } from '@/server/context'
import { baseUrl, dataMode } from '@/server/env'
import { ACCOUNT_COOKIE, getCaller, PERSONA_COOKIE } from '@/server/session'
import { acceptInvitation, acceptInvitationBySignUp, refuseUnlessThroughInvitationDoor, UseCaseError } from '@/server/usecases'

const text = (value: unknown): string => (typeof value === 'string' ? value.trim() : '')
const log = (what: string) => (error: unknown) => console.error(`[invite] ${what}:`, error instanceof Error ? error.name : 'unknown')
const secure = () => process.env.NODE_ENV === 'production' && process.env.IDENTLAYER_INSECURE_COOKIES !== '1'

const REASONS = ['wrong_email', 'expired', 'used', 'withdrawn', 'unavailable', 'rate_limited'] as const

/** A refusal reason shown in the page's own words, never as a code. */
async function worded<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run()
  } catch (error) {
    if (error instanceof UseCaseError && error.code === 'blocked') {
      const t = await getTranslations('auth')
      const reasons = error.details.flatMap((detail) => (REASONS as readonly string[]).includes(detail) ? [t(`invite.reasons.${detail as (typeof REASONS)[number]}`)] : [])
      throw new UseCaseError('blocked', error.message, reasons)
    }
    throw error
  }
}

async function nextFor(orgId: string, role: 'admin' | 'agent' | 'viewer'): Promise<string> {
  const deps = await getInvitationDeps()
  const found = await deps.system.organisationType(orgId)
  return homePathFor({ role, orgType: found ?? 'brokerage', orgId })
}

/** "Accept invitation", for someone already signed in. */
export async function acceptInvitationAction(token: string): Promise<ActionResult<{ next: string }>> {
  return toActionResult(async () => {
    const deps = await getInvitationDeps()
    /* One try at the invitation door, before the session or the token is read (brief 16). */
    const pass = await worded(() => refuseUnlessThroughInvitationDoor(deps))
    let person: { userId: string; email: string | null }
    /* The session's assurance level in supabase mode (the token's `aal` claim). */
    let supabaseAal: 'aal1' | 'aal2' | null = null
    if (dataMode() === 'supabase') {
      const user = await (await getAuthProvider()).currentUser()
      if (user === null) throw new UseCaseError('not_permitted', 'Sign in first')
      person = { userId: user.userId, email: user.email }
      supabaseAal = user.aal
    } else {
      const caller = await getCaller()
      if (caller === null) throw new UseCaseError('not_permitted', 'Sign in first')
      /* A demo persona has no address on record, so no invitation matches it. */
      person = { userId: caller.userId, email: (await deps.accounts.get(caller.userId))?.email ?? null }
    }
    const accepted = await worded(() => acceptInvitation(deps, pass, { token, ...person }))
    /*
     * Open the organisation just joined (an id of their own membership only, ORG_COOKIE), in both modes:
     * a local account read only the organisation it was made for, so it stayed signed in there while
     * being sent to the new organisation's home (hardening pass).
     */
    ;(await cookies()).set(ORG_COOKIE, accepted.orgId, { httpOnly: true, sameSite: 'lax', path: '/', secure: secure() })
    /*
     * Supabase mode (sumsub pass): a role that needs a second factor (brief section 5) and a session at
     * aal1 goes to the second-factor screens first, which set one up or ask for its code in that order.
     * Before, it went to the new home, where the gate showed "Enter your code" to someone who may never
     * have set an authenticator app up.
     */
    if (supabaseAal !== null && roleRequiresMfa(accepted.role) && supabaseAal !== 'aal2') return { next: SECOND_FACTOR_PATH }
    /*
     * Test only (IDENTLAYER_TEST_LOCAL_SECOND_FACTOR): a role that needs a second factor (brief section 5)
     * and a session that has not given one sets it up first. Does nothing with the switch off.
     */
    if (dataMode() === 'local' && localSecondFactorOn() && roleRequiresMfa(accepted.role) && (await localAccountAal(person.userId)) !== 'aal2') {
      return { next: SECOND_FACTOR_PATH }
    }
    return { next: await nextFor(accepted.orgId, accepted.role) }
  }, log('accept'))
}

/** "Join" from the invitation: a new person signs up with the invited address. */
export async function signUpFromInvitationAction(token: string, values: Record<string, string>): Promise<ActionResult<{ next: string; needsConfirmation: boolean }>> {
  return toActionResult(async () => {
    const deps = await getInvitationDeps()
    const pass = await worded(() => refuseUnlessThroughInvitationDoor(deps))
    if (dataMode() === 'supabase') {
      const auth = await getAuthProvider()
      const result = await worded(() => signUpWithInvitation(
        { system: deps.system, accounts: deps.accounts, auth, now: deps.now, redirectTo: `${baseUrl()}/auth/callback` },
        pass,
        { token, name: text(values['name']), email: text(values['email']), password: typeof values['password'] === 'string' ? values['password'] : '' },
      ))
      return { next: '/sign-in', needsConfirmation: result.needsConfirmation }
    }
    const joined = await worded(() => acceptInvitationBySignUp(deps, pass, { token, name: text(values['name']), email: text(values['email']) }))
    const jar = await cookies()
    jar.delete(PERSONA_COOKIE)
    /* The new account's own organisation, not one an earlier session chose. */
    jar.delete(ORG_COOKIE)
    jar.set(ACCOUNT_COOKIE, joined.userId, { httpOnly: true, sameSite: 'lax', path: '/', secure: secure() })
    /*
     * Test only (IDENTLAYER_TEST_LOCAL_SECOND_FACTOR, src/server/auth/local-second-factor.ts): the person
     * who joined gets their own aal1 session, never the previous person's, and a role that needs a
     * second factor (brief section 5) sets one up first. Does nothing with the switch off.
     */
    await endLocalSecondFactorSession()
    await startLocalSecondFactorSession(joined.userId)
    if (localSecondFactorOn() && roleRequiresMfa(joined.role)) return { next: SECOND_FACTOR_PATH, needsConfirmation: false }
    return { next: await nextFor(joined.orgId, joined.role), needsConfirmation: false }
  }, log('sign-up'))
}
