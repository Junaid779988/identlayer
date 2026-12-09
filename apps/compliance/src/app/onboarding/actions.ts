'use server'

import { runAction } from '@/server/action'
import { addSampleDeal, chooseSector, choosePlan, completeOnboarding, finishTeamStep, inviteMember, saveOrganisationDetails } from '@/server/usecases'

const text = (value: unknown): string => (typeof value === 'string' ? value : '')
const options = { surface: 'workspace' as const, revalidate: ['/onboarding', '/app'] }

/** "Save and continue" on the organisation step. */
export async function saveOrganisationAction(values: Record<string, string>) {
  return runAction(options, (ctx) =>
    saveOrganisationDetails(ctx, {
      name: text(values['name']),
      tradeLicenceNumber: text(values['licence']),
      licensingAuthority: text(values['authority']),
      jurisdictionKind: text(values['jurisdiction']) as never,
    }),
  )
}

export async function chooseSectorAction(values: Record<string, string>) {
  return runAction(options, (ctx) => chooseSector(ctx, { sectorPackId: text(values['sector']) }))
}

/** "Send invitation" on the team step. The use-case is the workspace's own. */
export async function inviteAction(values: Record<string, string>) {
  return runAction(options, (ctx) => inviteMember(ctx, { email: text(values['email']), role: text(values['role']) as never }))
}

export async function finishTeamAction() {
  return runAction(options, (ctx) => finishTeamStep(ctx))
}

export async function choosePlanAction(values: Record<string, string>) {
  return runAction(options, (ctx) => choosePlan(ctx, { planId: text(values['plan']) }))
}

export async function addSampleDealAction() {
  return runAction(options, (ctx) => addSampleDeal(ctx))
}

export async function completeOnboardingAction() {
  return runAction(options, (ctx) => completeOnboarding(ctx))
}
