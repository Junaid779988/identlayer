/**
 * Opening and seeding the local store. Kept apart from data.ts so the
 * seed:reset script can use it outside Next (data.ts is server-only).
 * Like data.ts, this hands out the bare store: for src/server and scripts only.
 */
import type { Store } from '@identlayer/core'
import fs from 'node:fs'
import path from 'node:path'
import { baseUrl, dataDir } from './env'
import { createLocalGateways } from './gateways'
import { createLocalHost } from './local-host'
import { defaultSeedClock, seedDemo, type SeedResult } from './seed'

export function localStorePath(dir: string = dataDir()): string {
  return path.join(dir, 'local.json')
}

export function seedInfoPath(dir: string = dataDir()): string {
  return path.join(dir, 'seed.json')
}

/** The seed clock: `IDENTLAYER_SEED_CLOCK` when set (tests, e2e, screenshots), otherwise ten in the morning in Dubai on today's Dubai date (defaultSeedClock). */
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

/** What the last seed created, or null before the first seed. */
export function readSeedInfo(dir: string = dataDir()): SeedResult | null {
  try {
    return JSON.parse(fs.readFileSync(seedInfoPath(dir), 'utf8')) as SeedResult
  } catch {
    return null
  }
}

/** Delete everything local mode keeps on disk and seed again from nothing. */
export async function resetLocalStore(dir: string = dataDir()): Promise<SeedResult> {
  fs.rmSync(dir, { recursive: true, force: true })
  await openLocalStore(dir)
  const info = readSeedInfo(dir)
  if (info === null) throw new Error('The seed did not write its summary')
  return info
}
