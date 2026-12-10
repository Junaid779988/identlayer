/**
 * "Confirm code" with the test-only local second factor on
 * (./local-second-factor.ts). The caller is read once per request
 * (session.ts, React cache), so it can still say aal1 after the code is
 * accepted: where the person goes next must not depend on that read.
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
vi.mock('../session', () => ({ ACCOUNT_COOKIE: 'il_account', PERSONA_COOKIE: 'il_persona', getCaller: async () => caller }))

import { verifySecondFactorAction, startSecondFactorAction } from './actions'
import { createFileFakeAuthBackend } from './fake-provider'
import { LOCAL_SECOND_FACTOR_COOKIE, localSessionAal } from './local-second-factor'
import { totpCode } from './totp'

let dir = ''
beforeEach(() => {
  jar.clear()
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'second-factor-actions-'))
  vi.stubEnv('IDENTLAYER_DATA_MODE', 'local')
  vi.stubEnv('IDENTLAYER_DATA_DIR', dir)
  vi.stubEnv('IDENTLAYER_TEST_LOCAL_SECOND_FACTOR', '1')
})
afterEach(() => {
  vi.unstubAllEnvs()
  fs.rmSync(dir, { recursive: true, force: true })
})

describe('the local second-factor actions', () => {
  it('sends an admin home once the code is accepted, even if the caller was read at aal1', async () => {
    const store = createFileFakeAuthBackend(path.join(dir, 'local-second-factor.json'))
    store.write({ users: [{ id: caller.userId, email: 'demo.admin@actions.demo', password: '', displayName: 'Demo Admin', totp: null }], sessions: { own: { userId: caller.userId, aal: 'aal1' } } })
    jar.set(LOCAL_SECOND_FACTOR_COOKIE, 'own')
    const started = await startSecondFactorAction()
    if (!started.ok) throw new Error('enrolment did not start')
    const result = await verifySecondFactorAction({ factorId: started.data.factorId, code: totpCode(started.data.secret, new Date()) })
    expect(result).toEqual({ ok: true, data: { next: '/app' } })
    expect(localSessionAal(store, 'own', caller.userId)).toBe('aal2')
  })

  it('refuses to start or verify on a session that belongs to someone else', async () => {
    const store = createFileFakeAuthBackend(path.join(dir, 'local-second-factor.json'))
    store.write({ users: [{ id: 'user-local-demo-owner', email: 'demo.owner@actions.demo', password: '', displayName: 'Demo Owner', totp: null }], sessions: { other: { userId: 'user-local-demo-owner', aal: 'aal1' } } })
    jar.set(LOCAL_SECOND_FACTOR_COOKIE, 'other')
    expect((await startSecondFactorAction()).ok).toBe(false)
    expect(store.read().users[0]?.totp).toBeNull()
    expect((await verifySecondFactorAction({ code: '123456' })).ok).toBe(false)
  })
})
