/**
 * A test-only second factor for local mode. Server only.
 *
 * In local mode a signed-in person always stands for someone past the second
 * factor (session.ts), so the M6 run could not show the owner setting one up,
 * which brief section 5 requires of owners. With
 * IDENTLAYER_TEST_LOCAL_SECOND_FACTOR=1, and only in local mode, an account
 * made on the sign-up page on this computer starts its session at `aal1` and
 * passes the real second-factor screens (/auth/second-factor) to reach `aal2`.
 *
 * The factor itself is the fake sign-in provider's (./fake-provider.ts): a
 * real TOTP secret and real codes (./totp.ts), kept in a file in the local data
 * directory. The demo personas are untouched: they stay at `aal2`. Nothing
 * here runs in supabase mode, and with the switch off nothing changes.
 */
import 'server-only'
import { randomBytes } from 'node:crypto'
import path from 'node:path'
import { cookies } from 'next/headers'
import { dataDir, dataMode } from '../env'
import { getGateways } from '../gateways'
import { createFakeAuthProvider, createFileFakeAuthBackend, type FakeAuthBackend, type FakeSessionToken } from './fake-provider'
import type { AuthProvider } from './provider'

/** The session token of the test-only second factor. Carries no person: it is looked up in the data directory. */
export const LOCAL_SECOND_FACTOR_COOKIE = 'il_local_second_factor'

export function localSecondFactorOn(env: NodeJS.ProcessEnv = process.env): boolean {
  return dataMode(env) === 'local' && env['IDENTLAYER_TEST_LOCAL_SECOND_FACTOR'] === '1'
}

function backend(env: NodeJS.ProcessEnv = process.env): FakeAuthBackend {
  return createFileFakeAuthBackend(path.join(dataDir(env), 'local-second-factor.json'))
}

/**
 * A new `aal1` session for a local account. The person is added on first use
 * with no password (password sign-in never matches an empty one), and keeps
 * an authenticator app already set up. Returns the session token.
 */
export function openLocalSession(store: FakeAuthBackend, account: { userId: string; email: string; displayName: string }): string {
  const state = store.read()
  if (!state.users.some((user) => user.id === account.userId)) {
    state.users.push({ id: account.userId, email: account.email.trim().toLowerCase(), password: '', displayName: account.displayName, totp: null })
  }
  const key = randomBytes(24).toString('base64url')
  state.sessions[key] = { userId: account.userId, aal: 'aal1' }
  store.write(state)
  return key
}

/** The level of a session token for this person: `aal1` for no token, someone else's token or one not past the code. */
export function localSessionAal(store: FakeAuthBackend, token: string | null, userId: string): 'aal1' | 'aal2' {
  if (token === null) return 'aal1'
  const found = store.read().sessions[token]
  return found !== undefined && found.userId === userId && found.aal === 'aal2' ? 'aal2' : 'aal1'
}

function cookieToken(jar: Awaited<ReturnType<typeof cookies>>): FakeSessionToken {
  return {
    get: () => jar.get(LOCAL_SECOND_FACTOR_COOKIE)?.value ?? null,
    set(token) {
      try {
        if (token === null) jar.delete(LOCAL_SECOND_FACTOR_COOKIE)
        else jar.set(LOCAL_SECOND_FACTOR_COOKIE, token, { httpOnly: true, sameSite: 'lax', path: '/', secure: process.env.NODE_ENV === 'production' && process.env.IDENTLAYER_INSECURE_COOKIES !== '1' })
      } catch {
        /* A server component cannot set cookies. Only server actions sign in and out. */
      }
    },
  }
}

/**
 * The provider the second-factor page and its actions use in local mode with the switch on. No sign-up, no links.
 * It sees the session only when it belongs to `userId`, the account signed in on this computer: a token left by
 * someone else in the same browser reads as no session, so nobody is shown, or lifts, another person's step.
 */
export async function localSecondFactorProvider(userId: string | null): Promise<AuthProvider> {
  const store = backend()
  const cookie = cookieToken(await cookies())
  const token: FakeSessionToken = {
    get() {
      const key = cookie.get()
      if (key === null || userId === null) return null
      return store.read().sessions[key]?.userId === userId ? key : null
    },
    set: (next) => cookie.set(next),
  }
  return createFakeAuthProvider({ backend: store, token })
}

/** Called where a local account's session starts (sign-up, signing in as an account). Does nothing with the switch off. */
export async function startLocalSecondFactorSession(userId: string): Promise<void> {
  if (!localSecondFactorOn()) return
  const account = await getGateways().accounts.get(userId)
  if (account === null) return
  cookieToken(await cookies()).set(openLocalSession(backend(), account))
}

/** The level of the local account's session: `aal2` with the switch off, as before. */
export async function localAccountAal(userId: string): Promise<'aal1' | 'aal2'> {
  if (!localSecondFactorOn()) return 'aal2'
  return localSessionAal(backend(), (await cookies()).get(LOCAL_SECOND_FACTOR_COOKIE)?.value ?? null, userId)
}

/** Ends the session on sign-out. */
export async function endLocalSecondFactorSession(): Promise<void> {
  if (!localSecondFactorOn()) return
  const jar = await cookies()
  const key = jar.get(LOCAL_SECOND_FACTOR_COOKIE)?.value ?? null
  if (key !== null) {
    const store = backend()
    const state = store.read()
    delete state.sessions[key]
    store.write(state)
  }
  cookieToken(jar).set(null)
}
