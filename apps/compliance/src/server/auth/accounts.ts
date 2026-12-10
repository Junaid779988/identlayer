/**
 * The accounts gateway in `supabase` mode: the people Supabase Auth holds,
 * reached through its admin API with the service role key. Server only.
 *
 * Used for two things, both started by a use-case that has already checked
 * who is asking:
 *  - naming a new compliance officer during onboarding: Supabase Auth invites
 *    them by email (`auth.admin.inviteUserByEmail`), and the app then adds
 *    their membership and the approval through the store, under the same
 *    named-officer rules as in local mode (submitOfficerApproval);
 *  - resetting a lost second factor after another owner approved the
 *    person's own request (approveSecondFactorReset): their authenticator
 *    apps are removed (`auth.admin.mfa.listFactors`, `auth.admin.mfa.deleteFactor`);
 *  - taking back an invitation whose membership could not be written, so
 *    nobody is left in Supabase Auth without an organisation
 *    (`auth.admin.deleteUser`).
 *
 * Looking a person up by email, and listing people, reads Supabase Auth's own
 * table through the database as the service role (createAuthPeople in
 * packages/db), not the admin API: the admin API has no lookup by email.
 *
 * Only these documented supabase-js calls are used, over the small slice
 * typed below, so it can be tested without a project. supabase-js marks the
 * admin MFA calls experimental.
 *
 * A fake behind the same gateway (createFakeAccounts) stands in for Supabase
 * Auth in tests and end to end runs, on the fake sign-in provider's file.
 */
import { randomUUID } from 'node:crypto'
import type { AuthPeople, AuthPerson } from '@identlayer/db'
import { AccountExistsError, type AccountRecord, type AccountsGateway } from '../gateways/types'
import type { FakeAuthBackend } from './fake-provider'
import { refusalFor, type ProviderError, type ProviderFactor, type ProviderUser } from './provider'

/* The slice of supabase-js's `auth.admin` this module uses. */
export interface SupabaseAdminApi {
  inviteUserByEmail(email: string, options?: { data?: object; redirectTo?: string }): Promise<{ data: { user: ProviderUser | null }; error: ProviderError | null }>
  getUserById(uid: string): Promise<{ data: { user: ProviderUser | null }; error: ProviderError | null }>
  deleteUser(id: string): Promise<{ data: unknown; error: ProviderError | null }>
  mfa: {
    listFactors(params: { userId: string }): Promise<{ data: { factors: ProviderFactor[] } | null; error: ProviderError | null }>
    deleteFactor(params: { id: string; userId: string }): Promise<{ data: { id: string } | null; error: ProviderError | null }>
  }
}

const normalise = (email: string): string => email.trim().toLowerCase()

function displayNameOf(user: ProviderUser): string {
  const name = user.user_metadata?.['display_name']
  return typeof name === 'string' ? name.trim() : ''
}

/** A failure of the admin API, by name only: no address, no key, no message from the provider. */
export class AccountsUnavailableError extends Error {
  constructor(what: string) {
    super(`${what} did not work`)
    this.name = 'AccountsUnavailableError'
  }
}

/** The people the database holds, for lookups by email and lists. Null in a unit test with no database: both then answer nothing. */
export type PeopleDirectory = Pick<AuthPeople, 'findByEmail' | 'list'> | null

const fromPerson = (person: AuthPerson): AccountRecord => ({ userId: person.userId, orgId: '', displayName: person.displayName, email: person.email, createdAt: person.createdAt })

