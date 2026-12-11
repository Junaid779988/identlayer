/**
 * Test only: a low per-address limit on the walkthrough and invitation doors,
 * so a browser test can reach their limited states in a few tries (doors
 * pass, 11 December 2026; `e2e/doors.spec.ts`). The real numbers (5 and 20 a
 * minute per address, context.ts) would need that many requests per check.
 *
 * With IDENTLAYER_TEST_DOOR_LIMIT set to a whole number from 1 to 20, and
 * only in local mode, the per-address limit of the walkthrough forms
 * (`walkthrough_address`) and of the invitation page and its actions
 * (`invite_address`) is that number when it is lower than the real one. The
 * limits for everyone together, the party link's and the file check's are
 * untouched. With the switch off, or in supabase mode, nothing changes, and
 * checkStartupEnv (env.ts) refuses to start a production server in supabase
 * mode with it set. Same guard as IDENTLAYER_TEST_ERROR_PAGES
 * (test-failure.ts) and IDENTLAYER_TEST_LOCAL_SECOND_FACTOR.
 */
import { dataMode } from './env'

export const TEST_DOOR_LIMIT_SWITCH = 'IDENTLAYER_TEST_DOOR_LIMIT'

/** The scopes the switch lowers: the per-address limits of the two doors this pass tests in a browser. */
export const TEST_DOOR_LIMIT_SCOPES = ['walkthrough_address', 'invite_address'] as const

/** The test limit, or null when the switch is off, out of range, or the app is in supabase mode. */
export function testDoorLimit(env: NodeJS.ProcessEnv = process.env): number | null {
  if (dataMode(env) !== 'local') return null
  const raw = env[TEST_DOOR_LIMIT_SWITCH]
  if (raw === undefined || !/^\d{1,2}$/.test(raw)) return null
  const value = Number(raw)
  return value >= 1 && value <= 20 ? value : null
}

/**
 * Test only, the same guard (site pass, 11 December 2026;
 * `e2e/link-limits.spec.ts`): with IDENTLAYER_TEST_LINK_LIMIT set to a whole
 * number from 1 to 60, and only in local mode, the per-token party link limit
 * (`link_row`, 60 a minute, context.ts) is that number when lower, so a
 * browser test can flood one link in a few tries and see another link of the
 * same organisation still open. The per-address, unknown-token and
 * per-organisation limits are untouched.
 */
export const TEST_LINK_LIMIT_SWITCH = 'IDENTLAYER_TEST_LINK_LIMIT'

/** The scope the link switch lowers: the per-token count of a party link. */
export const TEST_LINK_LIMIT_SCOPES = ['link_row'] as const

/** The test per-token link limit, or null when the switch is off, out of range, or the app is in supabase mode. */
export function testLinkLimit(env: NodeJS.ProcessEnv = process.env): number | null {
  if (dataMode(env) !== 'local') return null
  const raw = env[TEST_LINK_LIMIT_SWITCH]
  if (raw === undefined || !/^\d{1,2}$/.test(raw)) return null
  const value = Number(raw)
  return value >= 1 && value <= 60 ? value : null
}

/** The limit a door scope counts to: the real one, or a test limit when its switch is on, lower, and the scope is one it covers. */
export function doorLimitFor(scope: string, limit: number, env: NodeJS.ProcessEnv = process.env): number {
  const door = (TEST_DOOR_LIMIT_SCOPES as readonly string[]).includes(scope) ? testDoorLimit(env) : null
  const link = (TEST_LINK_LIMIT_SCOPES as readonly string[]).includes(scope) ? testLinkLimit(env) : null
  const test = door ?? link
  return test === null ? limit : Math.min(limit, test)
}
