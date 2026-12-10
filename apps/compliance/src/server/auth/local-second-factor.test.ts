import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('next/headers', () => ({ cookies: async () => ({ get: () => undefined, set: () => undefined, delete: () => undefined }) }))

import { createFakeAuthProvider, createMemoryFakeAuthBackend } from './fake-provider'
import { localAccountAal, localSecondFactorOn, localSessionAal, openLocalSession } from './local-second-factor'
import { totpCode } from './totp'

const ACCOUNT = { userId: 'user-local-demo-1', email: 'Demo.Owner@m6-homes.demo', displayName: 'Demo Owner' }

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('the test-only local second factor', () => {
  it('is on only in local mode with the switch set', () => {
    expect(localSecondFactorOn({ IDENTLAYER_TEST_LOCAL_SECOND_FACTOR: '1' } as unknown as NodeJS.ProcessEnv)).toBe(true)
    expect(localSecondFactorOn({} as unknown as NodeJS.ProcessEnv)).toBe(false)
    expect(localSecondFactorOn({ IDENTLAYER_TEST_LOCAL_SECOND_FACTOR: 'yes' } as unknown as NodeJS.ProcessEnv)).toBe(false)
    expect(localSecondFactorOn({ IDENTLAYER_TEST_LOCAL_SECOND_FACTOR: '1', IDENTLAYER_DATA_MODE: 'supabase' } as unknown as NodeJS.ProcessEnv)).toBe(false)
  })

  it('keeps a local account at aal2 with the switch off, as before', async () => {
    vi.stubEnv('IDENTLAYER_TEST_LOCAL_SECOND_FACTOR', '')
    expect(await localAccountAal(ACCOUNT.userId)).toBe('aal2')
  })

  it('reads aal1 with the switch on and no session', async () => {
    vi.stubEnv('IDENTLAYER_DATA_MODE', 'local')
    vi.stubEnv('IDENTLAYER_TEST_LOCAL_SECOND_FACTOR', '1')
    expect(await localAccountAal(ACCOUNT.userId)).toBe('aal1')
  })

  it('starts a session at aal1, with no password, and only a real code lifts it to aal2', async () => {
    const backend = createMemoryFakeAuthBackend()
    const key = openLocalSession(backend, ACCOUNT)
    expect(localSessionAal(backend, key, ACCOUNT.userId)).toBe('aal1')
    expect(backend.read().users[0]).toMatchObject({ email: 'demo.owner@m6-homes.demo', password: '', totp: null })

    let token: string | null = key
    const now = new Date('2026-12-10T08:00:00.000Z')
    const auth = createFakeAuthProvider({ backend, token: { get: () => token, set: (next) => void (token = next) }, now: () => now })
    expect(await auth.signInWithPassword(ACCOUNT.email, '')).toEqual({ ok: false, reason: 'invalid_credentials' })
    expect(await auth.secondFactorStep()).toBe('enrol')
    const started = await auth.startTotpEnrolment()
    if (!started.ok) throw new Error('enrolment did not start')
    expect((await auth.verifyTotp('000000', started.factorId)).ok).toBe(totpCode(started.secret, now) === '000000')
    expect(await auth.verifyTotp(totpCode(started.secret, now), started.factorId)).toEqual({ ok: true })
    expect(localSessionAal(backend, key, ACCOUNT.userId)).toBe('aal2')

    /* Someone else's token, or none, never reads as past the code. */
    expect(localSessionAal(backend, key, 'user-local-someone-else')).toBe('aal1')
    expect(localSessionAal(backend, null, ACCOUNT.userId)).toBe('aal1')

    /* A new session starts at aal1 again and asks for the code from the app already set up. */
    const again = openLocalSession(backend, ACCOUNT)
    token = again
    expect(localSessionAal(backend, again, ACCOUNT.userId)).toBe('aal1')
    expect(await auth.secondFactorStep()).toBe('verify')
    expect(backend.read().users).toHaveLength(1)
  })
})
