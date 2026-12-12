'use server'

import { redirect } from 'next/navigation'
import type { FormValues } from '@/components/console/OfficerForm'
import { countryChoice } from '@/components/workspace/countryFields'
import { runAction, type ActionResult } from '@/server/action'
import { clearDeskClientInSession, deskClientInSession } from '@/server/desk-session'
import {
  deskApprovePolicy,
  deskAssessPartyRisk,
  deskCopyProviderDocuments,
  deskExportInspectionPack,
  deskFlagSuspicion,
  deskIssueBuyerFile,
  deskMarkReportFiled,
  deskMarkReportReady,
  deskPlaceLegalHold,
  deskRecordDecision,
  deskRecordBeneficiaryClass,
  deskRecordPartyCountry,
  deskRecordEnhancedCheck,
  deskRecordMatchDecision,
  deskRecordSourceOfWealth,
  deskRecordTrainingCompletion,
  deskReleaseLegalHold,
  deskRescreenParties,
  deskRetryOwnerLinks,
  deskRunScreening,
  deskSaveBusinessRiskDraft,
  deskSaveCourse,
  deskShareBuyerFile,
  deskSignOffBusinessRisk,
  deskVerifySourceOfFunds,
  deskWithdrawBuyerFileShare,
  deskCheckNewDealStep,
  deskIssuePartyLink,
  deskStartDeal,
  type ApprovePolicyInput,
  type CheckNewDealStepInput,
  type StartDealInput,
  type Ctx,
  type ExportInspectionPackInput,
  type SaveBusinessRiskDraftInput,
  type SaveCourseInput,
} from '@/server/usecases'

const text = (value: unknown): string => (typeof value === 'string' ? value : '')
const trimmed = (value: unknown): string => text(value).trim()
const list = (value: unknown): string[] => (Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : typeof value === 'string' && value !== '' ? [value] : [])
const PATHS = ['/desk', '/desk/queue', '/desk/console']
const PARTY_PATHS = ['/desk/console/parties', '/desk/console/reused']
const CHANNELS = ['face_to_face', 'non_face_to_face'] as const
const channel = (value: unknown) => ((CHANNELS as readonly unknown[]).includes(value) ? (value as (typeof CHANNELS)[number]) : null)

/**
 * Runs work in the client in the session, through the desk's own context.
 * The organisation never comes from the browser: it is the one the officer
 * opened, and the use-case checks the assignment again.
 */
async function inClient<T>(revalidate: readonly string[], work: (ctx: Ctx) => Promise<T>): Promise<ActionResult<T>> {
  const session = await deskClientInSession()
  if (session.orgId === undefined) return { ok: false, code: 'not_found', message: 'No client is open', details: [] }
  return runAction({ surface: 'desk', orgId: session.orgId, revalidate: [...PATHS, ...revalidate] }, work)
}

const REPORT_PATHS = ['/desk/console/reports']

/** "Record decision" on a deal in the client console. */
export async function deskRecordDecisionAction(dealId: string, values: FormValues) {
  return inClient(['/desk/console/decisions', `/desk/console/decisions/${encodeURIComponent(dealId)}`], (ctx) =>
    deskRecordDecision(ctx, { subjectType: 'deal', subjectId: dealId, decision: text(values['decision']) as never, reason: text(values['reason']) }),
  )
}

/** "Record decision" on a possible match in the client console. */
export async function deskRecordMatchDecisionAction(partyId: string, listEntryReference: string, dealId: string | null, listEntryHash: string, values: FormValues) {
  return inClient(['/desk/console/matches', ...REPORT_PATHS, ...PARTY_PATHS], (ctx) => deskRecordMatchDecision(ctx, { partyId, listEntryReference, dealId, listEntryHash, decision: text(values['decision']) as never, reason: text(values['reason']) }))
}

/**
 * "Raise a report" in the client console: the named officer flags a
 * suspicion about one of the client's deals or parties. The subject is one
 * choice in the form, `deal:<id>` or `party:<id>`; the use-case looks it up
 * in the client in the session and refuses an officer who only assists.
 */
