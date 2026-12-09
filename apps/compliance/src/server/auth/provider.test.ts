import { describe, expect, it } from 'vitest'
import { NotConfiguredError } from '../gateways/types'
import { createNotConfiguredAuthProvider, createSupabaseAuthProvider, refusalFor, type ProviderError, type SupabaseAuthApi } from './provider'

const USER = { id: '5b7f0b3e-6f1e-4c55-9a3e-2d1c0b9a8f70', email: 'demo.officer@example.com', user_metadata: { display_name: 'Sara Demo' }, identities: [{}] }

function fakeAuth(overrides: Partial<SupabaseAuthApi> = {}, calls: Array<[string, unknown]> = []): SupabaseAuthApi {
  const ok = { error: null }
  return {
    async signInWithPassword(credentials) {
      calls.push(['signInWithPassword', credentials])
      return { data: { user: USER }, error: null }
    },
    async signUp(credentials) {
      calls.push(['signUp', credentials])
      return { data: { user: USER, session: null }, error: null }
    },
    async signInWithOtp(credentials) {
      calls.push(['signInWithOtp', credentials])
      return ok
    },
    async exchangeCodeForSession(code) {
      calls.push(['exchangeCodeForSession', code])
      return { data: { user: USER }, error: null }
    },
    async getUser() {
      return { data: { user: USER }, error: null }
    },
    async signOut() {
      calls.push(['signOut', null])
      return ok
    },
    mfa: baseMfa(),
    ...overrides,
  }
}

const VERIFIED = { id: 'factor-verified', factor_type: 'totp', status: 'verified' }
const UNVERIFIED = { id: 'factor-unverified', factor_type: 'totp', status: 'unverified' }

/** supabase-js's mfa slice: a session at aal2 and no factors, unless a test says otherwise. */
function baseMfa(overrides: Partial<SupabaseAuthApi['mfa']> = {}, calls: Array<[string, unknown]> = []): SupabaseAuthApi['mfa'] {
  return {
    async getAuthenticatorAssuranceLevel() {
      return { data: { currentLevel: 'aal2' }, error: null }
    },
    async listFactors() {
      return { data: { all: [], totp: [] }, error: null }
    },
    async enroll(params) {
      calls.push(['enroll', params])
      return { data: { id: 'factor-new', type: 'totp', totp: { qr_code: 'data:image/svg+xml;utf-8,<svg/>', secret: 'DEMOSECRET', uri: 'otpauth://totp/demo' } }, error: null }
    },
    async challengeAndVerify(params) {
      calls.push(['challengeAndVerify', params])
      return { data: {}, error: null }
    },
    async unenroll(params) {
      calls.push(['unenroll', params])
      return { data: {}, error: null }
    },
    ...overrides,
  }
}

const failure = (error: ProviderError) => async () => ({ data: { user: null, session: null }, error })

describe('the not configured provider', () => {
  it('refuses everything, so a page that needs a session fails closed', async () => {
    const auth = createNotConfiguredAuthProvider()
    expect(auth.mode).toBe('not_configured')
    await expect(auth.currentUser()).rejects.toBeInstanceOf(NotConfiguredError)
    await expect(auth.signInWithPassword('a@example.com', 'x')).rejects.toBeInstanceOf(NotConfiguredError)
    await expect(auth.sendMagicLink('a@example.com', 'https://example.com/auth/callback')).rejects.toBeInstanceOf(NotConfiguredError)
    await expect(auth.signUp({ email: 'a@example.com', password: 'x', displayName: 'Demo', redirectTo: 'x' })).rejects.toBeInstanceOf(NotConfiguredError)
  })
})

