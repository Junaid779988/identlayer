/**
 * Which client a managed officer is working in, held in the session.
 *
 * The desk's client console (/desk/console) has no organisation in its
 * address. Opening a client from the desk (openDeskClient) checks that the
 * officer is the client's named officer or approved deputy, records it, and
 * only then puts the client here. Every page and action then asks for its
 * context through the usual getPageContext('desk', { orgId }) and
 * runAction({ surface: 'desk', orgId }), so the scoped store checks the
 * assignment again on every read and write, and the desk's use-cases check
 * that the officer is still named. A cookie someone writes by hand therefore
 * opens nothing: it names a client, it grants no access.
 *
 * The cookie is bound to the person who opened the client, so a client left
 * open does not follow the next person who signs in on the same browser.
 */
import 'server-only'
import { cookies } from 'next/headers'
import { getCaller } from './session'

export const DESK_CLIENT_COOKIE = 'il_desk_client'

/** The client in the session, as options for getPageContext or runAction. Empty when none is open. */
export async function deskClientInSession(): Promise<{ orgId?: string }> {
  const value = (await cookies()).get(DESK_CLIENT_COOKIE)?.value
  if (value === undefined) return {}
  const cut = value.indexOf('|')
  if (cut < 1) return {}
  const caller = await getCaller()
  if (caller === null || caller.orgType !== 'managed_service' || value.slice(0, cut) !== caller.userId) return {}
  const orgId = value.slice(cut + 1)
  return orgId.length > 0 && orgId.length <= 120 && orgId !== caller.orgId ? { orgId } : {}
}

/** Put a client in the session. Call only after openDeskClient has accepted it. */
export async function setDeskClientInSession(orgId: string): Promise<void> {
  const caller = await getCaller()
  if (caller === null) return
  ;(await cookies()).set(DESK_CLIENT_COOKIE, `${caller.userId}|${orgId}`, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/desk',
    secure: process.env.NODE_ENV === 'production' && process.env.IDENTLAYER_INSECURE_COOKIES !== '1',
  })
}

/** Back to the desk: no client is open any more. */
export async function clearDeskClientInSession(): Promise<void> {
  ;(await cookies()).delete({ name: DESK_CLIENT_COOKIE, path: '/desk' })
}
