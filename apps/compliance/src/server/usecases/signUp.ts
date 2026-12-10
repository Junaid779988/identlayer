import { z } from 'zod'
import type { AccountsGateway } from '../gateways/types'
import type { SystemPort } from '../system'
import { parse, UseCaseError } from './_ctx'
import { takeBackAccount } from './_undo'

export const signUpInput = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.email().max(254),
  organisationName: z.string().trim().min(2).max(160),
})
export type SignUpInput = z.input<typeof signUpInput>

/** What sign-up needs. There is nobody signed in yet, so there is no Ctx: like openPartyLink, it takes its parts. */
export interface SignUpDeps {
  system: Pick<SystemPort, 'createOrganisation' | 'addFirstOwner' | 'atomically' | 'recordOperatorTask' | 'organisationsOfPerson'>
  accounts: AccountsGateway
  now: Date
}

/**
 * Start a new brokerage: the organisation, the account of the person signing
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
  const { orgId } = await deps.system.createOrganisation({ name: data.organisationName, at: deps.now })
  const account = await deps.accounts.create({ orgId, displayName: data.name, email: data.email })
  /*
   * The person exists from here on. If they cannot be made the owner, take
   * them back out, so nobody is left with an account and no organisation
   * (tried again, then recorded for the platform team). The organisation
   * itself has no members and nobody can sign in to it.
   */
  let added: 'added' | 'refused'
  try {
    added = await deps.system.addFirstOwner({ orgId, userId: account.userId, at: deps.now })
  } catch (error) {
    await takeBackAccount(deps, { userId: account.userId, orgId, at: deps.now })
    throw error
  }
  if (added !== 'added') {
    await takeBackAccount(deps, { userId: account.userId, orgId, at: deps.now })
    throw new UseCaseError('conflict', 'The organisation could not be set up. Try again.')
  }
  return { orgId, userId: account.userId }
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
