/** Environment readers. Nothing here throws at import time; baseUrl() throws on a value no email link can be built on. */
import path from 'node:path'
import { checkBaseUrl } from '@identlayer/core'
import { clientAddressSettingProblems } from './client-address'

export type DataMode = 'local' | 'supabase'

export function dataMode(env: NodeJS.ProcessEnv = process.env): DataMode {
  return env['IDENTLAYER_DATA_MODE'] === 'supabase' ? 'supabase' : 'local'
}

/** Where local mode keeps its files. Gitignored. `IDENTLAYER_DATA_DIR` moves it, for tests and e2e runs. */
export function dataDir(env: NodeJS.ProcessEnv = process.env): string {
  const configured = env['IDENTLAYER_DATA_DIR']
  return configured !== undefined && configured.length > 0 ? path.resolve(configured) : path.resolve(process.cwd(), '.data')
}

/** Where the app is reached when IDENTLAYER_BASE_URL is not set: a local run only (checkStartupEnv refuses it in supabase mode in production). */
export const DEFAULT_BASE_URL = 'http://localhost:3000'

/** IDENTLAYER_BASE_URL is not an origin an email link can be built on. The message names the variable and the reason. */
export class BaseUrlError extends Error {
  constructor(reason: string) {
    super(`IDENTLAYER_BASE_URL is not usable: ${reason}. Set it to the app's public origin, such as https://app.example.com, with no path, query or fragment.`)
    this.name = 'BaseUrlError'
  }
}

/**
 * The public address of the app, for links in emails and sign-in: an http or
 * https origin, no trailing slash (core checkBaseUrl). Every email link is
 * built on it and must be one of core EMAIL_LINK_PATHS, so a value with a
 * path, query or fragment, or a host holding a refused word, throws
 * BaseUrlError here rather than stopping every email later.
 */
export function baseUrl(env: NodeJS.ProcessEnv = process.env): string {
  const configured = env['IDENTLAYER_BASE_URL']
  const value = configured !== undefined && configured.trim().length > 0 ? configured : DEFAULT_BASE_URL
  const checked = checkBaseUrl(value)
  if (!checked.ok) throw new BaseUrlError(checked.reason)
  return checked.origin
}

/**
 * The check run once when a server starts (src/instrumentation.ts), so a bad
 * setting stops the server with a clear message instead of failing on the
 * first email (hardening pass). In production: IDENTLAYER_BASE_URL, when
 * set, must pass baseUrl(); in supabase mode it must be set, because sign-in
 * links and every email link are built on it. A local run without it keeps
 * DEFAULT_BASE_URL. IDENTLAYER_CLIENT_IP_HEADER and IDENTLAYER_CLIENT_IP_HOP,
 * when set, must be usable (client-address.ts). Returns the problems; an empty list means none.
 */
export function startupEnvProblems(env: NodeJS.ProcessEnv = process.env): string[] {
  const problems: string[] = []
  const configured = env['IDENTLAYER_BASE_URL']
  const set = configured !== undefined && configured.trim().length > 0
  if (!set && dataMode(env) === 'supabase') {
    problems.push('IDENTLAYER_BASE_URL is not set. In supabase mode it must be the app\'s public origin, such as https://app.example.com, with no path, query or fragment.')
  } else {
    try {
      baseUrl(env)
    } catch (error) {
      problems.push(error instanceof Error ? error.message : 'IDENTLAYER_BASE_URL is not usable.')
    }
  }
  /* Which header holds the client address, if any (client-address.ts, question 296): a setting that cannot be used stops the server, as a bad base address does. */
  problems.push(...clientAddressSettingProblems(env))
  /* The test-only switches (test-door-limit.ts) are refused outright in supabase mode, where it would do nothing anyway. */
  if (dataMode(env) === 'supabase' && (env['IDENTLAYER_TEST_DOOR_LIMIT'] ?? '') !== '') {
    problems.push('IDENTLAYER_TEST_DOOR_LIMIT is a test-only switch for local mode. Remove it in supabase mode.')
  }
  if (dataMode(env) === 'supabase' && (env['IDENTLAYER_TEST_LINK_LIMIT'] ?? '') !== '') {
    problems.push('IDENTLAYER_TEST_LINK_LIMIT is a test-only switch for local mode. Remove it in supabase mode.')
  }
  return problems
}

/**
 * Throws with every problem startupEnvProblems finds in production. In every
 * other mode (development, test) it still throws on an unusable
 * IDENTLAYER_CLIENT_IP_HEADER or IDENTLAYER_CLIENT_IP_HOP (doors pass, 11
 * December 2026): until then a development server started and then failed
 * every request to a public door, from clientAddressSource(), with the same
 * message each time. A development server still reports a bad
 * IDENTLAYER_BASE_URL on first use, through baseUrl().
 */
export function checkStartupEnv(env: NodeJS.ProcessEnv = process.env): void {
  const problems = env['NODE_ENV'] === 'production' ? startupEnvProblems(env) : clientAddressSettingProblems(env)
  if (problems.length > 0) throw new Error(`The server cannot start. ${problems.join(' ')}`)
}
