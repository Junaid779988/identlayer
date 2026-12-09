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
 *  - `supabase`: a seam. getSupabaseStore() is where the Postgres-backed
 *    Store will be returned from. Until then it throws NotConfiguredError,
 *    and no caller needs to change when it is filled in.
 */
import 'server-only'
import type { Store } from '@identlayer/core'
import fs from 'node:fs'
import path from 'node:path'
import { baseUrl, dataDir, dataMode } from './env'
import { createLocalGateways } from './gateways'
import { NotConfiguredError } from './gateways/types'
import { createLocalHost } from './local-host'
import { defaultSeedClock, seedDemo, type SeedResult } from './seed'

export { NotConfiguredError as NotConfigured } from './gateways/types'

export function localStorePath(dir: string = dataDir()): string {
  return path.join(dir, 'local.json')
}

function seedInfoPath(dir: string = dataDir()): string {
  return path.join(dir, 'seed.json')
}

/** The seed clock: `IDENTLAYER_SEED_CLOCK` when set (tests, e2e, screenshots), otherwise six in the morning today. */
export function seedClockFromEnv(env: NodeJS.ProcessEnv = process.env): Date {
  const configured = env['IDENTLAYER_SEED_CLOCK']
  if (configured !== undefined && configured.length > 0) {
    const parsed = new Date(configured)
    if (Number.isNaN(parsed.getTime())) throw new Error('IDENTLAYER_SEED_CLOCK is not a valid date')
    return parsed
  }
  return defaultSeedClock()
}

/** Open the local store, seeding it when it is empty. Used by getStore() and by the seed:reset script. */
export async function openLocalStore(dir: string = dataDir()): Promise<Store> {
  fs.mkdirSync(dir, { recursive: true })
  const host = await createLocalHost({ path: localStorePath(dir) })
  if ((await host.store.organisations.list()).length === 0) {
    const result = await seedDemo(host, { clock: seedClockFromEnv(), gateways: createLocalGateways(dir), baseUrl: baseUrl() })
    fs.writeFileSync(seedInfoPath(dir), JSON.stringify(result, null, 2), 'utf8')
  }
  return host.store
}

/**
 * Seam for `supabase` mode: return a Store backed by Postgres with row-level
 * security, built on the request's Supabase client. The access rules in
 * packages/core's local store are the specification it must meet, and
 * supabase/tests is its test suite.
 */
export async function getSupabaseStore(): Promise<Store> {
  throw new NotConfiguredError('The Supabase data mode')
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
  if (dataMode() !== 'local') return null
  try {
    return JSON.parse(fs.readFileSync(seedInfoPath(), 'utf8')) as SeedResult
  } catch {
    return null
  }
}
