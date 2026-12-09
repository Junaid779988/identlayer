/**
 * The one place the app gets its Store from.
 *
 * `getStore()` returns the BARE store for the data mode. A bare store reads
 * and writes whichever organisation it is asked for, so it must never reach a
 * page or a server action. They call getContext() or getLinkContext() in
 * ./context.ts, which wrap the store for the person asking. A test greps the
 * source tree and fails if anything outside src/server imports this module.
 *
 * Modes (`IDENTLAYER_DATA_MODE`, default `local`):
 *  - `local`: createLocalStore persisted to `.data/local.json`, seeded with
 *    the demo on first use. Synthetic data, no network.
 *  - `supabase`: getSupabaseStore() returns the Postgres-backed Store from
 *    packages/db (./auth/database.ts). Without SUPABASE_DB_URL it throws NotConfiguredError,
 *    and no caller needs to change when it is filled in.
 */
import 'server-only'
import type { Store } from '@identlayer/core'
import { dataMode } from './env'
import { getSupabaseBareStore } from './auth/database'
import { openLocalStore, readSeedInfo } from './local-data'
import type { SeedResult } from './seed'

export { NotConfiguredError as NotConfigured } from './gateways/types'

export { localStorePath, openLocalStore, seedClockFromEnv } from './local-data'

/**
 * Seam for `supabase` mode: return a Store backed by Postgres with row-level
 * security, built on the request's Supabase client. The access rules in
 * packages/core's local store are the specification it must meet, and
 * supabase/tests is its test suite.
 */
export async function getSupabaseStore(): Promise<Store> {
  /* packages/db, on SUPABASE_DB_URL. Without it this throws NotConfiguredError, as before (docs/SUPABASE.md). */
  return getSupabaseBareStore()
}

const slot = globalThis as unknown as { __identlayerStore?: Promise<Store> }

/** The bare store. For src/server only. */
export function getStore(): Promise<Store> {
  if (dataMode() === 'supabase') return getSupabaseStore()
  slot.__identlayerStore ??= openLocalStore().catch((error: unknown) => {
    slot.__identlayerStore = undefined
    throw error
  })
  return slot.__identlayerStore
}

/** What the seed created, for the demo sign-in page and e2e tests. Null outside local mode or before the first seed. */
export function getSeedInfo(): SeedResult | null {
  return dataMode() === 'local' ? readSeedInfo() : null
}
