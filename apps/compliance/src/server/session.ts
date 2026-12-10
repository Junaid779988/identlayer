/**
 * Who is signed in, and whether they may open a surface.
 *
 * Local mode: a persona cookie set on the demo sign-in page. No passwords.
 * The cookie names a persona, and the persona's membership is read from the
 * store, so removing a membership signs the persona out of that role.
 *
 * Supabase mode: readSupabaseSession reads the Supabase session, takes the
 * user id and the assurance level from it, and reads the membership from the
 * database (./auth). The gate logic it feeds is already written
 * and tested in ./access.ts.
 */
import 'server-only'
import { cookies } from 'next/headers'
import { cache } from 'react'
import { gateFor, type Gate, type SessionUser, type SurfaceId } from './access'
import { localAccountAal } from './auth/local-second-factor'
import { ORG_COOKIE, readSupabaseSessionUser } from './auth/supabase-session'
import { getStore } from './data'
import { dataMode } from './env'
import { getGateways } from './gateways'
import { demoDisplayName, personaById } from './personas'

export const PERSONA_COOKIE = 'il_persona'
/** Local mode: an account made on the sign-up page on this computer (gateways/accounts.ts). Never a demo persona. */
export const ACCOUNT_COOKIE = 'il_account'

/**
 * A local account: only one the accounts gateway holds, in the organisation
 * it was made for or, once it has joined another from an invitation, the one
 * it chose last (ORG_COOKIE, as in supabase mode: an id that selects among
 * the account's own memberships only, so no value of it reaches an
 * organisation the account does not belong to). No value of the account
 * cookie reaches a seeded organisation, because no seeded person is an
 * account.
 */
async function readLocalAccount(userId: string | undefined, chosenOrgId: string | undefined): Promise<SessionUser | null> {
  if (userId === undefined || !userId.startsWith('user-local-')) return null
  const account = await getGateways().accounts.get(userId)
  if (account === null) return null
  const store = await getStore()
  const chosen = chosenOrgId !== undefined && chosenOrgId !== account.orgId ? (await store.memberships.list(chosenOrgId, { userId: account.userId }))[0] : undefined
  const orgId = chosen === undefined ? account.orgId : (chosenOrgId as string)
  const org = await store.organisations.get(orgId)
  const membership = chosen ?? (await store.memberships.list(account.orgId, { userId: account.userId }))[0]
  if (org === null || membership === undefined) return null
  /*
   * Like a persona, a local account stands for someone who has passed the second factor, unless the
   * test-only local second factor is on (IDENTLAYER_TEST_LOCAL_SECOND_FACTOR, ./auth/local-second-factor.ts):
   * then the session starts at aal1 and the real second-factor screens lift it.
   */
  const aal = await localAccountAal(account.userId)
  return { userId: account.userId, orgId: org.id, role: membership.role, orgType: org.type, displayName: account.displayName, orgName: org.name, aal, sectorPackId: org.sectorPackIds[0] ?? null }
}

async function readLocalSession(): Promise<SessionUser | null> {
  const jar = await cookies()
  const persona = personaById(jar.get(PERSONA_COOKIE)?.value)
  if (persona === null) return readLocalAccount(jar.get(ACCOUNT_COOKIE)?.value, jar.get(ORG_COOKIE)?.value)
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
    sectorPackId: org.sectorPackIds[0] ?? null,
  }
}

/**
 * Supabase mode: the server client from @supabase/ssr, `auth.getUser()` (never
 * `getSession()` alone on the server), the assurance level through
 * aalFromClaim(), then the membership and organisation rows.
 */
async function readSupabaseSession(): Promise<SessionUser | null> {
  /* ./auth/supabase-session.ts. Without SUPABASE_URL and SUPABASE_ANON_KEY it throws NotConfiguredError, so every gated page fails closed. */
  return readSupabaseSessionUser()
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
