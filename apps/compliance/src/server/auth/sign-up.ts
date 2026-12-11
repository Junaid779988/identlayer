/**
 * Sign-up in `supabase` mode: the person in Supabase Auth, then the
 * organisation and their membership as its owner, in one database
 * transaction, through the same system port the local sign-up uses. Like
 * signUpOrganisation it has no Ctx: nobody is signed in yet.
 */
import { z } from 'zod'
import type { AccountsGateway } from '../gateways/types'
import type { SystemPort } from '../system'
import { parse, UseCaseError } from '../usecases/_ctx'
import { takeBackAccount } from '../usecases/_undo'
import { signUpInput } from '../usecases/signUp'
import { acceptBySignUpInput, openInvitationSignUp, type InvitationDeps, type InvitationPass } from '../usecases/invitations'
import type { AuthProvider } from './provider'

/** At least 12 characters. Supabase Auth applies the project's own rules on top. */
export const supabaseSignUpInput = signUpInput.extend({ password: z.string().min(12).max(256) })
export type SupabaseSignUpInput = z.input<typeof supabaseSignUpInput>

export interface SupabaseSignUpDeps {
  system: Pick<SystemPort, 'createOrganisation' | 'addFirstOwner' | 'atomically' | 'recordOperatorTask' | 'organisationsOfPerson'>
  /** Takes the new person back out of Supabase Auth (deleteUser) when their organisation cannot be set up. */
  accounts: Pick<AccountsGateway, 'remove'>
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
  /*
   * The organisation and the owner membership are one database transaction:
   * both or neither. If it fails, the person Supabase Auth just created is
   * taken back out (deleteUser, only when they belong to no organisation),
   * tried again, then recorded for the platform team.
   */
  let orgId: string
  try {
    orgId = await deps.system.atomically(async () => {
      const made = await deps.system.createOrganisation({ name: data.organisationName, at: deps.now, type: data.organisationKind })
      if ((await deps.system.addFirstOwner({ orgId: made.orgId, userId: created.userId, at: deps.now })) !== 'added') {
        throw new UseCaseError('conflict', 'The organisation could not be set up. Try again.')
      }
      return made.orgId
    })
  } catch (error) {
    await takeBackAccount({ accounts: deps.accounts, system: deps.system }, { userId: created.userId, orgId: null, at: deps.now })
    throw error
  }
  return { orgId, userId: created.userId, needsConfirmation: created.needsConfirmation }
}

export const supabaseInvitationSignUpInput = acceptBySignUpInput.extend({ password: z.string().min(12).max(256) })
export type SupabaseInvitationSignUpInput = z.input<typeof supabaseInvitationSignUpInput>

export interface SupabaseInvitationSignUpDeps {
  system: InvitationDeps['system']
  accounts: Pick<AccountsGateway, 'remove'>
  auth: AuthProvider
  now: Date
  redirectTo: string
}

/**
 * Sign-up in `supabase` mode from an invitation, with a pass from the
 * invitation door (refuseUnlessThroughInvitationDoor): the person in Supabase
 * Auth, then the invitation accepted for them (the membership of the
 * inviting organisation, its close and events in one database transaction).
 * The invitation is read first, so a token that cannot be accepted makes no
 * account. If the acceptance is refused (the wrong address, or it was used or
 * withdrawn in between) the new person is taken back out of Supabase Auth.
 */
export async function signUpWithInvitation(deps: SupabaseInvitationSignUpDeps, pass: InvitationPass, input: SupabaseInvitationSignUpInput): Promise<{ orgId: string; userId: string; needsConfirmation: boolean }> {
  /* The invitation door's pass is spent before anything is read (openInvitationSignUp), as for the local sign-up. */
  const opened = await openInvitationSignUp(deps, pass, input.token)
  const data = parse(supabaseInvitationSignUpInput, input)
  if (deps.auth.mode !== 'supabase') throw new UseCaseError('not_configured', 'Sign-up is not configured')
  const found = opened.found
  if (found === null) throw new UseCaseError('not_found', 'This invitation was not found')
  if (found.state !== 'pending') throw new UseCaseError('blocked', 'This invitation cannot be accepted', [found.state === 'accepted' ? 'used' : found.state])
  /* A held organisation (suspended or read only) takes no new member: refused before Supabase Auth makes anyone or sends an email. */
  if (!found.available) throw new UseCaseError('blocked', 'This invitation cannot be accepted', ['unavailable'])
  const created = await deps.auth.signUp({ email: data.email, password: data.password, displayName: data.name, redirectTo: deps.redirectTo })
  if (!created.ok) {
    if (created.reason === 'already_registered') throw new UseCaseError('conflict', 'An account with this email already exists. Sign in instead.', ['email'])
    if (created.reason === 'weak_password') throw new UseCaseError('invalid_input', 'Choose a longer password.', ['password'])
    if (created.reason === 'rate_limited') throw new UseCaseError('blocked', 'Too many tries. Wait a minute and try again.')
    throw new UseCaseError('not_configured', 'Sign-up is not available right now')
  }
  try {
    const accepted = await opened.accept({ userId: created.userId, email: data.email })
    return { orgId: accepted.orgId, userId: created.userId, needsConfirmation: created.needsConfirmation }
  } catch (error) {
    await takeBackAccount({ accounts: deps.accounts, system: deps.system }, { userId: created.userId, orgId: null, at: deps.now })
    throw error
  }
}
