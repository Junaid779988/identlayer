/**
 * The test-only door limit (doors pass, 11 December 2026): on only in local
 * mode with a whole number from 1 to 20, only for the walkthrough and
 * invitation per-address scopes, never above the real limit, and refused at
 * start in supabase mode.
 */
import { describe, expect, it } from 'vitest'
import { startupEnvProblems } from './env'
import { doorLimitFor, testDoorLimit } from './test-door-limit'

const env = (values: Record<string, string>) => values as unknown as NodeJS.ProcessEnv

describe('IDENTLAYER_TEST_DOOR_LIMIT', () => {
  it('is off unless set to a whole number from 1 to 20 in local mode', () => {
    expect(testDoorLimit(env({}))).toBeNull()
    expect(testDoorLimit(env({ IDENTLAYER_TEST_DOOR_LIMIT: '3' }))).toBe(3)
    for (const value of ['0', '21', '-1', '2.5', 'yes', '']) expect(testDoorLimit(env({ IDENTLAYER_TEST_DOOR_LIMIT: value }))).toBeNull()
    expect(testDoorLimit(env({ IDENTLAYER_TEST_DOOR_LIMIT: '3', IDENTLAYER_DATA_MODE: 'supabase' }))).toBeNull()
  })

  it('lowers only the walkthrough and invitation per-address limits, never raises one', () => {
    const on = env({ IDENTLAYER_TEST_DOOR_LIMIT: '3' })
    expect(doorLimitFor('walkthrough_address', 5, on)).toBe(3)
    expect(doorLimitFor('invite_address', 20, on)).toBe(3)
    for (const scope of ['walkthrough_everyone', 'invite_everyone', 'link_address', 'link_everyone', 'file_check']) expect(doorLimitFor(scope, 20, on)).toBe(20)
    expect(doorLimitFor('walkthrough_address', 2, env({ IDENTLAYER_TEST_DOOR_LIMIT: '9' }))).toBe(2)
    expect(doorLimitFor('invite_address', 20, env({}))).toBe(20)
  })

  it('stops a production server in supabase mode', () => {
    const base = { NODE_ENV: 'production', IDENTLAYER_DATA_MODE: 'supabase', IDENTLAYER_BASE_URL: 'https://app.example.com' }
    expect(startupEnvProblems(env(base))).toEqual([])
    expect(startupEnvProblems(env({ ...base, IDENTLAYER_TEST_DOOR_LIMIT: '3' })).join(' ')).toContain('IDENTLAYER_TEST_DOOR_LIMIT')
    expect(startupEnvProblems(env({ NODE_ENV: 'production', IDENTLAYER_TEST_DOOR_LIMIT: '3' }))).toEqual([])
  })
})
