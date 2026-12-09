import { describe, expect, it } from 'vitest'
import { createFakeAuthProvider, createMemoryFakeAuthBackend, type FakeSessionToken } from './fake-provider'
import { base32Decode, base32Encode, totpCode, totpMatches } from './totp'

const RFC_SECRET = base32Encode(new TextEncoder().encode('12345678901234567890'))

describe('one-time codes', () => {
  it('match the RFC 6238 test values (SHA-1, last six digits)', () => {
    expect(RFC_SECRET).toBe('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ')
    expect(totpCode(RFC_SECRET, new Date(59_000))).toBe('287082')
    expect(totpCode(RFC_SECRET, new Date(1_111_111_109_000))).toBe('081804')
    expect(totpCode(RFC_SECRET, new Date(1_234_567_890_000))).toBe('005924')
    expect(totpCode(RFC_SECRET, new Date(2_000_000_000_000))).toBe('279037')
    expect([...base32Decode(RFC_SECRET)]).toEqual([...new TextEncoder().encode('12345678901234567890')])
  })

  it('accept the step before and after, and nothing further', () => {
    const at = new Date('2026-12-09T09:00:00.000Z')
    expect(totpMatches(RFC_SECRET, totpCode(RFC_SECRET, new Date(at.getTime() - 30_000)), at)).toBe(true)
    expect(totpMatches(RFC_SECRET, totpCode(RFC_SECRET, new Date(at.getTime() + 30_000)), at)).toBe(true)
    expect(totpMatches(RFC_SECRET, totpCode(RFC_SECRET, new Date(at.getTime() - 90_000)), at)).toBe(false)
  })
})

function cookie(): FakeSessionToken & { value: string | null } {
  const jar = {
    value: null as string | null,
    get: () => jar.value,
    set: (token: string | null) => {
      jar.value = token
    },
  }
  return jar
}

const PERSON = { id: '6b1d2c3e-4f50-4617-a829-3a4b5c6d7e8f', email: 'officer@demo-fake.test', password: 'a long demo password', displayName: 'Demo Fake Officer', totp: null }

