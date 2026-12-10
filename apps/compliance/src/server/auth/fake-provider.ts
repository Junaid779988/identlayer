/**
 * A fake sign-in provider behind the same AuthProvider seam as Supabase Auth
 * (./provider.ts), for tests and for running the sign-in and second-factor
 * screens end to end without a Supabase project. It never talks to the
 * network and holds made-up people only.
 *
 * It is used only when every one of these holds (./config.ts,
 * fakeAuthFileFrom): IDENTLAYER_FAKE_AUTH_FILE is set, the Supabase Auth
 * settings are not, and SUPABASE_DB_URL points at this computer. A server
 * with real keys or a remote database never uses it.
 *
 * What it does, in the provider's words: a password sign-in starts a session
 * at `aal1`; an authenticator app is enrolled with a real TOTP secret and
 * checked with real codes (./totp.ts); a verified code lifts the session to
 * `aal2`. Sign-up makes a person when the caller gives it a way to add them
 * to the database's auth.users, and needs no email confirmation. Magic links
 * and code exchange answer "unavailable" or "these details did not work":
 * they need Supabase Auth.
 */
import { randomBytes, randomUUID, timingSafeEqual } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import type { AuthProvider, AuthUser, SecondFactorStep } from './provider'
import { normaliseCode } from './provider'
import { newTotpSecret, totpMatches } from './totp'

export interface FakeAuthUser {
  id: string
  email: string
  password: string
  displayName: string | null
  /** The authenticator app, once one is started. */
  totp: { factorId: string; secret: string; verified: boolean } | null
}

export interface FakeAuthState {
  users: FakeAuthUser[]
  /** Session token to person and level. */
  sessions: Record<string, { userId: string; aal: 'aal1' | 'aal2' }>
}

export interface FakeAuthBackend {
  read(): FakeAuthState
  write(state: FakeAuthState): void
}

/** Where the session token lives: a cookie in the app, a variable in tests. */
export interface FakeSessionToken {
  get(): string | null
  set(token: string | null): void
}

export function createMemoryFakeAuthBackend(initial: FakeAuthState = { users: [], sessions: {} }): FakeAuthBackend {
  let state: FakeAuthState = structuredClone(initial)
  return {
    read: () => structuredClone(state),
    write: (next) => {
      state = structuredClone(next)
    },
  }
}

export function createFileFakeAuthBackend(file: string): FakeAuthBackend {
  return {
    read() {
      try {
        const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as Partial<FakeAuthState>
        return { users: Array.isArray(parsed.users) ? parsed.users : [], sessions: parsed.sessions ?? {} }
      } catch {
        return { users: [], sessions: {} }
      }
    },
    write(state) {
      fs.mkdirSync(path.dirname(file), { recursive: true })
      fs.writeFileSync(file, JSON.stringify(state, null, 2), 'utf8')
    },
  }
}

function same(a: string, b: string): boolean {
  const left = Buffer.from(a)
  const right = Buffer.from(b)
  return left.length === right.length && timingSafeEqual(left, right)
}

/** The QR image stands in for Supabase's, in the same form supabase-js returns (a data address of an SVG): it says what it is and holds no secret. */
const FAKE_QR = 'data:image/svg+xml;utf-8,<svg xmlns="http://www.w3.org/2000/svg" width="160" height="160" viewBox="0 0 160 160"><rect width="160" height="160" fill="#fff"/><rect x="8" y="8" width="144" height="144" fill="none" stroke="#000" stroke-width="4"/><text x="80" y="86" font-size="14" text-anchor="middle" font-family="sans-serif">Test only</text></svg>'

