'use server'

/**
 * Server actions for Supabase sign-in. Each refuses in local mode, where the
 * demo personas are the sign-in, and fails closed without keys. The one
 * exception is test only: with IDENTLAYER_TEST_LOCAL_SECOND_FACTOR=1 in local
 * mode, the second-factor actions (start, verify, sign out) serve accounts
 * made on this computer (./local-second-factor.ts). None takes a
 * user id, a role, an organisation or a redirect address from the browser:
 * where a person lands is worked out from their membership.
 */
import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { z } from 'zod'
import { toActionResult, type ActionResult } from '../action-result'
import { pathAfterSignIn } from '../access'
import { getSecondFactorResetDeps, getSignUpDeps } from '../context'
import { baseUrl, dataMode } from '../env'
import { UseCaseError } from '../usecases/_ctx'
import { ACCOUNT_COOKIE, getCaller, PERSONA_COOKIE } from '../session'
import { endLocalSecondFactorSession, localSecondFactorOn, localSecondFactorProvider } from './local-second-factor'
import type { TotpEnrolment } from './provider'
import { getAuthProvider, ORG_COOKIE, readSupabaseSessionUser } from './supabase-session'
import { signUpWithSupabase } from './sign-up'

const text = (value: unknown): string => (typeof value === 'string' ? value : '')
const emailOnly = z.email().max(254)

function callbackUrl(): string {
  return `${baseUrl()}/auth/callback`
}

async function provider() {
  if (dataMode() !== 'supabase') throw new UseCaseError('not_permitted', 'Not permitted')
  const auth = await getAuthProvider()
  if (auth.mode !== 'supabase') throw new UseCaseError('not_configured', 'Sign-in is not configured')
  return auth
}

/**
 * The provider for the second-factor screens: Supabase's in supabase mode,
 * or, in local mode with the test-only switch on, the local accounts' own
 * (./local-second-factor.ts). Anything else refuses, as before.
 */
async function secondFactorProvider() {
  if (localSecondFactorOn()) return localSecondFactorProvider((await getCaller())?.userId ?? null)
  return provider()
}

/** Where a person goes once past the second factor. A local brokerage owner resumes setup, which sends anyone done to their home. */
async function pathAfterSecondFactor(): Promise<string> {
  if (!localSecondFactorOn()) return pathAfterSignIn(await readSupabaseSessionUser())
  const caller = await getCaller()
  if (caller === null) return '/sign-in'
  /* The code was just accepted: the caller read earlier in this request (React cache) may still say aal1. */
  return caller.role === 'owner' && caller.orgType === 'brokerage' ? '/onboarding' : pathAfterSignIn({ ...caller, aal: 'aal2' })
}

const log = (what: string) => (error: unknown) => console.error(`[auth] ${what}:`, error instanceof Error ? error.name : 'unknown')

/** "Sign in" with email and password. On success the person goes to the home of their membership. */
export async function signInWithPasswordAction(values: Record<string, string>): Promise<ActionResult<{ next: string }>> {
  return toActionResult(async () => {
    const auth = await provider()
    const email = emailOnly.safeParse(text(values['email']))
    if (!email.success || text(values['password']).length === 0) throw new UseCaseError('invalid_input', 'Enter your email and password.', ['email', 'password'])
    const result = await auth.signInWithPassword(email.data, text(values['password']))
    if (!result.ok) {
      if (result.reason === 'rate_limited') throw new UseCaseError('blocked', 'Too many tries. Wait a minute and try again.')
      if (result.reason === 'email_not_confirmed') throw new UseCaseError('blocked', 'Confirm your email first. The link is in the email we sent.')
      throw new UseCaseError('not_permitted', 'These details did not work.')
    }
    /* A role that needs the second factor goes there first; the gate would refuse every officer surface at aal1 anyway. */
    return { next: pathAfterSignIn(await readSupabaseSessionUser()) }
  }, log('sign-in'))
}

/** "Set up an authenticator app": starts a new one for the signed-in person and returns what they scan. */
export async function startSecondFactorAction(): Promise<ActionResult<TotpEnrolment>> {
  return toActionResult(async () => {
    const auth = await secondFactorProvider()
    const result = await auth.startTotpEnrolment()
    if (!result.ok) {
      if (result.reason === 'invalid_credentials') throw new UseCaseError('not_permitted', 'Sign in first.')
      if (result.reason === 'already_registered') throw new UseCaseError('conflict', 'You already have an authenticator app. Enter its code.')
      if (result.reason === 'rate_limited') throw new UseCaseError('blocked', 'Too many tries. Wait a minute and try again.')
      throw new UseCaseError('not_configured', 'The second factor is not available right now')
    }
    return { factorId: result.factorId, qrCode: result.qrCode, secret: result.secret }
  }, log('second factor enrolment'))
}

