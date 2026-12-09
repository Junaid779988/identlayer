/**
 * The landing of a magic link or an email confirmation (/auth/callback).
 * Exchanges the one-time code for a session and sends the person to the home
 * of their membership. Any failure lands on the sign-in page with a plain
 * flag, never with a reason that says whether an account exists. The address
 * to go to is never taken from the request.
 */
import 'server-only'
import { homePathFor } from '../access'
import { dataMode } from '../env'
import { getAuthProvider, readSupabaseSessionUser } from './supabase-session'

export async function finishSignInFromLink(code: string | null): Promise<string> {
  if (dataMode() !== 'supabase' || code === null) return '/sign-in?link=failed'
  try {
    const auth = await getAuthProvider()
    if (auth.mode !== 'supabase') return '/sign-in?link=failed'
    const result = await auth.exchangeCode(code)
    if (!result.ok) return '/sign-in?link=failed'
    const user = await readSupabaseSessionUser()
    return user === null ? '/sign-in?link=no_membership' : homePathFor(user)
  } catch {
    return '/sign-in?link=failed'
  }
}
