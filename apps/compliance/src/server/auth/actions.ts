'use server'

/**
 * Server actions for Supabase sign-in. Each refuses in local mode, where the
 * demo personas are the sign-in, and fails closed without keys. None takes a
 * user id, a role, an organisation or a redirect address from the browser:
 * where a person lands is worked out from their membership.
 */
import { redirect } from 'next/navigation'
import { z } from 'zod'
import { toActionResult, type ActionResult } from '../action-result'
import { homePathFor } from '../access'
import { getSignUpDeps } from '../context'
import { baseUrl, dataMode } from '../env'
import { UseCaseError } from '../usecases/_ctx'
import { getAuthProvider, readSupabaseSessionUser } from './supabase-session'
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
    const user = await readSupabaseSessionUser()
    return { next: user === null ? '/sign-in' : homePathFor(user) }
  }, log('sign-in'))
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
      { system: deps.system, auth, now: deps.now, redirectTo: callbackUrl() },
      { name: text(values['name']), email: text(values['email']), organisationName: text(values['organisation']), password: text(values['password']) },
    )
    return { needsConfirmation: result.needsConfirmation }
  }, log('sign-up'))
}

export async function signOutSupabaseAction(): Promise<void> {
  if (dataMode() === 'supabase') {
    const auth = await getAuthProvider()
    if (auth.mode === 'supabase') await auth.signOut()
  }
  redirect('/sign-in')
}
