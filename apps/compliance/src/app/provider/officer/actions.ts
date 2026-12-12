'use server'

import type { FormValues } from '@/components/console/OfficerForm'
import { runAction } from '@/server/action'
import { countryChoice } from '@/components/workspace/countryFields'
import { assessEngagementRisk, confirmEngagementControl, flagSuspicion, recordDecision, recordEngagementRedFlag, recordPartyCountry } from '@/server/usecases'

const text = (value: unknown): string => (typeof value === 'string' ? value.trim() : '')
const list = (value: unknown): string[] => (Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [])
const PATHS = ['/provider', '/provider/officer', '/console', '/console/reports', '/console/decisions'] as const

/** "Record red flag". Named officers only; the record stays officer-only. */
export async function recordRedFlagAction(engagementId: string, values: FormValues) {
  return runAction({ surface: 'console', revalidate: PATHS }, async (ctx) => {
    await recordEngagementRedFlag(ctx, { engagementId, flagId: text(values['flagId']), note: text(values['note']) })
    return { recorded: true as const }
  })
}

/** "Confirm step" for one of the pack's controls for this service. */
export async function confirmControlAction(engagementId: string, controlId: string, values: FormValues) {
  return runAction({ surface: 'console', revalidate: PATHS }, async (ctx) => {
    await confirmEngagementControl(ctx, { engagementId, controlId, note: text(values['note']) })
    return { confirmed: true as const }
  })
}

/** "Assess risk": a recommendation, never a decision. */
export async function assessRiskAction(engagementId: string, values: FormValues) {
  return runAction({ surface: 'console', revalidate: PATHS }, async (ctx) => {
    const result = await assessEngagementRisk(ctx, { engagementId, observations: list(values['observations']) })
    return { rating: result.rating }
  })
}

/** "Record decision" on the engagement. The use-case checks the named officer and the engine's blockers. */
export async function decideEngagementAction(engagementId: string, values: FormValues) {
  return runAction({ surface: 'console', revalidate: PATHS }, async (ctx) => {
    await recordDecision(ctx, { subjectType: 'deal', subjectId: engagementId, decision: text(values['decision']) as never, reason: text(values['reason']) })
    return { recorded: true as const }
  })
}

/** "Flag a suspicion": a draft report on the client, for the officer to file themselves. */
export async function flagEngagementSuspicionAction(engagementId: string, partyId: string, values: FormValues) {
  return runAction({ surface: 'console', revalidate: PATHS }, async (ctx) => {
    const created = await flagSuspicion(ctx, { reportType: text(values['reportType']) as never, dealId: engagementId, partyId, reason: text(values['reason']) })
    return { reportId: created.report.id }
  })
}

/** "Save countries" for the client or an owner (countries pass): an officer or deputy; placeholder keeps, "Not known" clears. */
export async function recordPartyCountryAction(partyId: string, values: FormValues) {
  return runAction({ surface: 'console', revalidate: PATHS }, async (ctx) => {
    const done = await recordPartyCountry(ctx, { partyId, residenceCountry: countryChoice(values['residenceCountry']), nationalityCountry: countryChoice(values['nationalityCountry']) })
    return { changed: done.changed }
  })
}