describe('the Supabase provider', () => {
  it('signs in with a password and normalises the email', async () => {
    const calls: Array<[string, unknown]> = []
    const auth = createSupabaseAuthProvider(fakeAuth({}, calls))
    expect(await auth.signInWithPassword('  Demo.Officer@Example.com ', 'correct horse')).toEqual({ ok: true, userId: USER.id })
    expect(calls[0]).toEqual(['signInWithPassword', { email: 'demo.officer@example.com', password: 'correct horse' }])
  })

  it('never says whether the email or the password was wrong', async () => {
    const unknown = createSupabaseAuthProvider(fakeAuth({ signInWithPassword: failure({ message: 'User not found', code: 'user_not_found', status: 400 }) }))
    const wrong = createSupabaseAuthProvider(fakeAuth({ signInWithPassword: failure({ message: 'Invalid login credentials', code: 'invalid_credentials', status: 400 }) }))
    expect(await unknown.signInWithPassword('a@example.com', 'x')).toEqual({ ok: false, reason: 'invalid_credentials' })
    expect(await wrong.signInWithPassword('a@example.com', 'x')).toEqual({ ok: false, reason: 'invalid_credentials' })
    const limited = createSupabaseAuthProvider(fakeAuth({ signInWithPassword: failure({ message: 'Too many', status: 429 }) }))
    expect(await limited.signInWithPassword('a@example.com', 'x')).toEqual({ ok: false, reason: 'rate_limited' })
  })

  it('signs up with the display name and the callback address, and spots a taken address', async () => {
    const calls: Array<[string, unknown]> = []
    const auth = createSupabaseAuthProvider(fakeAuth({}, calls))
    expect(await auth.signUp({ email: 'New@Example.com', password: 'long enough password', displayName: ' Omar Demo ', redirectTo: 'https://app.example.com/auth/callback' })).toEqual({
      ok: true,
      userId: USER.id,
      needsConfirmation: true,
    })
    expect(calls[0]).toEqual([
      'signUp',
      { email: 'new@example.com', password: 'long enough password', options: { emailRedirectTo: 'https://app.example.com/auth/callback', data: { display_name: 'Omar Demo' } } },
    ])
    const taken = createSupabaseAuthProvider(fakeAuth({ signUp: async () => ({ data: { user: { ...USER, identities: [] }, session: null }, error: null }) }))
    expect(await taken.signUp({ email: 'a@example.com', password: 'x'.repeat(12), displayName: 'Demo', redirectTo: 'x' })).toEqual({ ok: false, reason: 'already_registered' })
  })

  it('sends a magic link only to an existing account, and answers the same for an unknown one', async () => {
    const calls: Array<[string, unknown]> = []
    const auth = createSupabaseAuthProvider(fakeAuth({ signInWithOtp: async (c) => (calls.push(['otp', c]), { error: { message: 'Signups not allowed for otp', code: 'otp_disabled', status: 422 } }) }))
    expect(await auth.sendMagicLink('Someone@Example.com', 'https://app.example.com/auth/callback')).toEqual({ ok: true })
    expect(calls[0]).toEqual(['otp', { email: 'someone@example.com', options: { emailRedirectTo: 'https://app.example.com/auth/callback', shouldCreateUser: false } }])
    const limited = createSupabaseAuthProvider(fakeAuth({ signInWithOtp: async () => ({ error: { message: 'Rate limit', code: 'over_email_send_rate_limit', status: 429 } }) }))
    expect(await limited.sendMagicLink('a@example.com', 'x')).toEqual({ ok: false, reason: 'rate_limited' })
  })

  it('exchanges a well formed code and refuses a malformed one without calling Supabase', async () => {
    const calls: Array<[string, unknown]> = []
    const auth = createSupabaseAuthProvider(fakeAuth({}, calls))
    expect(await auth.exchangeCode('a1b2c3d4-e5f6-7890')).toEqual({ ok: true, userId: USER.id })
    expect(await auth.exchangeCode('<script>')).toEqual({ ok: false, reason: 'invalid_credentials' })
    expect(calls.filter(([name]) => name === 'exchangeCodeForSession')).toHaveLength(1)
  })

  it('reads the current user and the assurance level from Supabase, not from a claim the browser sent', async () => {
    const auth = createSupabaseAuthProvider(fakeAuth())
    expect(await auth.currentUser()).toEqual({ userId: USER.id, email: USER.email, displayName: 'Sara Demo', aal: 'aal2' })
    const single = createSupabaseAuthProvider(fakeAuth({ mfa: baseMfa({ getAuthenticatorAssuranceLevel: async () => ({ data: { currentLevel: 'aal1' }, error: null }) }) }))
    expect((await single.currentUser())?.aal).toBe('aal1')
    const broken = createSupabaseAuthProvider(fakeAuth({ mfa: baseMfa({ getAuthenticatorAssuranceLevel: async () => ({ data: { currentLevel: 'aal2' }, error: { message: 'x' } }) }) }))
    expect((await broken.currentUser())?.aal).toBe('aal1')
    const signedOut = createSupabaseAuthProvider(fakeAuth({ getUser: async () => ({ data: { user: null }, error: { message: 'Auth session missing', status: 401 } }) }))
    expect(await signedOut.currentUser()).toBeNull()
  })

  it('maps error codes to a few words and treats unknown codes as unavailable', () => {
    expect(refusalFor({ message: 'x', code: 'email_not_confirmed' })).toBe('email_not_confirmed')
    expect(refusalFor({ message: 'x', code: 'user_already_exists' })).toBe('already_registered')
    expect(refusalFor({ message: 'x', code: 'weak_password' })).toBe('weak_password')
    expect(refusalFor({ message: 'x', code: 'over_request_rate_limit' })).toBe('rate_limited')
    expect(refusalFor({ message: 'x', code: 'something_new', status: 500 })).toBe('unavailable')
  })
})