/**
 * "Confirm code": checks the six digit code. `factorId` is only for finishing
 * an enrolment, and the provider accepts it only if it is the person's own.
 * On success the person goes home.
 */
export async function verifySecondFactorAction(values: Record<string, string>): Promise<ActionResult<{ next: string }>> {
  return toActionResult(async () => {
    const auth = await secondFactorProvider()
    const factorId = text(values['factorId']).trim()
    const result = await auth.verifyTotp(text(values['code']), factorId.length > 0 ? factorId : undefined)
    if (!result.ok) {
      if (result.reason === 'rate_limited') throw new UseCaseError('blocked', 'Too many tries. Wait a minute and try again.')
      throw new UseCaseError('invalid_input', 'This code did not work. Enter the six digits your app shows now.', ['code'])
    }
    return { next: await pathAfterSecondFactor() }
  }, log('second factor'))
}

/** "Email me a sign-in link". Answers the same whether or not the address has an account. */
export async function sendMagicLinkAction(values: Record<string, string>): Promise<ActionResult<{ sent: true }>> {
  return toActionResult(async () => {
    const auth = await provider()
    const email = emailOnly.safeParse(text(values['email']))
    if (!email.success) throw new UseCaseError('invalid_input', 'Enter your email address.', ['email'])
    const result = await auth.sendMagicLink(email.data, callbackUrl())
    if (!result.ok) throw new UseCaseError('blocked', 'Too many tries. Wait a minute and try again.')
    return { sent: true as const }
  }, log('magic link'))
}

/** "Create organisation" in supabase mode. The person confirms their email before they can sign in. */
export async function signUpWithSupabaseAction(values: Record<string, string>): Promise<ActionResult<{ needsConfirmation: boolean }>> {
  return toActionResult(async () => {
    const auth = await provider()
    const deps = await getSignUpDeps()
    const result = await signUpWithSupabase(
      { system: deps.system, accounts: deps.accounts, auth, now: deps.now, redirectTo: callbackUrl() },
      { name: text(values['name']), email: text(values['email']), organisationName: text(values['organisation']), password: text(values['password']), organisationKind: text(values['kind']) === 'developer' ? 'developer' : 'brokerage' },
    )
    return { needsConfirmation: result.needsConfirmation }
  }, log('sign-up'))
}

export async function signOutSupabaseAction(): Promise<void> {
  if (localSecondFactorOn()) {
    /* Test only: the local account's session ends with the second factor's. */
    await endLocalSecondFactorSession()
    const jar = await cookies()
    jar.delete(ACCOUNT_COOKIE)
    jar.delete(PERSONA_COOKIE)
    jar.delete(ORG_COOKIE)
  } else if (dataMode() === 'supabase') {
    const auth = await getAuthProvider()
    if (auth.mode === 'supabase') await auth.signOut()
  }
  redirect('/sign-in')
}

/**
 * "I lost my authenticator app": records a request to reset this person's
 * second factor in the organisation they are signed in to. Nothing is reset
 * here: another owner, past their own second factor, approves it on the team
 * page (approveSecondFactorReset). Only a person who has an app set up and
 * has not passed it in this session may ask.
 */
export async function requestSecondFactorResetAction(): Promise<ActionResult<{ requested: 'recorded' }>> {
  return toActionResult(async () => {
    const auth = await provider()
    if ((await auth.secondFactorStep()) !== 'verify') throw new UseCaseError('not_permitted', 'Not permitted')
    const user = await readSupabaseSessionUser()
    if (user === null || user.orgId === '') throw new UseCaseError('not_permitted', 'Not permitted')
    const deps = await getSecondFactorResetDeps()
    const result = await deps.system.requestSecondFactorReset({ orgId: user.orgId, userId: user.userId, at: deps.now })
    if (result === 'not_member') throw new UseCaseError('not_permitted', 'Not permitted')
    /* Nothing new was sent: say a request already waits, not "Request sent". */
    if (result === 'waiting') throw new UseCaseError('conflict', 'A request is already waiting for an owner')
    return { requested: result }
  }, log('second factor reset request'))
}
