'use server'

import type { FormValues } from '@/components/console/OfficerForm'
import { runAction } from '@/server/action'
import { countryChoice } from '@/components/workspace/countryFields'
import { assessPartyRisk, recordBeneficiaryClassAsOfficer, recordPartyCountry, recordEnhancedCheck, submitSourceOfFunds, verifySourceOfFunds } from '@/server/usecases'

const text = (value: unknown): string => (typeof value === 'string' ? value : '')
const list = (value: unknown): string[] => (Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [])
const PATHS = ['/console', '/console/queue', '/console/parties', '/console/decisions'] as const

/** "Verify source of funds": the officer has checked what the party gave against the documents. */
export async function verifySourceOfFundsAction(sourceOfFundsId: string, values: FormValues) {
  return runAction({ surface: 'console', revalidate: PATHS }, async (ctx) => {
    await verifySourceOfFunds(ctx, { sourceOfFundsId, note: text(values['note']) })
    return { recorded: true as const }
  })
}

/** "Record enhanced check". */
export async function recordEnhancedCheckAction(partyId: string, values: FormValues) {
  return runAction({ surface: 'console', revalidate: PATHS }, async (ctx) => {
    await recordEnhancedCheck(ctx, { subjectType: 'party', subjectId: partyId, measure: text(values['measure']), finding: text(values['finding']) })
    return { recorded: true as const }
  })
}

/** "Record source of wealth": what the officer obtained from a high-risk customer. It is verified as a separate step. */
export async function recordSourceOfWealthAction(partyId: string, dealId: string | null, values: FormValues) {
  return runAction({ surface: 'console', revalidate: PATHS }, async (ctx) => {
    await submitSourceOfFunds(ctx, { partyId, dealId, kind: 'wealth', sourceType: text(values['sourceType']) as never, description: text(values['description']) })
    return { recorded: true as const }
  })
}

/** "Assess risk": the engine scores the party again from the record and what the officer ticks. It recommends and decides nothing. */
export async function assessPartyRiskAction(partyId: string, dealId: string | null, values: FormValues) {
  return runAction({ surface: 'console', revalidate: PATHS }, async (ctx) => {
    const channel = text(values['onboardingChannel'])
    const pep = text(values['pep'])
    await assessPartyRisk(ctx, {
      partyId,
      dealId,
      observations: list(values['observations']).map((code) => ({ code: code as never })),
      pep: pep === '' || pep === 'none' ? null : (pep as never),
      onboardingChannel: channel === '' ? null : (channel as never),
    })
    return { recorded: true as const }
  })
}

/**
 * "Save the group": an officer records a trust's beneficiaries as a group
 * (ER-058, "classes of Beneficiaries"; trusts on every surface pass, 11
 * December 2026). Officer-only on the console; the same use case as the
 * link, which writes the class and its `arrangement.beneficiary_class_recorded`
 * event together, once.
 */
export async function recordBeneficiaryClassAction(partyId: string, values: FormValues) {
  return runAction({ surface: 'console', revalidate: PATHS }, async (ctx) => {
    await recordBeneficiaryClassAsOfficer(ctx, { partyId, beneficiaryClass: text(values['beneficiaryClass']) })
    return { recorded: true as const }
  })
}

/**
 * "Save countries": an officer or deputy sets or corrects a party's country
 * of residence or nationality (countries pass, 11 December 2026). A field
 * left on its placeholder is kept; "Not known" clears it. The use case writes
 * the row and its event together, and marks a rating already made as needing
 * a new assessment.
 */
export async function recordPartyCountryAction(partyId: string, values: FormValues) {
  return runAction({ surface: 'console', revalidate: PATHS }, async (ctx) => {
    const done = await recordPartyCountry(ctx, { partyId, residenceCountry: countryChoice(values['residenceCountry']), nationalityCountry: countryChoice(values['nationalityCountry']) })
    return { changed: done.changed }
  })
}