export function createFakeAuthProvider(options: {
  backend: FakeAuthBackend
  token: FakeSessionToken
  now?: () => Date
  /** Adds a new person to the database's auth.users, as Supabase Auth would. Without it, sign-up answers "unavailable". */
  createAuthUser?: (userId: string, email: string, displayName: string) => Promise<void>
}): AuthProvider {
  const { backend, token, createAuthUser } = options
  const now = options.now ?? (() => new Date())

  function session(): { state: FakeAuthState; key: string; userId: string; aal: 'aal1' | 'aal2'; user: FakeAuthUser } | null {
    const key = token.get()
    if (key === null) return null
    const state = backend.read()
    const found = state.sessions[key]
    if (found === undefined) return null
    const user = state.users.find((item) => item.id === found.userId)
    if (user === undefined) return null
    return { state, key, userId: found.userId, aal: found.aal, user }
  }

  return {
    mode: 'supabase',

    async signInWithPassword(email, password) {
      const state = backend.read()
      const user = state.users.find((item) => item.email === email.trim().toLowerCase())
      /* An invited person has no password yet, and an empty one never matches. */
      if (user === undefined || user.password.length === 0 || !same(user.password, password)) return { ok: false, reason: 'invalid_credentials' }
      const key = randomBytes(24).toString('base64url')
      state.sessions[key] = { userId: user.id, aal: 'aal1' }
      backend.write(state)
      token.set(key)
      return { ok: true, userId: user.id }
    },

    async signUp({ email, password, displayName }) {
      if (createAuthUser === undefined) return { ok: false, reason: 'unavailable' }
      const state = backend.read()
      const address = email.trim().toLowerCase()
      if (state.users.some((item) => item.email === address)) return { ok: false, reason: 'already_registered' }
      if (password.length < 12) return { ok: false, reason: 'weak_password' }
      const user: FakeAuthUser = { id: randomUUID(), email: address, password, displayName: displayName.trim(), totp: null }
      await createAuthUser(user.id, address, user.displayName ?? '')
      backend.write({ ...state, users: [...state.users, user] })
      /* No confirmation email here: the person signs in straight away. Supabase Auth with confirmation on asks for it first. */
      return { ok: true, userId: user.id, needsConfirmation: false }
    },

    async sendMagicLink() {
      return { ok: true }
    },

    async exchangeCode() {
      return { ok: false, reason: 'invalid_credentials' }
    },

    async currentUser(): Promise<AuthUser | null> {
      const found = session()
      if (found === null) return null
      return { userId: found.user.id, email: found.user.email, displayName: found.user.displayName, aal: found.aal }
    },

    async secondFactorStep(): Promise<SecondFactorStep | null> {
      const found = session()
      if (found === null) return null
      if (found.aal === 'aal2') return 'done'
      return found.user.totp?.verified === true ? 'verify' : 'enrol'
    },

    async startTotpEnrolment() {
      const found = session()
      if (found === null) return { ok: false, reason: 'invalid_credentials' }
      if (found.user.totp?.verified === true) return { ok: false, reason: 'already_registered' }
      const totp = { factorId: randomBytes(16).toString('hex'), secret: newTotpSecret(), verified: false }
      found.state.users = found.state.users.map((item) => (item.id === found.userId ? { ...item, totp } : item))
      backend.write(found.state)
      return { ok: true, factorId: totp.factorId, qrCode: FAKE_QR, secret: totp.secret }
    },

    async verifyTotp(code, factorId) {
      const digits = normaliseCode(code)
      const found = session()
      if (digits === null || found === null || found.user.totp === null) return { ok: false, reason: 'invalid_code' }
      const factor = found.user.totp
      if (factorId === undefined ? !factor.verified : factor.factorId !== factorId) return { ok: false, reason: 'invalid_code' }
      if (!totpMatches(factor.secret, digits, now())) return { ok: false, reason: 'invalid_code' }
      found.state.users = found.state.users.map((item) => (item.id === found.userId ? { ...item, totp: { ...factor, verified: true } } : item))
      found.state.sessions[found.key] = { userId: found.userId, aal: 'aal2' }
      backend.write(found.state)
      return { ok: true }
    },

    async signOut() {
      const key = token.get()
      if (key !== null) {
        const state = backend.read()
        delete state.sessions[key]
        backend.write(state)
      }
      token.set(null)
    },
  }
}
