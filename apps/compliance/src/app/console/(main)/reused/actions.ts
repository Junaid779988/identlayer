'use server'

import type { FormValues } from '@/components/console/OfficerForm'
import { runAction } from '@/server/action'
import { assessPartyRisk, runScreening } from '@/server/usecases'

const CHANNELS = ['face_to_face', 'non_face_to_face'] as const
const channel = (value: unknown) => (CHANNELS as readonly unknown[]).includes(value) ? (value as (typeof CHANNELS)[number]) : null

/** "Screen now" on a reused identity: this brokerage's own screening. Nothing from the share is screening. */
export async function screenReusedPartyAction(partyId: string, _values: FormValues) {
  return runAction({ surface: 'console', revalidate: ['/console/reused', '/console'] }, (ctx) => runScreening(ctx, { partyId }))
}

/** "Assess risk" on a reused identity: this brokerage's own rating. */
export async function assessReusedPartyAction(partyId: string, dealId: string | null, values: FormValues) {
  return runAction({ surface: 'console', revalidate: ['/console/reused', '/console'] }, (ctx) => assessPartyRisk(ctx, { partyId, dealId, onboardingChannel: channel(values['channel']) }))
}
