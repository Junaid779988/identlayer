/**
 * Who is signed in, and whether they may open a surface.
 *
 * Local mode: a persona cookie set on the demo sign-in page. No passwords.
 * The cookie names a persona, and the persona's membership is read from the
 * store, so removing a membership signs the persona out of that role.
 *
 * Supabase mode: a seam (readSupabaseSession). It will read the Supabase
 * session, take the user id and the `aal` claim from it, and read the
 * membership from the database. The gate logic it feeds is already written
 * and tested in ./access.ts.
 */
import 'server-only'
import { cookies } from 'next/headers'
import { cache } from 'react'
import { gateFor, type Gate, type SessionUser, type SurfaceId } from './access'
import { getStore } from './data'
import { dataMode } from './env'
import { NotConfiguredError } from './gateways/types'
import { demoDisplayName, personaById } from './personas'

export const PERSONA_COOKIE = 'il_persona'

async function readLocalSession(): Promise<SessionUser | null> {
  const persona = personaById((await cookies()).get(PERSONA_COOKIE)?.value)
  if (persona === null) return null
  const store = await getStore()
  const membership = (await store.memberships.list(persona.orgId, { userId: persona.userId })).find((row) => row.role === persona.role)
  const org = await store.organisations.get(persona.orgId)
  if (membership === undefined || org === null) return null
  return {
    userId: persona.userId,
    orgId: org.id,
    role: membership.role,
    orgType: org.type,
    displayName: demoDisplayName(persona.userId) ?? persona.displayName,
    orgName: org.name,
    /* A demo persona stands for someone who has already passed the second factor. There is nothing to type. */
    aal: 'aal2',
  }
}

/**
 * Seam. To fill in: create the server client from @supabase/ssr, call
 * `auth.getUser()` (never trust `getSession()` alone on the server), read the
 * assurance level with `auth.mfa.getAuthenticatorAssuranceLevel()` and pass it
 * through aalFromClaim(), then load the membership and organisation rows.
 */
async function readSupabaseSession(): Promise<SessionUser | null> {
  throw new NotConfiguredError('Supabase sign-in')
}

/** The signed-in person, or null. Read once per request. */
export const getCaller = cache(async (): Promise<SessionUser | null> => {
  return dataMode() === 'supabase' ? readSupabaseSession() : readLocalSession()
})

/**
 * The gate for a surface. It never throws for a wrong role: layouts turn
 * `wrong_role` into the calm "This area is for ..." page and `signed_out`
 * into a redirect to sign-in.
 */
export async function requireRole(surface: SurfaceId): Promise<Gate> {
  return gateFor(surface, await getCaller())
}
