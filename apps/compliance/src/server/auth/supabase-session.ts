/**
 * The Supabase session on a request. Server only.
 *
 * Supabase keeps the session in cookies (@supabase/ssr). Every read checks
 * the user with the Auth server (`getUser`), never only the cookie, and reads
 * the assurance level from it. The membership comes from the database.
 */
import 'server-only'
import { createServerClient } from '@supabase/ssr'
import { membershipsForUser } from '@identlayer/db'
import { cookies } from 'next/headers'
import type { SessionUser } from '../access'
import { insertFakeAuthUser } from './accounts-production'
import { fakeAuthFileFrom, supabaseAuthConfig, type Env } from './config'
import { getSupabaseSqlClient } from './database'
import { createFakeAuthProvider, createFileFakeAuthBackend } from './fake-provider'
import { createNotConfiguredAuthProvider, createSupabaseAuthProvider, type AuthProvider, type SupabaseAuthApi } from './provider'
import { mapSession } from './session-map'

/** The organisation a person in several chose last. Holds an id only, and only selects among their own memberships. */
export const ORG_COOKIE = 'il_org'

/** The fake provider's session (./fake-provider.ts). Never read when Supabase Auth is configured. */
export const FAKE_SESSION_COOKIE = 'il_fake_session'

export async function getAuthProvider(env: Env = process.env): Promise<AuthProvider> {
  const config = supabaseAuthConfig(env)
  if (config === null) {
    const fakeFile = fakeAuthFileFrom(env)
    if (fakeFile === null) return createNotConfiguredAuthProvider()
    const jar = await cookies()
    return createFakeAuthProvider({
      backend: createFileFakeAuthBackend(fakeFile),
      createAuthUser: insertFakeAuthUser,
      token: {
        get: () => jar.get(FAKE_SESSION_COOKIE)?.value ?? null,
        set(token) {
          try {
            if (token === null) jar.delete(FAKE_SESSION_COOKIE)
            else jar.set(FAKE_SESSION_COOKIE, token, { httpOnly: true, sameSite: 'lax', path: '/', secure: env['NODE_ENV'] === 'production' && env['IDENTLAYER_INSECURE_COOKIES'] !== '1' })
          } catch {
            /* A server component cannot set cookies. Only server actions sign in and out. */
          }
        },
      },
    })
  }
  const jar = await cookies()
  const client = createServerClient(config.url, config.anonKey, {
    cookies: {
      getAll: () => jar.getAll(),
      setAll(list) {
        try {
          for (const { name, value, options } of list) jar.set(name, value, options)
        } catch {
          /* A server component cannot set cookies. The session is refreshed by the next server action or route that can. */
        }
      },
    },
  })
  return createSupabaseAuthProvider(client.auth as unknown as SupabaseAuthApi)
}

/** The signed-in person with their membership, or null. Throws NotConfiguredError without keys, so gated pages fail closed. */
export async function readSupabaseSessionUser(): Promise<SessionUser | null> {
  const provider = await getAuthProvider()
  const user = await provider.currentUser()
  if (user === null) return null
  const memberships = await membershipsForUser(getSupabaseSqlClient(), user.userId)
  const jar = await cookies()
  return mapSession(user, memberships, jar.get(ORG_COOKIE)?.value ?? null)
}
