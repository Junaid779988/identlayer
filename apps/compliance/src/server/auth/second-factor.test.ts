/**
 * The second-factor screen with the test-only local second factor on
 * (./local-second-factor.ts): it describes the signed-in account's own
 * session only. A token left by someone else in the same browser reads as
 * signed out, never as their step.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const jar = new Map<string, string>()
vi.mock('next/headers', () => ({
  cookies: async () => ({
    get: (name: string) => (jar.has(name) ? { name, value: jar.get(name) } : undefined),
    set: (name: string, value: string) => void jar.set(name, value),
    delete: (name: string) => void jar.delete(name),
  }),
}))
const caller = { userId: 'user-local-demo-admin', orgId: 'DEMO-ORG-1', role: 'admin', orgType: 'brokerage', aal: 'aal1', sectorPackId: null }
vi.mock('../session', () => ({ getCaller: async () => caller }))

import { createFileFakeAuthBackend } from './fake-provider'
import { LOCAL_SECOND_FACTOR_COOKIE } from './local-second-factor'
import { secondFactorView } from './second-factor'

let dir = ''
beforeEach(() => {
  jar.clear()
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'second-factor-view-'))
  vi.stubEnv('IDENTLAYER_DATA_MODE', 'local')
  vi.stubEnv('IDENTLAYER_DATA_DIR', dir)
  vi.stubEnv('IDENTLAYER_TEST_LOCAL_SECOND_FACTOR', '1')
})
afterEach(() => {
  vi.unstubAllEnvs()
  fs.rmSync(dir, { recursive: true, force: true })
})

describe('secondFactorView with the test-only local second factor', () => {
  it('reads someone else\'s session as signed out', async () => {
    const store = createFileFakeAuthBackend(path.join(dir, 'local-second-factor.json'))
    store.write({ users: [{ id: 'user-local-demo-owner', email: 'demo.owner@view.demo', password: '', displayName: 'Demo Owner', totp: null }], sessions: { other: { userId: 'user-local-demo-owner', aal: 'aal2' } } })
    jar.set(LOCAL_SECOND_FACTOR_COOKIE, 'other')
    expect(await secondFactorView()).toEqual({ state: 'signed_out' })
  })

  it('shows the signed-in account its own step', async () => {
    const store = createFileFakeAuthBackend(path.join(dir, 'local-second-factor.json'))
    store.write({ users: [{ id: caller.userId, email: 'demo.admin@view.demo', password: '', displayName: 'Demo Admin', totp: null }], sessions: { own: { userId: caller.userId, aal: 'aal1' } } })
    jar.set(LOCAL_SECOND_FACTOR_COOKIE, 'own')
    expect(await secondFactorView()).toEqual({ state: 'enrol', home: '/app' })
  })
})
