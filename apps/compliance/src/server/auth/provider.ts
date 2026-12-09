/**
 * The sign-in provider behind the app's session (../session.ts).
 *
 * Two implementations:
 *  - not configured: every call throws NotConfiguredError, so with no keys
 *    every gated page fails closed and nothing pretends to sign anyone in;
 *  - Supabase Auth: password sign-in, sign-up, magic links and the
 *    assurance level of the session, over the small slice of the supabase-js
 *    auth client defined below (so it can be tested without a project).
 *
 * The provider says who someone is. It never says what they may do: that is
 * their membership, read from the database (./session-map.ts).
 *
 * Answers are deliberately coarse. A magic link request answers the same
 * whether or not the email has an account, and a failed password sign-in
 * says "these details did not work" whether the email or the password was
 * wrong.
 */
import { NotConfiguredError } from '../gateways/types'
import { aalFromClaim } from '../access'

/* The slice of the supabase-js auth client this module uses. */

export interface ProviderUser {
  id: string
  email?: string | null
  user_metadata?: Record<string, unknown> | null
  identities?: unknown[] | null
}

export interface ProviderError {
  message: string
  code?: string | null
  status?: number | null
}

export interface SupabaseAuthApi {
  signInWithPassword(credentials: { email: string; password: string }): Promise<{ data: { user: ProviderUser | null }; error: ProviderError | null }>
  signUp(credentials: {
    email: string
    password: string
    options?: { emailRedirectTo?: string; data?: Record<string, unknown> }
  }): Promise<{ data: { user: ProviderUser | null; session: unknown }; error: ProviderError | null }>
  signInWithOtp(credentials: { email: string; options?: { emailRedirectTo?: string; shouldCreateUser?: boolean } }): Promise<{ error: ProviderError | null }>
  exchangeCodeForSession(code: string): Promise<{ data: { user: ProviderUser | null }; error: ProviderError | null }>
  getUser(): Promise<{ data: { user: ProviderUser | null }; error: ProviderError | null }>
  signOut(): Promise<{ error: ProviderError | null }>
  mfa: {
    getAuthenticatorAssuranceLevel(): Promise<{ data: { currentLevel: string | null; nextLevel?: string | null } | null; error: ProviderError | null }>
    /** Every factor of the signed-in person: `all` holds verified and unverified ones, `totp` only verified ones. */
    listFactors(): Promise<{ data: { all: ProviderFactor[]; totp: ProviderFactor[] } | null; error: ProviderError | null }>
    enroll(params: { factorType: 'totp'; friendlyName?: string }): Promise<{
      data: { id: string; type: string; totp: { qr_code: string; secret: string; uri: string } } | null
      error: ProviderError | null
    }>
    challengeAndVerify(params: { factorId: string; code: string }): Promise<{ data: unknown; error: ProviderError | null }>
    unenroll(params: { factorId: string }): Promise<{ data: unknown; error: ProviderError | null }>
  }
}

export interface ProviderFactor {
  id: string
  factor_type: string
  status: string
}

/* What the app sees */

export interface AuthUser {
  userId: string
  email: string | null
  displayName: string | null
  /** `aal2` only after a verified second factor in this session. */
  aal: 'aal1' | 'aal2'
}

export type AuthRefusal = 'invalid_credentials' | 'email_not_confirmed' | 'already_registered' | 'weak_password' | 'rate_limited' | 'invalid_code' | 'unavailable'

/**
 * Where a signed-in person stands with the second factor (an authenticator
 * app, TOTP):
 *  - `done`: this session has passed it (`aal2`);
 *  - `verify`: they have an authenticator app and this session has not used it yet;
 *  - `enrol`: they have none yet.
 */
export type SecondFactorStep = 'done' | 'verify' | 'enrol'

/** A new authenticator app waiting for its first code. The factor id is the person's own; the secret is shown once, to them. */
export interface TotpEnrolment {
  factorId: string
  /** The QR code as supabase-js returns it: a data address of an SVG image (`data:image/svg+xml;utf-8,<svg ...>`). */
  qrCode: string
  secret: string
}

export type AuthResult<T = { userId: string }> = ({ ok: true } & T) | { ok: false; reason: AuthRefusal }