export async function deskRaiseReportAction(values: FormValues) {
  return inClient(REPORT_PATHS, (ctx) => {
    const subject = text(values['subject'])
    const cut = subject.indexOf(':')
    const kind = cut < 0 ? '' : subject.slice(0, cut)
    const id = cut < 0 ? '' : subject.slice(cut + 1)
    return deskFlagSuspicion(ctx, {
      reportType: text(values['reportType']) as never,
      dealId: kind === 'deal' && id !== '' ? id : null,
      partyId: kind === 'party' && id !== '' ? id : null,
      reason: text(values['reason']),
    })
  })
}

/**
 * "Raise a report" on a decision or party page of the client console. The
 * subject is the page's own record, bound in by the screen; deskFlagSuspicion
 * looks it up in the client in the session and refuses an officer who only
 * assists.
 */
export async function deskRaiseReportAboutAction(subjectType: 'deal' | 'party', subjectId: string, values: FormValues) {
  const record = subjectType === 'deal' ? `/desk/console/decisions/${encodeURIComponent(text(subjectId))}` : `/desk/console/parties/${encodeURIComponent(text(subjectId))}`
  return inClient([...REPORT_PATHS, record], (ctx) =>
    deskFlagSuspicion(ctx, {
      reportType: text(values['reportType']) as never,
      dealId: subjectType === 'deal' ? text(subjectId) || null : null,
      partyId: subjectType === 'party' ? text(subjectId) || null : null,
      reason: text(values['reason']),
    }),
  )
}

/** "Mark ready to file" in the client console. */
export async function deskMarkReportReadyAction(reportId: string, _values: FormValues) {
  return inClient([...REPORT_PATHS, `/desk/console/reports/${encodeURIComponent(reportId)}`], (ctx) => deskMarkReportReady(ctx, { reportId }))
}

/** "Mark as filed in goAML" in the client console. */
export async function deskMarkReportFiledAction(reportId: string, values: FormValues) {
  return inClient([...REPORT_PATHS, `/desk/console/reports/${encodeURIComponent(reportId)}`], (ctx) => deskMarkReportFiled(ctx, { reportId, goamlReference: text(values['goamlReference']), filedOn: text(values['filedOn']) }))
}

/* Parties ------------------------------------------------------------------ */

/* Legal holds --------------------------------------------------------------- */

const holdPaths = (subjectType: 'deal' | 'party', subjectId: string) => [subjectType === 'deal' ? `/desk/console/decisions/${encodeURIComponent(subjectId)}` : `/desk/console/parties/${encodeURIComponent(subjectId)}`]

/** "Place a legal hold" on a record in the client console. Bound to the record; the use-case lets only the client's named officer act. */
export async function deskPlaceLegalHoldAction(subjectType: 'deal' | 'party', subjectId: string, values: FormValues) {
  return inClient(holdPaths(subjectType, subjectId), async (ctx) => {
    await deskPlaceLegalHold(ctx, { subjectType, subjectId, reason: text(values['reason']) })
    return { placed: true as const }
  })
}

/** "Release the legal hold" in the client console. */
export async function deskReleaseLegalHoldAction(subjectType: 'deal' | 'party', subjectId: string, holdId: string, values: FormValues) {
  return inClient(holdPaths(subjectType, subjectId), async (ctx) => {
    await deskReleaseLegalHold(ctx, { holdId, reason: text(values['reason']) })
    return { released: true as const }
  })
}

/** "Copy the documents from the provider" on a party in the client console. The same gates as the console, plus the desk's (deskCopyProviderDocuments). */
export async function deskCopyProviderDocumentsAction(partyId: string, values: FormValues) {
  return inClient(PARTY_PATHS, async (ctx) => {
    const copied = await deskCopyProviderDocuments(ctx, { partyId, reportId: text(values['reportId']) })
    return { copied: copied.copied, missing: copied.missing.length }
  })
}

/** "Try the owner link again" on a party in the client console. */
export async function deskRetryOwnerLinksAction(partyId: string, _values: FormValues) {
  return inClient(PARTY_PATHS, async (ctx) => {
    const result = await deskRetryOwnerLinks(ctx, { partyId })
    return { linked: result.linked, failed: result.failed }
  })
}

