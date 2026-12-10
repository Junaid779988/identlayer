/**
 * What the second-factor page (/auth/second-factor) shows. Server only. The
 * page never reads the provider itself.
 */
import 'server-only'
import { homePathFor } from '../access'
import { dataMode } from '../env'
import { getCaller } from '../session'
import { signInServiceConfigured } from './config'
import { localSecondFactorOn, localSecondFactorProvider } from './local-second-factor'
import type { SecondFactorStep } from './provider'
import { getAuthProvider, readSupabaseSessionUser } from './supabase-session'

export type SecondFactorView = { state: 'not_configured' } | { state: 'signed_out' } | { state: SecondFactorStep; home: string | null }

export async function secondFactorView(): Promise<SecondFactorView> {
  if (localSecondFactorOn()) {
    /* Test only (./local-second-factor.ts): a local account's own session, read through the same provider seam. */
    const caller = await getCaller()
    if (caller === null) return { state: 'signed_out' }
    const step = await (await localSecondFactorProvider(caller.userId)).secondFactorStep()
    if (step === null) return { state: 'signed_out' }
    return { state: step, home: homePathFor(caller) }
  }
  if (dataMode() !== 'supabase' || !signInServiceConfigured()) return { state: 'not_configured' }
  const auth = await getAuthProvider()
  const step = await auth.secondFactorStep()
  if (step === null) return { state: 'signed_out' }
  const user = await readSupabaseSessionUser()
  return { state: step, home: user === null ? null : homePathFor(user) }
}
