'use server'

import type { FormValues } from '@/components/console/OfficerForm'
import { runAction, type ActionResult } from '@/server/action'
import { deskClientInSession } from '@/server/desk-session'
import { deskAssessPartyRisk, deskRunScreening, type Ctx } from '@/server/usecases'

const CHANNELS = ['face_to_face', 'non_face_to_face'] as const
const channel = (value: unknown) => (CHANNELS as readonly unknown[]).includes(value) ? (value as (typeof CHANNELS)[number]) : null

/** Work in the client in the session. The organisation never comes from the browser; the desk use-cases check that the officer is the client's named officer and log the work on the desk's record. */
async function inClient<T>(work: (ctx: Ctx) => Promise<T>): Promise<ActionResult<T>> {
  const session = await deskClientInSession()
  if (session.orgId === undefined) return { ok: false, code: 'not_found', message: 'No client is open', details: [] }
  return runAction({ surface: 'desk', orgId: session.orgId, revalidate: ['/desk/console/reused', '/desk/console'] }, work)
}

/** "Screen now" on a reused identity, in the client console. */
export async function deskScreenReusedPartyAction(partyId: string, _values: FormValues) {
  return inClient((ctx) => deskRunScreening(ctx, { partyId }))
}

/** "Assess risk" on a reused identity, in the client console. */
export async function deskAssessReusedPartyAction(partyId: string, dealId: string | null, values: FormValues) {
  return inClient((ctx) => deskAssessPartyRisk(ctx, { partyId, dealId, onboardingChannel: channel(values['channel']) }))
}
