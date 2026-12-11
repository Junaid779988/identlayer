/**
 * The one connection to the Supabase database, for the `supabase` data mode.
 * Server only. The connection string comes from SUPABASE_DB_URL and is never
 * logged; without it every caller gets NotConfiguredError and fails closed.
 */
import 'server-only'
import { atomically, createPostgresInvitations, createPostgresStore, lockDeciders, lockOrganisationRow, organisationIdsOfPerson, type SqlClient } from '@identlayer/db'
import type { SystemPortOptions } from '../system'
import { createPostgresClient } from '@identlayer/db/driver'
import type { Store } from '@identlayer/core'
import { NotConfiguredError } from '../gateways/types'
import { storeBoundToPerson, type BoundPerson } from './bound-store'
import { supabaseDatabaseUrl, type Env } from './config'

const slot = globalThis as unknown as { __identlayerSql?: SqlClient; __identlayerSupabaseStore?: Store }

export function getSupabaseSqlClient(env: Env = process.env): SqlClient {
  if (slot.__identlayerSql !== undefined) return slot.__identlayerSql
  const url = supabaseDatabaseUrl(env)
  if (url === null) throw new NotConfiguredError('The Supabase database (SUPABASE_DB_URL)')
  /* Supabase's transaction pooler (port 6543) keeps no prepared statements. */
  slot.__identlayerSql = createPostgresClient(url, { prepare: !/:6543\//.test(url) })
  return slot.__identlayerSql
}

/** The bare store in `supabase` mode: the service role, row-level security bypassed, every trigger in force. For src/server only, like getStore(). */
export function getSupabaseBareStore(env: Env = process.env): Store {
  slot.__identlayerSupabaseStore ??= createPostgresStore(getSupabaseSqlClient(env))
  return slot.__identlayerSupabaseStore
}

/**
 * The store for one signed-in person in `supabase` mode: every statement runs
 * as them under row-level security, with the assurance level of their session
 * (./bound-store.ts). Built per request; the connection pool is shared.
 */
export function getSupabasePersonStore(person: BoundPerson, env: Env = process.env): Store {
  return storeBoundToPerson(getSupabaseSqlClient(env), person)
}

/**
 * What supabase mode adds to the system port (../system.ts): the
 * organisations of a person in one query, as the service role, in place of
 * reading every organisation and its members.
 */
export function getSupabaseSystemOptions(env: Env = process.env): Required<Pick<SystemPortOptions, 'organisationsOfPerson' | 'atomically' | 'lockOrganisation' | 'lockDeciders' | 'invitations'>> {
  return {
    organisationsOfPerson: (userId) => organisationIdsOfPerson(getSupabaseSqlClient(env), userId),
    /* The bound stores and the service role's store share this client, so every write during fn joins one transaction. */
    atomically: (fn) => atomically(getSupabaseSqlClient(env), fn),
    /* Joins the open atomically, so the lock lasts until it commits. */
    lockOrganisation: (orgId) => lockOrganisationRow(getSupabaseSqlClient(env), orgId),
    /* The organisation's decider lock (app.lock_deciders), in the same open atomically. */
    lockDeciders: (orgId) => lockDeciders(getSupabaseSqlClient(env), orgId),
    /* Team invitations (app.invitations): joins the open atomically like every other call on the client. */
    invitations: createPostgresInvitations(() => getSupabaseSqlClient(env)),
  }
}