describe('the second factor with Supabase Auth', () => {
  const aal1 = { getAuthenticatorAssuranceLevel: async () => ({ data: { currentLevel: 'aal1' }, error: null }) }

  it('says which step a session is at', async () => {
    expect(await createSupabaseAuthProvider(fakeAuth()).secondFactorStep()).toBe('done')
    expect(await createSupabaseAuthProvider(fakeAuth({ mfa: baseMfa(aal1) })).secondFactorStep()).toBe('enrol')
    const withApp = baseMfa({ ...aal1, listFactors: async () => ({ data: { all: [VERIFIED], totp: [VERIFIED] }, error: null }) })
    expect(await createSupabaseAuthProvider(fakeAuth({ mfa: withApp })).secondFactorStep()).toBe('verify')
    const signedOut = createSupabaseAuthProvider(fakeAuth({ getUser: async () => ({ data: { user: null }, error: { message: 'Auth session missing', status: 401 } }) }))
    expect(await signedOut.secondFactorStep()).toBeNull()
  })

  it('starts an authenticator app, removing one left half set up, and refuses a second one', async () => {
    const calls: Array<[string, unknown]> = []
    const half = baseMfa({ ...aal1, listFactors: async () => ({ data: { all: [UNVERIFIED], totp: [] }, error: null }) }, calls)
    expect(await createSupabaseAuthProvider(fakeAuth({ mfa: half })).startTotpEnrolment()).toEqual({ ok: true, factorId: 'factor-new', qrCode: 'data:image/svg+xml;utf-8,<svg/>', secret: 'DEMOSECRET' })
    expect(calls).toEqual([
      ['unenroll', { factorId: UNVERIFIED.id }],
      ['enroll', { factorType: 'totp', friendlyName: 'Authenticator app' }],
    ])
    const done = baseMfa({ listFactors: async () => ({ data: { all: [VERIFIED], totp: [VERIFIED] }, error: null }) })
    expect(await createSupabaseAuthProvider(fakeAuth({ mfa: done })).startTotpEnrolment()).toEqual({ ok: false, reason: 'already_registered' })
  })

  it('checks a code only against a factor of the person, and never calls Supabase for a malformed code', async () => {
    const calls: Array<[string, unknown]> = []
    const mfa = baseMfa({ ...aal1, listFactors: async () => ({ data: { all: [VERIFIED, UNVERIFIED], totp: [VERIFIED] }, error: null }) }, calls)
    const auth = createSupabaseAuthProvider(fakeAuth({ mfa }))
    expect(await auth.verifyTotp('12 34 56')).toEqual({ ok: true })
    expect(await auth.verifyTotp('654321', UNVERIFIED.id)).toEqual({ ok: true })
    expect(await auth.verifyTotp('123456', 'someone-elses-factor')).toEqual({ ok: false, reason: 'invalid_code' })
    expect(await auth.verifyTotp('12345')).toEqual({ ok: false, reason: 'invalid_code' })
    expect(await auth.verifyTotp('abcdef')).toEqual({ ok: false, reason: 'invalid_code' })
    expect(calls).toEqual([
      ['challengeAndVerify', { factorId: VERIFIED.id, code: '123456' }],
      ['challengeAndVerify', { factorId: UNVERIFIED.id, code: '654321' }],
    ])
    const wrong = baseMfa({ listFactors: async () => ({ data: { all: [VERIFIED], totp: [VERIFIED] }, error: null }), challengeAndVerify: async () => ({ data: null, error: { message: 'Invalid TOTP code entered', code: 'mfa_verification_failed', status: 422 } }) })
    expect(await createSupabaseAuthProvider(fakeAuth({ mfa: wrong })).verifyTotp('123456')).toEqual({ ok: false, reason: 'invalid_code' })
    const limited = baseMfa({ listFactors: async () => ({ data: { all: [VERIFIED], totp: [VERIFIED] }, error: null }), challengeAndVerify: async () => ({ data: null, error: { message: 'Too many', status: 429 } }) })
    expect(await createSupabaseAuthProvider(fakeAuth({ mfa: limited })).verifyTotp('123456')).toEqual({ ok: false, reason: 'rate_limited' })
  })

  it('refuses every second factor call without keys', async () => {
    const auth = createNotConfiguredAuthProvider()
    await expect(auth.secondFactorStep()).rejects.toBeInstanceOf(NotConfiguredError)
    await expect(auth.startTotpEnrolment()).rejects.toBeInstanceOf(NotConfiguredError)
    await expect(auth.verifyTotp('123456')).rejects.toBeInstanceOf(NotConfiguredError)
  })
})