/** "Verify source of funds" in the client console. */
export async function deskVerifySourceOfFundsAction(sourceOfFundsId: string, values: FormValues) {
  return inClient(PARTY_PATHS, async (ctx) => {
    await deskVerifySourceOfFunds(ctx, { sourceOfFundsId, note: text(values['note']) })
    return { recorded: true as const }
  })
}

/** "Record enhanced check" in the client console. */
export async function deskRecordEnhancedCheckAction(partyId: string, values: FormValues) {
  return inClient(PARTY_PATHS, async (ctx) => {
    await deskRecordEnhancedCheck(ctx, { subjectType: 'party', subjectId: partyId, measure: text(values['measure']), finding: text(values['finding']) })
    return { recorded: true as const }
  })
}

/** "Save the group" on a trust in the client console (trusts on every surface pass). */
export async function deskRecordBeneficiaryClassAction(partyId: string, values: FormValues) {
  return inClient(PARTY_PATHS, async (ctx) => {
    await deskRecordBeneficiaryClass(ctx, { partyId, beneficiaryClass: text(values['beneficiaryClass']) })
    return { recorded: true as const }
  })
}

/** "Save countries" in the client console (countries pass). Placeholder keeps, "Not known" clears. */
export async function deskRecordPartyCountryAction(partyId: string, values: FormValues) {
  return inClient(PARTY_PATHS, async (ctx) => {
    const done = await deskRecordPartyCountry(ctx, { partyId, residenceCountry: countryChoice(values['residenceCountry']), nationalityCountry: countryChoice(values['nationalityCountry']) })
    return { changed: done.changed }
  })
}

/** "Record source of wealth" in the client console. */
export async function deskRecordSourceOfWealthAction(partyId: string, dealId: string | null, values: FormValues) {
  return inClient(PARTY_PATHS, async (ctx) => {
    await deskRecordSourceOfWealth(ctx, { partyId, dealId, kind: 'wealth', sourceType: text(values['sourceType']) as never, description: text(values['description']) })
    return { recorded: true as const }
  })
}

/** "Assess risk" on a party in the client console. It recommends and decides nothing. */
export async function deskAssessPartyRiskAction(partyId: string, dealId: string | null, values: FormValues) {
  return inClient(PARTY_PATHS, async (ctx) => {
    const onboarding = text(values['onboardingChannel'])
    const pep = text(values['pep'])
    await deskAssessPartyRisk(ctx, {
      partyId,
      dealId,
      observations: list(values['observations']).map((code) => ({ code: code as never })),
      pep: pep === '' || pep === 'none' ? null : (pep as never),
      onboardingChannel: onboarding === '' ? null : (onboarding as never),
    })
    return { recorded: true as const }
  })
}

/** "Issue buyer file" in the client console. */
export async function deskIssueBuyerFileAction(dealId: string, partyId: string, _values: FormValues) {
  return inClient(PARTY_PATHS, async (ctx) => {
    const issued = await deskIssueBuyerFile(ctx, { dealId, partyId })
    return { fileNumber: issued.fileNumber }
  })
}

/** "Share with developer" in the client console. */
export async function deskShareBuyerFileAction(fileId: string, _partyId: string, values: FormValues) {
  return inClient(PARTY_PATHS, async (ctx) => {
    await deskShareBuyerFile(ctx, { fileId, toOrgId: text(values['developer']) })
    return { shared: true as const }
  })
}

/** "Withdraw sharing" in the client console. */
export async function deskWithdrawShareAction(shareId: string, _partyId: string, _values: FormValues) {
  return inClient(PARTY_PATHS, async (ctx) => {
    await deskWithdrawBuyerFileShare(ctx, { shareId })
    return { withdrawn: true as const }
  })
}

/** "Screen now" on a reused identity in the client console. */
export async function deskScreenReusedPartyAction(partyId: string, _values: FormValues) {
  return inClient(PARTY_PATHS, (ctx) => deskRunScreening(ctx, { partyId }))
}

/** "Assess risk" on a reused identity in the client console. */
export async function deskAssessReusedPartyAction(partyId: string, dealId: string | null, values: FormValues) {
  return inClient(PARTY_PATHS, (ctx) => deskAssessPartyRisk(ctx, { partyId, dealId, onboardingChannel: channel(values['channel']) }))
}

/* Monitoring and inspection --------------------------------------------------- */

