'use server'

import type { FormValues } from '@/components/console/OfficerForm'
import { countryChoice } from '@/components/workspace/countryFields'
import { runAction } from '@/server/action'
import {
  addCustodyDocument,
  assessDealerRisk,
  flagSuspicion,
  markReportFiled,
  markReportReady,
  openSupplierFile,
  recordDecision,
  recordSupplierCheck,
  recordSupplierOrigin,
  recordPartyCountry,
  type AssessDealerRiskInput,
  type RecordDecisionInput,
} from '@/server/usecases'

const text = (value: unknown): string => (typeof value === 'string' ? value.trim() : '')
const list = (value: unknown): string[] => (Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [])
const orNull = (value: unknown): string | null => (text(value) === '' ? null : text(value))
const PATHS = ['/dealer/officer', '/dealer/officer/customers', '/dealer/officer/suppliers', '/dealer'] as const

/** "Record decision" on a sale, a customer or a supplier. The named officer only: the use-case refuses anyone else. */
export async function decideAction(subjectType: 'deal' | 'party', subjectId: string, path: string, values: FormValues) {
  return runAction({ surface: 'console', revalidate: [...PATHS, path] }, async (ctx) =>
    recordDecision(ctx, { subjectType, subjectId, decision: text(values['decision']) as RecordDecisionInput['decision'], reason: text(values['reason']) }),
  )
}

/** "Raise suspicion" on a sale. */
export async function flagAction(saleId: string, path: string, values: FormValues) {
  return runAction({ surface: 'console', revalidate: [...PATHS, path] }, async (ctx) => {
    await flagSuspicion(ctx, { reportType: text(values['reportType']) === 'SAR' ? 'SAR' : 'STR', dealId: saleId, reason: text(values['reason']) })
    return { recorded: true as const }
  })
}

export async function markReadyAction(reportId: string, path: string, _values: FormValues) {
  return runAction({ surface: 'console', revalidate: [...PATHS, path] }, async (ctx) => {
    await markReportReady(ctx, { reportId })
    return { recorded: true as const }
  })
}

export async function markFiledAction(reportId: string, path: string, values: FormValues) {
  return runAction({ surface: 'console', revalidate: [...PATHS, path] }, async (ctx) => {
    await markReportFiled(ctx, { reportId, goamlReference: text(values['goamlReference']), filedOn: text(values['filedOn']) })
    return { recorded: true as const }
  })
}

/** "Record assessment": the observations and red flags the officer chose, from the pack's own lists. */
export async function assessAction(partyId: string, context: 'customer' | 'supplier', path: string, values: FormValues) {
  return runAction({ surface: 'console', revalidate: [...PATHS, path] }, async (ctx) => {
    const pep = text(values['pep'])
    const channel = text(values['channel'])
    const assessed = await assessDealerRisk(ctx, {
      partyId,
      context,
      observations: list(values['observations']),
      redFlags: Object.entries(values).flatMap(([name, value]) => (name.startsWith('redFlags') ? list(value) : [])),
      pep: pep === '' || pep === 'none' ? null : (pep as NonNullable<AssessDealerRiskInput['pep']>),
      onboardingChannel: channel === '' ? null : (channel as NonNullable<AssessDealerRiskInput['onboardingChannel']>),
    })
    return { rating: assessed.rating }
  })
}

export async function openSupplierAction(values: FormValues) {
  return runAction({ surface: 'console', revalidate: PATHS }, async (ctx) =>
    openSupplierFile(ctx, { kind: text(values['kind']) as 'company', displayName: text(values['displayName']), country: orNull(values['country']) }),
  )
}

export async function originAction(supplierId: string, path: string, values: FormValues) {
  return runAction({ surface: 'console', revalidate: [...PATHS, path] }, async (ctx) =>
    recordSupplierOrigin(ctx, { supplierId, originCountry: orNull(values['originCountry']), goldForm: text(values['goldForm']) as 'melted_recyclable', description: text(values['description']) }),
  )
}

export async function documentAction(supplierId: string, path: string, values: FormValues) {
  return runAction({ surface: 'console', revalidate: [...PATHS, path] }, async (ctx) =>
    addCustodyDocument(ctx, { supplierId, kind: text(values['kind']) as 'other', reference: text(values['reference']), issuedOn: orNull(values['issuedOn']), note: text(values['note']) }),
  )
}

export async function checkAction(supplierId: string, requirementId: string, path: string, values: FormValues) {
  return runAction({ surface: 'console', revalidate: [...PATHS, path] }, async (ctx) =>
    recordSupplierCheck(ctx, { supplierId, requirementId, outcome: text(values['outcome']) as 'done', note: text(values['note']) }),
  )
}

/** "Save countries" for a customer (countries pass): an officer or deputy; placeholder keeps, "Not known" clears. */
export async function recordPartyCountryAction(customerId: string, values: FormValues) {
  return runAction({ surface: 'console', revalidate: [...PATHS, `/dealer/officer/customers/${customerId}`] }, async (ctx) => {
    const done = await recordPartyCountry(ctx, { partyId: customerId, residenceCountry: countryChoice(values['residenceCountry']), nationalityCountry: countryChoice(values['nationalityCountry']) })
    return { changed: done.changed }
  })
}
