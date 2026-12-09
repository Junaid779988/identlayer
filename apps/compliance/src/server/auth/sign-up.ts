/**
 * Sign-up in `supabase` mode: the person in Supabase Auth, then the
 * organisation and their membership as its owner, through the same system
 * port the local sign-up uses. Like signUpOrganisation it has no Ctx: nobody
 * is signed in yet.
 */
import { z } from 'zod'
import type { SystemPort } from '../system'
import { parse, UseCaseError } from '../usecases/_ctx'
import { signUpInput } from '../usecases/signUp'
import type { AuthProvider } from './provider'

/** At least 12 characters. Supabase Auth applies the project's own rules on top. */
export const supabaseSignUpInput = signUpInput.extend({ password: z.string().min(12).max(256) })
export type SupabaseSignUpInput = z.input<typeof supabaseSignUpInput>

export interface SupabaseSignUpDeps {
  system: Pick<SystemPort, 'createOrganisation' | 'addFirstOwner'>
  auth: AuthProvider
  now: Date
  /** Where the confirmation email's link lands: the app's /auth/callback. */
  redirectTo: string
}

export async function signUpWithSupabase(
  deps: SupabaseSignUpDeps,
  input: SupabaseSignUpInput,
): Promise<{ orgId: string; userId: string; needsConfirmation: boolean }> {
  const data = parse(supabaseSignUpInput, input)
  if (deps.auth.mode !== 'supabase') throw new UseCaseError('not_configured', 'Sign-up is not configured')
  const created = await deps.auth.signUp({ email: data.email, password: data.password, displayName: data.name, redirectTo: deps.redirectTo })
  if (!created.ok) {
    if (created.reason === 'already_registered') throw new UseCaseError('conflict', 'An account with this email already exists. Sign in instead.', ['email'])
    if (created.reason === 'weak_password') throw new UseCaseError('invalid_input', 'Choose a longer password.', ['password'])
    if (created.reason === 'rate_limited') throw new UseCaseError('blocked', 'Too many tries. Wait a minute and try again.')
    throw new UseCaseError('not_configured', 'Sign-up is not available right now')
  }
  const { orgId } = await deps.system.createOrganisation({ name: data.organisationName, at: deps.now })
  if ((await deps.system.addFirstOwner({ orgId, userId: created.userId, at: deps.now })) !== 'added') {
    throw new UseCaseError('conflict', 'The organisation could not be set up. Try again.')
  }
  return { orgId, userId: created.userId, needsConfirmation: created.needsConfirmation }
}