export interface AuthProvider {
  mode: 'supabase' | 'not_configured'
  signInWithPassword(email: string, password: string): Promise<AuthResult>
  /** Creates the person. `needsConfirmation` is true until they follow the link in the email Supabase sends. */
  signUp(input: { email: string; password: string; displayName: string; redirectTo: string }): Promise<AuthResult<{ userId: string; needsConfirmation: boolean }>>
  /** Sends a sign-in link to an existing account. Answers ok whether or not the account exists. */
  sendMagicLink(email: string, redirectTo: string): Promise<AuthResult<object>>
  /** Finishes a magic link or an email confirmation: the `code` from the callback address. */
  exchangeCode(code: string): Promise<AuthResult>
  /** The person signed in on this request, checked with Supabase Auth (never only the cookie), or null. */
  currentUser(): Promise<AuthUser | null>
  /** The second factor step for the signed-in person, or null when nobody is signed in. */
  secondFactorStep(): Promise<SecondFactorStep | null>
  /** Starts a new authenticator app. Refused when the person already has one: they verify with it instead. */
  startTotpEnrolment(): Promise<AuthResult<TotpEnrolment>>
  /**
   * Checks a six digit code. With `factorId`, finishes the enrolment of that
   * factor (it must be one of the person's own); without, uses their verified
   * authenticator app. On success the session is at `aal2`.
   */
  verifyTotp(code: string, factorId?: string): Promise<AuthResult<object>>
  signOut(): Promise<void>
}

export function createNotConfiguredAuthProvider(): AuthProvider {
  const refuse = async (): Promise<never> => {
    throw new NotConfiguredError('Supabase sign-in')
  }
  return {
    mode: 'not_configured',
    signInWithPassword: refuse,
    signUp: refuse,
    sendMagicLink: refuse,
    exchangeCode: refuse,
    currentUser: refuse,
    secondFactorStep: refuse,
    startTotpEnrolment: refuse,
    verifyTotp: refuse,
    signOut: refuse,
  }
}

/** Supabase Auth's error codes, in the app's few words. Unknown codes are "unavailable", never a guess. */
export function refusalFor(error: ProviderError): AuthRefusal {
  const code = error.code ?? ''
  if (error.status === 429 || code.startsWith('over_') || code === 'too_many_requests') return 'rate_limited'
  if (code === 'invalid_credentials' || code === 'user_not_found') return 'invalid_credentials'
  if (code === 'email_not_confirmed') return 'email_not_confirmed'
  if (code === 'user_already_exists' || code === 'email_exists') return 'already_registered'
  if (code === 'weak_password') return 'weak_password'
  if (error.status === 400 && /invalid login credentials/i.test(error.message)) return 'invalid_credentials'
  return 'unavailable'
}

function displayNameOf(user: ProviderUser): string | null {
  const name = user.user_metadata?.['display_name']
  return typeof name === 'string' && name.trim().length > 0 ? name.trim() : null
}

const normalise = (email: string): string => email.trim().toLowerCase()

/** Six digits, as an authenticator app shows them. Spaces a person typed are ignored. */
export function normaliseCode(code: string): string | null {
  const digits = code.replace(/\s+/g, '')
  return /^\d{6}$/.test(digits) ? digits : null
}

