/**
 * pnpm --filter @identlayer/compliance seed:reset
 *
 * Deletes the local data directory (`.data`, or IDENTLAYER_DATA_DIR) and
 * seeds the demo again. Local mode only. Set IDENTLAYER_SEED_CLOCK to pin the
 * seed's "today", for example 2026-12-09T06:00:00.000Z.
 */
import { dataDir, dataMode } from '../src/server/env'
import { resetLocalStore } from '../src/server/local-data'

async function main(): Promise<void> {
  if (dataMode() !== 'local') throw new Error('seed:reset only runs in local mode. Unset IDENTLAYER_DATA_MODE.')
  const dir = dataDir()
  const seed = await resetLocalStore(dir)
  console.log(`Seeded the demo into ${dir}`)
  console.log(`Seed clock: ${seed.clock}`)
  console.log(`Open buyer link: ${seed.openLink.url}`)
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error)
  process.exit(1)
})
