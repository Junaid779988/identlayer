'use server'

import { redirect } from 'next/navigation'
import type { FormValues } from '@/components/console/OfficerForm'
import { countryValue } from '@/components/workspace/countryFields'
import { runAction } from '@/server/action'
import { addEngagementOwner, checkEngagementParty, openEngagement, UseCaseError } from '@/server/usecases'

const text = (value: unknown): string => (typeof value === 'string' ? value.trim() : '')
const optional = (value: unknown): string | null => (text(value) === '' ? null : text(value))
const PATHS = ['/provider', '/provider/officer'] as const

/** "Open engagement". On success, the new engagement's page. */
export async function openEngagementAction(values: FormValues) {
  const result = await runAction({ surface: 'workspace', revalidate: PATHS }, async (ctx) =>
    openEngagement(ctx, {
      serviceId: text(values['serviceId']),
      title: text(values['title']),
      reference: optional(values['reference']),
      client: { kind: text(values['clientKind']) as 'individual', displayName: text(values['clientName']), residenceCountry: countryValue(values['residenceCountry']), nationalityCountry: text(values['clientKind']) === 'individual' ? countryValue(values['nationalityCountry']) : null },
    }),
  )
  if (result.ok) redirect(`/provider/engagements/${encodeURIComponent(result.data.engagementId)}`)
  return result
}

/** "Add owner" under the client or an owner already recorded. */
export async function addEngagementOwnerAction(engagementId: string, values: FormValues) {
  return runAction({ surface: 'workspace', revalidate: PATHS }, async (ctx) => {
    const raw = text(values['ownershipPercent'])
    const percent = raw === '' ? null : Number(raw)
    if (percent !== null && !Number.isFinite(percent)) throw new UseCaseError('invalid_input', 'The share is not a number', ['ownershipPercent'])
    return addEngagementOwner(ctx, {
      engagementId,
      parentPartyId: text(values['parentPartyId']),
      kind: text(values['kind']) as 'individual',
      displayName: text(values['displayName']),
      role: (optional(values['role']) ?? 'owner') as 'owner',
      ownershipPercent: percent,
      residenceCountry: countryValue(values['residenceCountry']),
      nationalityCountry: text(values['kind']) === 'individual' ? countryValue(values['nationalityCountry']) : null,
    })
  })
}

/** "Run checks" for the client or an owner. The answer is the same whatever screening finds. */
export async function checkEngagementPartyAction(engagementId: string, partyId: string, _values: FormValues) {
  return runAction({ surface: 'workspace', revalidate: PATHS }, async (ctx) => {
    await checkEngagementParty(ctx, { engagementId, partyId })
    return { checked: true as const }
  })
}
