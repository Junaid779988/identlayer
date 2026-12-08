/** Environment readers. Nothing here throws at import time. */
import path from 'node:path'

export type DataMode = 'local' | 'supabase'

export function dataMode(env: NodeJS.ProcessEnv = process.env): DataMode {
  return env['IDENTLAYER_DATA_MODE'] === 'supabase' ? 'supabase' : 'local'
}

/** Where local mode keeps its files. Gitignored. `IDENTLAYER_DATA_DIR` moves it, for tests and e2e runs. */
export function dataDir(env: NodeJS.ProcessEnv = process.env): string {
  const configured = env['IDENTLAYER_DATA_DIR']
  return configured !== undefined && configured.length > 0 ? path.resolve(configured) : path.resolve(process.cwd(), '.data')
}

/** The public address of the app, for links in emails. No trailing slash. */
export function baseUrl(env: NodeJS.ProcessEnv = process.env): string {
  const configured = env['IDENTLAYER_BASE_URL']
  return (configured !== undefined && configured.length > 0 ? configured : 'http://localhost:3000').replace(/\/+$/, '')
}
