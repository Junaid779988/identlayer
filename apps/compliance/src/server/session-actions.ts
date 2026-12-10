'use server'

/**
 * Sign-in and sign-out for the demo. Local mode only: the cookie names a
 * persona and carries no secret, which is acceptable only because every
 * record in local mode is made up. In supabase mode these refuse.
 */
import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { homePathFor } from './access'
import { endLocalSecondFactorSession } from './auth/local-second-factor'
import { dataMode } from './env'
import { demoOrgById, personaById } from './personas'
import { ORG_COOKIE } from './auth/supabase-session'
import { ACCOUNT_COOKIE, PERSONA_COOKIE } from './session'

export async function signInAsPersona(formData: FormData): Promise<void> {
  if (dataMode() !== 'local') redirect('/sign-in')
  const value = formData.get('persona')
  const persona = personaById(typeof value === 'string' ? value : undefined)
  const org = persona ? demoOrgById(persona.orgId) : null
  if (persona === null || org === null) redirect('/sign-in')
  ;(await cookies()).delete(ACCOUNT_COOKIE)
  /* The organisation a local account chose last (ORG_COOKIE) is not carried into another session. */
  ;(await cookies()).delete(ORG_COOKIE)
  ;(await cookies()).set(PERSONA_COOKIE, persona.id, { httpOnly: true, sameSite: 'lax', path: '/', secure: process.env.NODE_ENV === 'production' && process.env.IDENTLAYER_INSECURE_COOKIES !== '1' })
  redirect(homePathFor({ role: persona.role, orgType: org.type, orgId: org.id, sectorPackId: org.packs[0] ?? null }))
}

export async function signOutAction(): Promise<void> {
  await endLocalSecondFactorSession()
  ;(await cookies()).delete(PERSONA_COOKIE)
  ;(await cookies()).delete(ACCOUNT_COOKIE)
  ;(await cookies()).delete(ORG_COOKIE)
  redirect('/sign-in')
}
