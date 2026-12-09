/**
 * Settings for the `supabase` data mode, read from the environment. Nothing
 * here is a secret in the repository: every value comes from the host's
 * environment (docs/SUPABASE.md lists them). Nothing throws at import time.
 *
 *   SUPABASE_URL               the project's API address (https://<ref>.supabase.co)
 *   SUPABASE_ANON_KEY          the public "anon" key, for Supabase Auth
 *   SUPABASE_DB_URL            the Postgres connection string of the `postgres` role, for the store
 *   SUPABASE_SERVICE_ROLE_KEY  optional: the service role key, for the accounts gateway (admin API)
 */

/** The environment, or any object shaped like it (tests). */
export type Env = Readonly<Record<string, string | undefined>>

export const SUPABASE_SETTINGS = {
  url: 'SUPABASE_URL',
  anonKey: 'SUPABASE_ANON_KEY',
  dbUrl: 'SUPABASE_DB_URL',
  serviceRoleKey: 'SUPABASE_SERVICE_ROLE_KEY',
} as const

export interface SupabaseAuthConfig {
  url: string
  anonKey: string
}

function read(env: Env, name: string): string | null {
  const value = env[name]
  return value !== undefined && value.trim().length > 0 ? value.trim() : null
}

/** An https address, or http on this computer (the Supabase CLI's local stack). */
export function isAcceptableProjectUrl(value: string): boolean {
  let parsed: URL
  try {
    parsed = new URL(value)
  } catch {
    return false
  }
  if (parsed.protocol === 'https:') return true
  return parsed.protocol === 'http:' && (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')
}

/** Supabase Auth settings, or null when either is missing or the address is not acceptable. */
export function supabaseAuthConfig(env: Env = process.env): SupabaseAuthConfig | null {
  const url = read(env, SUPABASE_SETTINGS.url)
  const anonKey = read(env, SUPABASE_SETTINGS.anonKey)
  if (url === null || anonKey === null || !isAcceptableProjectUrl(url)) return null
  return { url: url.replace(/\/+$/, ''), anonKey }
}

/** The store's connection string, or null. */
export function supabaseDatabaseUrl(env: Env = process.env): string | null {
  const value = read(env, SUPABASE_SETTINGS.dbUrl)
  if (value === null) return null
  return /^postgres(ql)?:\/\//.test(value) ? value : null
}

export function supabaseServiceRoleKey(env: Env = process.env): string | null {
  return read(env, SUPABASE_SETTINGS.serviceRoleKey)
}

/** The names (never the values) of the settings the supabase mode still needs. */
export function missingSupabaseSettings(env: Env = process.env): string[] {
  const missing: string[] = []
  const url = read(env, SUPABASE_SETTINGS.url)
  if (url === null || !isAcceptableProjectUrl(url)) missing.push(SUPABASE_SETTINGS.url)
  if (read(env, SUPABASE_SETTINGS.anonKey) === null) missing.push(SUPABASE_SETTINGS.anonKey)
  if (supabaseDatabaseUrl(env) === null) missing.push(SUPABASE_SETTINGS.dbUrl)
  return missing
}
