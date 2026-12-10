import { z } from 'zod'
import { savedName } from './_names'
import type { AccountsGateway } from '../gateways/types'
import type { SystemPort } from '../system'
import { parse, UseCaseError } from './_ctx'
import { takeBackAccount } from './_undo'

export const signUpInput = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.email().max(254),
  organisationName: savedName(2, 160),
  /** A brokerage (the default) or a developer receiving buyer files (brief, section 4: "Developer portal"). */
  organisationKind: z.enum(['brokerage', 'developer']).default('brokerage'),
})
export type SignUpInput = z.input<typeof signUpInput>

/** What sign-up needs. There is nobody signed in yet, so there is no Ctx: like openPartyLink, it takes its parts. */
export interface SignUpDeps {
  system: Pick<SystemPort, 'createOrganisation' | 'addFirstOwner' | 'atomically' | 'recordOperatorTask' | 'organisationsOfPerson'>
  accounts: AccountsGateway
  now: Date
}

/** Where a new owner goes after sign-up: a brokerage to onboarding (licence, officer, team), a developer straight to its portal. */
export function pathAfterSignUp(kind: 'brokerage' | 'developer'): string {
  return kind === 'developer' ? '/developer/settings' : '/onboarding'
}

/**
 * Start a new brokerage or developer organisation: the organisation, the account of the person signing
 * up, and their membership as its owner. Everything else (licence, sector,
 * officer, team, plan) is onboarding, which picks up from what is on record.
 *
 * Local mode only for now. With the Supabase seam empty the accounts gateway
 * is `not_configured`, and sign-up says so before anything is written.
 */
export async function signUpOrganisation(deps: SignUpDeps, input: SignUpInput): Promise<{ orgId: string; userId: string }> {
  const data = parse(signUpInput, input)
  if (deps.accounts.mode !== 'local') throw new UseCaseError('not_configured', 'Sign-up is not configured')
  if ((await deps.accounts.findByEmail(data.email)) !== null) {
    throw new UseCaseError('conflict', 'An account with this email already exists on this computer. Sign in instead.', ['email'])
  }
  /*
   * The organisation and the owner membership are one write
   * (system.atomically: in local mode the local store's transaction, in
   * supabase mode one database transaction), so a failure leaves no
   * organisation without members. The account on this computer needs the
   * organisation's id, so it is made in between; it is not part of the
   * transaction, and if anything after it fails it is taken back out (tried
   * again, then recorded for the platform team), so nobody is left with an
   * account and no organisation.
   */
  let madeUserId: string | null = null
  try {
    return await deps.system.atomically(async () => {
      const { orgId } = await deps.system.createOrganisation({ name: data.organisationName, at: deps.now, type: data.organisationKind })
      const account = await deps.accounts.create({ orgId, displayName: data.name, email: data.email })
      madeUserId = account.userId
      if ((await deps.system.addFirstOwner({ orgId, userId: account.userId, at: deps.now })) !== 'added') {
        throw new UseCaseError('conflict', 'The organisation could not be set up. Try again.')
      }
      return { orgId, userId: account.userId }
    })
  } catch (error) {
    if (madeUserId !== null) await takeBackAccount(deps, { userId: madeUserId, orgId: null, at: deps.now })
    throw error
  }
}

/** Accounts made on this computer, for the local sign-in page. Names and organisations only, never an email. */
export async function localAccountsForSignIn(deps: { accounts: AccountsGateway; organisationName: (orgId: string) => Promise<string | null> }) {
  if (deps.accounts.mode !== 'local') return []
  const found: { userId: string; displayName: string; orgName: string }[] = []
  for (const account of await deps.accounts.list()) {
    const orgName = await deps.organisationName(account.orgId)
    if (orgName !== null) found.push({ userId: account.userId, displayName: account.displayName, orgName })
  }
  return found.sort((a, b) => a.orgName.localeCompare(b.orgName) || a.displayName.localeCompare(b.displayName))
}
