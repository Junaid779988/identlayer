/**
 * Which accounts gateway `supabase` mode uses (../gateways/index.ts):
 *  - Supabase Auth's admin API, when SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY
 *    are set (the key never leaves the server and is never logged);
 *  - the fake sign-in provider's people, under the same conditions as the
 *    fake provider itself (fakeAuthFileFrom: tests and local end to end runs
 *    on a database on this computer only);
 *  - otherwise none: every call refuses, as before.
 */
import { createAuthPeople } from '@identlayer/db'
import { createClient } from '@supabase/supabase-js'
import { createSupabaseAccounts } from '../gateways/accounts'
import type { AccountsGateway } from '../gateways/types'
import { createFakeAccounts, createSupabaseAdminAccounts, type SupabaseAdminApi } from './accounts'
import { fakeAuthFileFrom, supabaseAuthConfig, supabaseServiceRoleKey, type Env } from './config'
import { createFileFakeAuthBackend } from './fake-provider'

/** Adds a made-up person to auth.users on the throwaway database, as Supabase Auth would, with their name in the metadata. Fake provider only. */
export async function insertFakeAuthUser(userId: string, email: string, displayName = ''): Promise<void> {
  const { getSupabaseSqlClient } = await import('./database')
  await getSupabaseSqlClient().transaction((tx) =>
    tx.query(`insert into auth.users (id, email, raw_user_meta_data) values ($1::uuid, $2, jsonb_build_object('display_name', $3::text))`, [userId, email, displayName]),
  )
}

/** Takes a made-up person out of auth.users again, as Supabase Auth's deleteUser would. Fake provider only. */
export async function deleteFakeAuthUser(userId: string): Promise<void> {
  const { getSupabaseSqlClient } = await import('./database')
  await getSupabaseSqlClient().transaction((tx) => tx.query(`delete from auth.users where id = $1::uuid`, [userId]))
}

async function databasePeople() {
  const { getSupabaseSqlClient } = await import('./database')
  return createAuthPeople(getSupabaseSqlClient())
}

/** The people in the database, built on first use so a missing SUPABASE_DB_URL fails the lookup, not the gateway. */
const people = {
  findByEmail: async (email: string) => (await databasePeople()).findByEmail(email),
  list: async () => (await databasePeople()).list(),
}

export function createProductionAccounts(env: Env = process.env): AccountsGateway {
  const config = supabaseAuthConfig(env)
  const serviceKey = supabaseServiceRoleKey(env)
  if (config !== null && serviceKey !== null) {
    const client = createClient(config.url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } })
    return createSupabaseAdminAccounts(client.auth.admin as unknown as SupabaseAdminApi, () => new Date(), people)
  }
  const fakeFile = fakeAuthFileFrom(env)
  if (fakeFile !== null) return createFakeAccounts({ backend: createFileFakeAuthBackend(fakeFile), createAuthUser: insertFakeAuthUser, removeAuthUser: deleteFakeAuthUser, people })
  return createSupabaseAccounts()
}