export function createSupabaseAdminAccounts(admin: SupabaseAdminApi, now: () => Date = () => new Date(), people: PeopleDirectory = null): AccountsGateway {
  return {
    mode: 'supabase',

    async create({ displayName, email, redirectTo }) {
      const { data, error } = await admin.inviteUserByEmail(normalise(email), {
        data: { display_name: displayName.trim() },
        ...(redirectTo === undefined ? {} : { redirectTo }),
      })
      if (error !== null) {
        if (refusalFor(error) === 'already_registered') throw new AccountExistsError()
        throw new AccountsUnavailableError('The invitation')
      }
      if (data.user === null) throw new AccountsUnavailableError('The invitation')
      return { userId: data.user.id, orgId: '', displayName: displayName.trim(), email: normalise(email), createdAt: now().toISOString() }
    },

    async get(userId) {
      const { data, error } = await admin.getUserById(userId)
      if (error !== null || data.user === null) return null
      return { userId: data.user.id, orgId: '', displayName: displayNameOf(data.user), email: data.user.email ?? '', createdAt: '' }
    },

    async findByEmail(email) {
      const found = people === null ? null : await people.findByEmail(email)
      return found === null ? null : fromPerson(found)
    },

    async list() {
      return people === null ? [] : (await people.list()).map(fromPerson)
    },

    async remove(userId) {
      const { error } = await admin.deleteUser(userId)
      if (error !== null) throw new AccountsUnavailableError('Removing the invited person')
    },

    async resetSecondFactor(userId) {
      const { data, error } = await admin.mfa.listFactors({ userId })
      if (error !== null || data === null) throw new AccountsUnavailableError('Reading the second factor')
      const totp = data.factors.filter((factor) => factor.factor_type === 'totp')
      for (const factor of totp) {
        const removed = await admin.mfa.deleteFactor({ id: factor.id, userId })
        if (removed.error !== null) throw new AccountsUnavailableError('Removing the second factor')
      }
      return totp.length > 0 ? 'removed' : 'none'
    },
  }
}

/**
 * The same gateway over the fake sign-in provider's people (./fake-provider.ts).
 * An invited person has no password until they set one, so they cannot sign
 * in with one; `createAuthUser` adds them to the database's auth.users, as
 * Supabase Auth would. Resetting the second factor removes their app and ends
 * their sessions, as Supabase Auth does when a verified factor is deleted.
 */
export function createFakeAccounts(options: {
  backend: FakeAuthBackend
  createAuthUser: (userId: string, email: string, displayName: string) => Promise<void>
  /** Takes the person out of auth.users again, as Supabase Auth's deleteUser would. */
  removeAuthUser?: (userId: string) => Promise<void>
  /** Lookups by email and lists from the database, as in production. Without it, from the fake's own people. */
  people?: PeopleDirectory
  now?: () => Date
}): AccountsGateway {
  const { backend, createAuthUser } = options
  const people = options.people ?? null
  const now = options.now ?? (() => new Date())
  const record = (user: { id: string; email: string; displayName: string | null }): AccountRecord => ({ userId: user.id, orgId: '', displayName: user.displayName ?? '', email: user.email, createdAt: '' })
  return {
    mode: 'supabase',

    async create({ displayName, email }) {
      const state = backend.read()
      const address = normalise(email)
      if (state.users.some((user) => user.email === address)) throw new AccountExistsError()
      const user = { id: randomUUID(), email: address, password: '', displayName: displayName.trim(), totp: null }
      await createAuthUser(user.id, address, user.displayName)
      /* Read again after the wait: another person made meanwhile must not be written over. */
      const latest = backend.read()
      backend.write({ ...latest, users: [...latest.users, user] })
      return { ...record(user), createdAt: now().toISOString() }
    },

    async get(userId) {
      const user = backend.read().users.find((item) => item.id === userId)
      return user === undefined ? null : record(user)
    },

    async findByEmail(email) {
      if (people !== null) {
        const found = await people.findByEmail(email)
        return found === null ? null : fromPerson(found)
      }
      const user = backend.read().users.find((item) => item.email === normalise(email))
      return user === undefined ? null : record(user)
    },

    async list() {
      if (people !== null) return (await people.list()).map(fromPerson)
      return backend.read().users.map(record)
    },

    async remove(userId) {
      const state = backend.read()
      const sessions = Object.fromEntries(Object.entries(state.sessions).filter(([, session]) => session.userId !== userId))
      backend.write({ users: state.users.filter((item) => item.id !== userId), sessions })
      await options.removeAuthUser?.(userId)
    },

    async resetSecondFactor(userId) {
      const state = backend.read()
      const user = state.users.find((item) => item.id === userId)
      if (user === undefined || user.totp === null) return 'none'
      const sessions = Object.fromEntries(Object.entries(state.sessions).filter(([, session]) => session.userId !== userId))
      backend.write({ users: state.users.map((item) => (item.id === userId ? { ...item, totp: null } : item)), sessions })
      return 'removed'
    },
  }
}