describe('the fake sign-in provider', () => {
  it('signs in at aal1, sets up an authenticator app, and lifts the session to aal2 with a real code', async () => {
    let now = new Date('2026-12-09T09:00:00.000Z')
    const backend = createMemoryFakeAuthBackend({ users: [PERSON], sessions: {} })
    const token = cookie()
    const auth = createFakeAuthProvider({ backend, token, now: () => now })

    expect(await auth.currentUser()).toBeNull()
    expect(await auth.secondFactorStep()).toBeNull()
    expect(await auth.signInWithPassword('officer@demo-fake.test', 'wrong')).toEqual({ ok: false, reason: 'invalid_credentials' })
    expect(await auth.signInWithPassword('nobody@demo-fake.test', 'a long demo password')).toEqual({ ok: false, reason: 'invalid_credentials' })
    expect(await auth.signInWithPassword(' Officer@Demo-Fake.test ', 'a long demo password')).toEqual({ ok: true, userId: PERSON.id })
    expect(await auth.currentUser()).toEqual({ userId: PERSON.id, email: PERSON.email, displayName: 'Demo Fake Officer', aal: 'aal1' })
    expect(await auth.secondFactorStep()).toBe('enrol')

    const started = await auth.startTotpEnrolment()
    if (!started.ok) throw new Error('enrolment refused')
    expect(await auth.verifyTotp(totpCode(started.secret, new Date(now.getTime() + 300_000)), started.factorId)).toEqual({ ok: false, reason: 'invalid_code' })
    expect(await auth.verifyTotp(totpCode(started.secret, now), 'another-factor')).toEqual({ ok: false, reason: 'invalid_code' })
    expect(await auth.verifyTotp(totpCode(started.secret, now))).toEqual({ ok: false, reason: 'invalid_code' })
    expect(await auth.verifyTotp(totpCode(started.secret, now), started.factorId)).toEqual({ ok: true })
    expect((await auth.currentUser())?.aal).toBe('aal2')
    expect(await auth.secondFactorStep()).toBe('done')
    expect(await auth.startTotpEnrolment()).toEqual({ ok: false, reason: 'already_registered' })

    /* A new session starts at aal1 again and verifies with the app it has. */
    await auth.signOut()
    expect(token.value).toBeNull()
    expect(await auth.currentUser()).toBeNull()
    await auth.signInWithPassword(PERSON.email, PERSON.password)
    expect(await auth.secondFactorStep()).toBe('verify')
    now = new Date(now.getTime() + 600_000)
    expect(await auth.verifyTotp(totpCode(started.secret, new Date(now.getTime() - 600_000)))).toEqual({ ok: false, reason: 'invalid_code' })
    expect(await auth.verifyTotp(totpCode(started.secret, now))).toEqual({ ok: true })
    expect((await auth.currentUser())?.aal).toBe('aal2')
  })

  it('knows nobody from a token it did not issue', async () => {
    const token = cookie()
    token.value = 'made-up-token'
    const auth = createFakeAuthProvider({ backend: createMemoryFakeAuthBackend({ users: [PERSON], sessions: {} }), token })
    expect(await auth.currentUser()).toBeNull()
    expect(await auth.verifyTotp('123456')).toEqual({ ok: false, reason: 'invalid_code' })
  })

  it('cannot sign anyone up or follow a link: those need Supabase Auth', async () => {
    const auth = createFakeAuthProvider({ backend: createMemoryFakeAuthBackend(), token: cookie() })
    expect(await auth.signUp({ email: 'a@demo-fake.test', password: 'x'.repeat(12), displayName: 'Demo', redirectTo: 'x' })).toEqual({ ok: false, reason: 'unavailable' })
    expect(await auth.exchangeCode('a1b2c3d4-e5f6-7890')).toEqual({ ok: false, reason: 'invalid_credentials' })
  })
})

describe('sign-up on the fake sign-in provider', () => {
  it('creates a person in the database and in its own file, and refuses a taken address or a short password', async () => {
    const backend = createMemoryFakeAuthBackend({ users: [PERSON], sessions: {} })
    const added: string[] = []
    const auth = createFakeAuthProvider({ backend, token: cookie(), createAuthUser: async (id) => void added.push(id) })
    const created = await auth.signUp({ email: ' New@Demo-Fake.test ', password: 'another long demo password', displayName: ' Demo New Owner ', redirectTo: 'https://demo.invalid/auth/callback' })
    if (!created.ok) throw new Error('refused')
    expect(created.needsConfirmation).toBe(false)
    expect(added).toEqual([created.userId])
    expect(backend.read().users.find((user) => user.id === created.userId)).toMatchObject({ email: 'new@demo-fake.test', displayName: 'Demo New Owner', totp: null })
    expect(await auth.signUp({ email: 'officer@demo-fake.test', password: 'another long demo password', displayName: 'Demo', redirectTo: '' })).toEqual({ ok: false, reason: 'already_registered' })
    expect(await auth.signUp({ email: 'short@demo-fake.test', password: 'short', displayName: 'Demo', redirectTo: '' })).toEqual({ ok: false, reason: 'weak_password' })
    expect(added).toHaveLength(1)
  })

  it('is unavailable without a database to add people to, and nobody signs in with an empty password', async () => {
    const backend = createMemoryFakeAuthBackend({ users: [{ ...PERSON, password: '' }], sessions: {} })
    const auth = createFakeAuthProvider({ backend, token: cookie() })
    expect(await auth.signUp({ email: 'x@demo-fake.test', password: 'another long demo password', displayName: 'Demo', redirectTo: '' })).toEqual({ ok: false, reason: 'unavailable' })
    expect((await auth.signInWithPassword(PERSON.email, '')).ok).toBe(false)
  })
})