/** "Screen again" on the client's monitoring page. */
export async function deskRescreenAction(_values: FormValues) {
  return inClient(['/desk/console/monitoring'], (ctx) => deskRescreenParties(ctx))
}

/** "Export inspection pack" for the client in hand. Only the client's named officer or deputy may; the use-case decides. */
export async function deskExportInspectionPackAction(input: ExportInspectionPackInput) {
  return inClient(['/desk/console/inspection'], async (ctx) => {
    const exported = await deskExportInspectionPack(ctx, input)
    return { packId: exported.packId }
  })
}

/* The client's compliance programme -------------------------------------------- */

/** "Save draft" of the client's business risk assessment. */
export async function deskSaveBraDraftAction(input: SaveBusinessRiskDraftInput) {
  return inClient(['/desk/console/risk'], (ctx) => deskSaveBusinessRiskDraft(ctx, input))
}

/** "Sign off" the client's business risk assessment. */
export async function deskSignOffBraAction(revisionId: string, values: FormValues) {
  return inClient(['/desk/console/risk'], (ctx) =>
    deskSignOffBusinessRisk(ctx, {
      revisionId,
      reviewDue: trimmed(values['reviewDue']),
      seniorManagement: { name: trimmed(values['smName']), role: trimmed(values['smRole']), approvedOn: trimmed(values['smDate']) },
    }),
  )
}

/** "Approve policy" for the client. */
export async function deskApprovePolicyAction(topicId: ApprovePolicyInput['topicId'], versionId: string, values: FormValues) {
  return inClient(['/desk/console/policies', `/desk/console/policies/${topicId}`], (ctx) =>
    deskApprovePolicy(ctx, {
      topicId,
      versionId,
      seniorManagement: { name: trimmed(values['smName']), role: trimmed(values['smRole']), approvedOn: trimmed(values['smDate']) },
    }),
  )
}

/** "Save course" in the client's training register. */
export async function deskSaveCourseAction(courseId: string | null, values: FormValues) {
  const repeat = trimmed(values['repeatMonths'])
  const dueBy = trimmed(values['dueBy'])
  return inClient(['/desk/console/training'], (ctx) =>
    deskSaveCourse(ctx, {
      courseId,
      title: trimmed(values['title']),
      content: list(values['content']) as SaveCourseInput['content'],
      roles: list(values['roles']) as SaveCourseInput['roles'],
      dueBy: dueBy === '' ? null : dueBy,
      repeatMonths: repeat === '' ? null : /^\d+$/.test(repeat) ? Number(repeat) : -1,
    }),
  )
}

/** "Record training" for people at the client. */
export async function deskRecordTrainingAction(courseId: string, values: FormValues) {
  return inClient(['/desk/console/training', `/desk/console/training/${courseId}`], (ctx) =>
    deskRecordTrainingCompletion(ctx, { courseId, userIds: list(values['userIds']), completedOn: trimmed(values['completedOn']), evidence: trimmed(values['evidence']) }),
  )
}

/** "Back to the desk": the client leaves the session. */
export async function closeDeskClientAction(): Promise<void> {
  await clearDeskClientInSession()
  redirect('/desk/queue')
}

const DEAL_PATHS = ['/desk/console/decisions', '/desk/console/parties']

/** "Create deal" in the client console: the deal and the parties typed on the wizard, in the client in the session (deskStartDeal). */
export async function deskCreateDealAction(input: StartDealInput) {
  return inClient(DEAL_PATHS, (ctx) => deskStartDeal(ctx, input))
}

/** "Continue" on the client console's new deal wizard. Nothing is written. */
export async function deskCheckNewDealStepAction(step: CheckNewDealStepInput['step'], deal: Record<string, unknown>) {
  return inClient([], (ctx) => deskCheckNewDealStep(ctx, { step, deal }))
}

/**
 * "Send link" (with an email) or "Create link to copy" (without) for a party
 * of the client, from the client console's deal page. The link is returned
 * once, to the officer who asked.
 */
export async function deskSendLinkAction(dealId: string, partyId: string, email: string | null) {
  return inClient(DEAL_PATHS, (ctx) => deskIssuePartyLink(ctx, { partyId, dealId, ...(email !== null && email.trim() !== '' ? { email: email.trim() } : {}) }))
}