export function createSupabaseAuthProvider(auth: SupabaseAuthApi): AuthProvider {
  return {
    mode: 'supabase',

    async signInWithPassword(email, password) {
      const { data, error } = await auth.signInWithPassword({ email: normalise(email), password })
      if (error !== null) {
        const reason = refusalFor(error)
        /* Never say which half was wrong. */
        return { ok: false, reason: reason === 'email_not_confirmed' || reason === 'rate_limited' ? reason : 'invalid_credentials' }
      }
      if (data.user === null) return { ok: false, reason: 'invalid_credentials' }
      return { ok: true, userId: data.user.id }
    },

    async signUp({ email, password, displayName, redirectTo }) {
      const { data, error } = await auth.signUp({
        email: normalise(email),
        password,
        options: { emailRedirectTo: redirectTo, data: { display_name: displayName.trim() } },
      })
      if (error !== null) return { ok: false, reason: refusalFor(error) }
      if (data.user === null) return { ok: false, reason: 'unavailable' }
      /* With email confirmation on, Supabase answers a sign-up for a taken address with a user that has no identities. */
      if (Array.isArray(data.user.identities) && data.user.identities.length === 0) return { ok: false, reason: 'already_registered' }
      return { ok: true, userId: data.user.id, needsConfirmation: data.session === null || data.session === undefined }
    },

    async sendMagicLink(email, redirectTo) {
      const { error } = await auth.signInWithOtp({ email: normalise(email), options: { emailRedirectTo: redirectTo, shouldCreateUser: false } })
      if (error !== null && refusalFor(error) === 'rate_limited') return { ok: false, reason: 'rate_limited' }
      /* An unknown address answers like a known one. */
      return { ok: true }
    },

    async exchangeCode(code) {
      if (!/^[A-Za-z0-9._~-]{8,512}$/.test(code)) return { ok: false, reason: 'invalid_credentials' }
      const { data, error } = await auth.exchangeCodeForSession(code)
      if (error !== null) return { ok: false, reason: refusalFor(error) === 'rate_limited' ? 'rate_limited' : 'invalid_credentials' }
      if (data.user === null) return { ok: false, reason: 'invalid_credentials' }
      return { ok: true, userId: data.user.id }
    },

    async currentUser() {
      const { data, error } = await auth.getUser()
      if (error !== null || data.user === null) return null
      const level = await auth.mfa.getAuthenticatorAssuranceLevel()
      return {
        userId: data.user.id,
        email: data.user.email ?? null,
        displayName: displayNameOf(data.user),
        aal: aalFromClaim(level.error === null ? level.data?.currentLevel : null),
      }
    },

    async secondFactorStep() {
      const { data, error } = await auth.getUser()
      if (error !== null || data.user === null) return null
      const level = await auth.mfa.getAuthenticatorAssuranceLevel()
      if (level.error === null && aalFromClaim(level.data?.currentLevel) === 'aal2') return 'done'
      const factors = await auth.mfa.listFactors()
      if (factors.error !== null || factors.data === null) return 'enrol'
      return factors.data.totp.some((factor) => factor.status === 'verified') ? 'verify' : 'enrol'
    },

    async startTotpEnrolment() {
      const factors = await auth.mfa.listFactors()
      if (factors.error !== null || factors.data === null) return { ok: false, reason: refusalFor(factors.error ?? { message: 'no factors' }) === 'rate_limited' ? 'rate_limited' : 'unavailable' }
      if (factors.data.totp.some((factor) => factor.status === 'verified')) return { ok: false, reason: 'already_registered' }
      /* An enrolment that was started and never finished is removed first, so the new one is the only one waiting. */
      for (const factor of factors.data.all) {
        if (factor.factor_type === 'totp' && factor.status !== 'verified') await auth.mfa.unenroll({ factorId: factor.id })
      }
      const { data, error } = await auth.mfa.enroll({ factorType: 'totp', friendlyName: 'Authenticator app' })
      if (error !== null || data === null) return { ok: false, reason: error !== null && refusalFor(error) === 'rate_limited' ? 'rate_limited' : 'unavailable' }
      return { ok: true, factorId: data.id, qrCode: data.totp.qr_code, secret: data.totp.secret }
    },

    async verifyTotp(code, factorId) {
      const digits = normaliseCode(code)
      if (digits === null) return { ok: false, reason: 'invalid_code' }
      const factors = await auth.mfa.listFactors()
      if (factors.error !== null || factors.data === null) return { ok: false, reason: 'unavailable' }
      /* Only a factor of the person's own, never an id taken on trust. */
      const factor =
        factorId === undefined
          ? factors.data.totp.find((item) => item.status === 'verified')
          : factors.data.all.find((item) => item.id === factorId && item.factor_type === 'totp')
      if (factor === undefined) return { ok: false, reason: 'invalid_code' }
      const { error } = await auth.mfa.challengeAndVerify({ factorId: factor.id, code: digits })
      if (error !== null) return { ok: false, reason: refusalFor(error) === 'rate_limited' ? 'rate_limited' : 'invalid_code' }
      return { ok: true }
    },

    async signOut() {
      await auth.signOut()
    },
  }
}
