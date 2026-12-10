'use server'

/**
 * Sign-up and signing in as an account made on this computer. Local mode
 * only: in supabase mode the accounts gateway is `not_configured` and
 * sign-up refuses before anything is written.
 */
import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { toActionResult, type ActionResult } from '@/server/action-result'
import { SECOND_FACTOR_PATH } from '@/server/access'
import { endLocalSecondFactorSession, localSecondFactorOn, startLocalSecondFactorSession } from '@/server/auth/local-second-factor'
import { ORG_COOKIE } from '@/server/auth/supabase-session'
import { getSignUpDeps, localAccountExists } from '@/server/context'
import { dataMode } from '@/server/env'
import { ACCOUNT_COOKIE, PERSONA_COOKIE } from '@/server/session'
import { pathAfterSignUp, signUpOrganisation } from '@/server/usecases'

const text = (value: unknown): string => (typeof value === 'string' ? value : '')

async function startSession(userId: string): Promise<void> {
  const jar = await cookies()
  jar.delete(PERSONA_COOKIE)
  /* A new session starts in the account's own organisation, not one chosen in an earlier session. */
  jar.delete(ORG_COOKIE)
  jar.set(ACCOUNT_COOKIE, userId, { httpOnly: true, sameSite: 'lax', path: '/', secure: process.env.NODE_ENV === 'production' && process.env.IDENTLAYER_INSECURE_COOKIES !== '1' })
  /* Test only (IDENTLAYER_TEST_LOCAL_SECOND_FACTOR): the session starts at aal1 and the owner sets up or enters the second factor first. */
  await endLocalSecondFactorSession()
  await startLocalSecondFactorSession(userId)
}

/** "Create organisation": the organisation, the account and its owner, then a session for them. */
export async function signUpAction(values: Record<string, string>): Promise<ActionResult<{ next: string }>> {
  return toActionResult(
    async () => {
      const deps = await getSignUpDeps()
      const kind = text(values['kind']) === 'developer' ? 'developer' : 'brokerage'
      const { userId } = await signUpOrganisation(deps, { name: text(values['name']), email: text(values['email']), organisationName: text(values['organisation']), organisationKind: kind })
      await startSession(userId)
      return { next: localSecondFactorOn() ? SECOND_FACTOR_PATH : pathAfterSignUp(kind) }
    },
    (error) => console.error('[sign-up] unexpected error:', error instanceof Error ? error.name : 'unknown'),
  )
}

/** Sign in as an account made on this computer. Setup sends each person on to their own home. */
export async function signInAsAccount(formData: FormData): Promise<void> {
  if (dataMode() !== 'local') redirect('/sign-in')
  const userId = text(formData.get('account'))
  if (!(await localAccountExists(userId))) redirect('/sign-in')
  await startSession(userId)
  redirect(localSecondFactorOn() ? SECOND_FACTOR_PATH : '/onboarding')
}
