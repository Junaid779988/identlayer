/**
 * The managed service desk's way into a client's console (M9).
 *
 * A managed officer opens a client from the desk. openDeskClient checks that
 * they are the client's named officer or approved deputy (the assignment's
 * `namedAsOfficer`), and records the opening on the desk's own record. From
 * then on the desk's console pages run in a context for that client
 * (getPageContext('desk', { orgId })), and every use-case here checks the
 * assignment again before it reads or writes. An officer who only assists at
 * a client, and the desk's owner and admin, cannot open its console.
 *
 * Every action taken through the desk is recorded twice: in the client's own
 * record by the use-case that does the work (with the managed officer as the
 * actor), and on the desk's record as an officer-only event about the client,
 * with the officer as the actor and the client as the subject. Neither event
 * holds the name of anyone the work is about.
 */
import { deskServiceSummary, orderDeskItems, roleMayDecide, type DeskServiceSummary, type DeskServiceTargetView, type EventRecord } from '@identlayer/core'
import { z } from 'zod'
import { deskServiceTargetFor } from '../../config/desk'
import { demoDisplayName } from '../personas'
import { emit, notFound, notPermitted, parse, requireUser, storeCaller, today, type Ctx, type UserActor } from './_ctx'
import { assessPartyRisk, type AssessPartyRiskInput } from './assessPartyRisk'
import { flagSuspicion, type FlagSuspicionInput } from './flagSuspicion'
import { markReportFiled, type MarkReportFiledInput } from './markReportFiled'
import { markReportReady, type MarkReportReadyInput } from './markReportReady'
import { officerApprovalForOrg } from './officerApproval'
import { queueForOfficer, type QueueItem } from './queueForOfficer'
import { recordDecision, type RecordDecisionInput } from './recordDecision'
import { recordMatchDecision, type RecordMatchDecisionInput } from './recordMatchDecision'
import { runScreening, type RunScreeningInput } from './runScreening'
import { approvePolicy, policyDocumentForOfficer, savePolicyVersion, type ApprovePolicyInput, type PolicyDocumentInput, type SavePolicyVersionInput } from './policies'
import { buyerFilePdfForOfficer, issueBuyerFile, shareBuyerFile, withdrawBuyerFileShare, type BuyerFilePdfInput, type IssueBuyerFileInput, type ShareBuyerFileInput, type WithdrawBuyerFileShareInput } from './buyerFiles'
import { downloadInspectionPack, exportInspectionPack, type ExportInspectionPackInput, type InspectionPackDownloadInput } from './inspection'
import { holdStorageWrites } from '../gateways/storage'
import { reconcileOwnerLinksQuietly, rescreenParties } from './monitoringForOfficer'
import { recordEnhancedCheck, type RecordEnhancedCheckInput } from './recordEnhancedCheck'
import { recordBeneficiaryClassAsOfficer, type RecordBeneficiaryClassInput } from './recordBeneficiaryClass'
import { saveBusinessRiskDraft, signOffBusinessRisk, type SaveBusinessRiskDraftInput, type SignOffBusinessRiskInput } from './businessRisk'
import { submitSourceOfFunds, type SubmitSourceOfFundsInput } from './submitSourceOfFunds'
import { recordTrainingCompletion, saveCourse, type RecordTrainingCompletionInput, type SaveCourseInput } from './training'
import { verifySourceOfFunds, type VerifySourceOfFundsInput } from './verifySourceOfFunds'
import { partyDocumentForOfficer, type PartyDocumentForOfficerInput } from './partyDocumentForOfficer'
import { copyProviderDocuments, type CopyProviderDocumentsInput } from './providerScreening'
import { providerDocumentForOfficer, retryOwnerLinks, type ProviderDocumentForOfficerInput, type RetryOwnerLinksInput } from './providerView'
import { placeLegalHold, releaseLegalHold, type PlaceLegalHoldInput, type ReleaseLegalHoldInput } from './legalHolds'
import { recordPartyCountry, type RecordPartyCountryInput } from './recordPartyCountry'
import { checkNewDealStep, startDeal, type CheckNewDealStepInput, type StartDealInput } from './agentWork'
import { consoleHomeForOfficer, type WaitingOnClientItem } from './consoleHome'
import { issuePartyLinkWithin, type IssuePartyLinkInput } from './issuePartyLink'

/** A managed officer or deputy: the only people at the desk who work on a client's file. */
function requireDeskOfficer(ctx: Ctx): UserActor {
  const user = requireUser(ctx)
  if (user.orgType !== 'managed_service' || !roleMayDecide(user.role)) throw notPermitted()
  return user
}

async function assignmentFor(ctx: Ctx, user: UserActor, clientOrgId: string) {
  const [assignment] = await ctx.store.managedAssignments.list(user.orgId, { clientOrgId, userId: user.userId })
  return assignment ?? null
}

/** The desk's own record, in the same request: where desk actions about a client are logged. */
function deskCtx(ctx: Ctx, user: UserActor): Ctx {
  return { ...ctx, orgId: user.orgId }
}

/**
 * The client open in this context, when the officer may work in its console.
 * `not_found` when no client is open (the context is the desk's own) or the
 * officer is not assigned; `not_permitted` when they only assist.
 */
async function requireDeskClient(ctx: Ctx): Promise<{ user: UserActor; client: { orgId: string; name: string } }> {
  const user = requireDeskOfficer(ctx)
  if (ctx.orgId === user.orgId) throw notFound()
  const assignment = await assignmentFor(ctx, user, ctx.orgId)
  if (assignment === null) throw notFound()
  if (!assignment.namedAsOfficer) throw notPermitted()
  const org = await ctx.store.organisations.get(ctx.orgId)
  if (org === null) throw notFound()
  return { user, client: { orgId: org.id, name: org.name } }
}

/** What the desk logs for each kind of work done through it. The summary is plain words and never names a person. */
export const DESK_ACTIONS = {
  console_opened: 'Client console opened from the desk',
  decision_recorded: 'Decision recorded through the desk',
  match_decision_recorded: 'Match decision recorded through the desk',
  report_raised: 'Report drafted through the desk after a suspicion was flagged',
  report_marked_ready: 'Report marked ready to file through the desk',
  report_filed: 'Report filing recorded through the desk',
  party_screened: 'Party screened through the desk',
  risk_assessed: 'Risk assessed through the desk',
  funds_verified: 'Source of funds verified through the desk',
  enhanced_check_recorded: 'Enhanced check recorded through the desk',
  beneficiary_class_recorded: 'Group of beneficiaries recorded through the desk',
  party_country_recorded: 'Country of a party set or corrected through the desk',
  wealth_recorded: 'Source of wealth recorded through the desk',
  parties_rescreened: 'Parties screened again through the desk',
  buyer_file_issued: 'Buyer file issued through the desk',
  buyer_file_shared: 'Buyer file shared through the desk',
  buyer_file_share_withdrawn: 'Buyer file sharing withdrawn through the desk',
  buyer_file_downloaded: 'Buyer file downloaded through the desk',
  document_read: 'Uploaded document read through the desk',
  inspection_exported: 'Inspection pack exported through the desk',
  inspection_downloaded: 'Inspection pack downloaded through the desk',
  business_risk_saved: 'Business risk assessment draft saved through the desk',
  business_risk_signed_off: 'Business risk assessment signed off through the desk',
  policy_saved: 'Policy version saved through the desk',
  policy_approved: 'Policy approved through the desk',
  course_saved: 'Training course saved through the desk',
  training_recorded: 'Training recorded through the desk',
  legal_hold_placed: 'Legal hold placed through the desk',
  legal_hold_released: 'Legal hold released through the desk',
  provider_documents_copied: 'Documents copied from the identity provider through the desk',
  provider_document_read: 'Provider document read through the desk',
  owner_links_retried: 'Owner link tried again through the desk',
  deal_started: 'Deal started through the desk',
  link_issued: 'Party link created through the desk',
} as const
export type DeskAction = keyof typeof DESK_ACTIONS

/**
 * Desk actions that are report material: that a report was drafted, made
 * ready or filed for a client. Only the client's named officer or approved
 * deputy sees these lines. An officer who only assists at the client, like
 * everyone else outside the named officer's circle, never learns from the
 * desk's activity that a report exists or is being considered (open question
 * 101 asks the owner whether assisting officers should see the rest).
 */
export const DESK_REPORT_ACTIONS: ReadonlySet<DeskAction> = new Set<DeskAction>([
  'report_raised',
  'report_marked_ready',
  'report_filed',
  'legal_hold_placed',
  'legal_hold_released',
  /* Provider documents are copied only for a report whose type asks for them (copyProviderDocuments), so both lines are report material. */
  'provider_documents_copied',
  'provider_document_read',
])

async function logDeskAction(ctx: Ctx, user: UserActor, clientOrgId: string, action: DeskAction, subject: { type: string; id: string } | null) {
  await emit(deskCtx(ctx, user), {
    subjectType: 'client',
    subjectId: clientOrgId,
    kind: `desk.${action}`,
    summary: DESK_ACTIONS[action],
    payload: { action, clientOrgId, subjectType: subject?.type ?? null, subjectId: subject?.id ?? null },
    officerOnly: true,
  })
}

/* Opening a client ---------------------------------------------------------- */

export const openDeskClientInput = z.object({ orgId: z.string().min(1).max(120) })
export type OpenDeskClientInput = z.input<typeof openDeskClientInput>

/**
 * "Open console" on the desk. Run in the desk's own context. Accepts only a
 * client this officer is the named officer (or approved deputy) for, and
 * records the opening on the desk's record. The caller then puts the client
 * in the session.
 */
export async function openDeskClient(ctx: Ctx, input: OpenDeskClientInput): Promise<{ orgId: string; name: string }> {
  const user = requireDeskOfficer(ctx)
  const data = parse(openDeskClientInput, input)
  if (ctx.orgId !== user.orgId) throw notPermitted()
  const assignment = await assignmentFor(ctx, user, data.orgId)
  if (assignment === null) throw notFound()
  if (!assignment.namedAsOfficer) throw notPermitted()
  const org = await ctx.store.organisations.get(data.orgId)
  if (org === null) throw notFound()
  await logDeskAction(ctx, user, org.id, 'console_opened', null)
  return { orgId: org.id, name: org.name }
}

/* The client console -------------------------------------------------------- */

export interface DeskConsoleClient {
  orgId: string
  name: string
  /** The managed officer's own name, as the client's record shows it. */
  officerName: string | null
}

/** For the banner on every console page: which client is open, and who is working in it. */
export async function deskConsoleClient(ctx: Ctx): Promise<DeskConsoleClient> {
  const { user, client } = await requireDeskClient(ctx)
  return { ...client, officerName: demoDisplayName(user.userId) }
}

export interface DeskActivity {
  id: string
  action: DeskAction
  /** The desk officer who did it. Null for a person whose name is not on record. */
  officerName: string | null
  isYou: boolean
  at: string
}

/** What the desk has done on a client, newest first. Read from the desk's own record. */
async function activityFor(ctx: Ctx, user: UserActor, clientOrgId: string, namedAsOfficer: boolean, limit = 20): Promise<DeskActivity[]> {
  const desk = deskCtx(ctx, user)
  const events = (await desk.store.events.list(storeCaller(desk), user.orgId, { subjectType: 'client', subjectId: clientOrgId })) as EventRecord[]
  /* Newest first. Two things done in the same moment keep the order they were written in, the later one first. */
  return events
    .map((event, order) => ({ event, order }))
    .filter(({ event }) => event.kind.startsWith('desk.') && Object.hasOwn(DESK_ACTIONS, event.kind.slice(5)))
    /* Report lines are filtered here, in the use-case, before the limit: someone not named gets no report line, and no gap where one was. */
    .filter(({ event }) => namedAsOfficer || !DESK_REPORT_ACTIONS.has(event.kind.slice(5) as DeskAction))
    .sort((a, b) => (a.event.at < b.event.at ? 1 : a.event.at > b.event.at ? -1 : b.order - a.order))
    .slice(0, limit)
    .map(({ event, order }) => ({
      id: `${event.at}:${order}`,
      action: event.kind.slice(5) as DeskAction,
      officerName: demoDisplayName(event.actor),
      isYou: event.actor === user.userId,
      at: event.at,
    }))
}

/**
 * When anything last happened on the client's own record. A time only:
 * nothing about what it was. For an officer who only assists, officer-only
 * events (a report drafted, made ready or filed, a match decision) are left
 * out, so the time does not move when report work is done and tell them that
 * a report exists (open question 101).
 */
async function lastActivityAt(clientCtx: Ctx, namedAsOfficer: boolean): Promise<string[]> {
  const events = (await clientCtx.store.events.list(storeCaller(clientCtx), clientCtx.orgId)) as EventRecord[]
  return events.filter((event) => namedAsOfficer || event.officerOnly !== true).map((event) => event.at)
}

function summarise(ctx: Ctx, clientOrgId: string, queue: readonly QueueItem[], activity: readonly string[]): DeskServiceSummary {
  return deskServiceSummary({ items: queue, activity, target: deskServiceTargetFor(clientOrgId), today: today(ctx) })
}

export interface DeskConsoleView {
  client: DeskConsoleClient
  officerApproved: boolean
  queue: QueueItem[]
  /**
   * The console home's views for this client (brief 7.1), with the console's
   * own definitions (core platform/console-views.ts, served by
   * consoleHomeForOfficer): Today, This week and Waiting on client.
   */
  today: QueueItem[]
  thisWeek: QueueItem[]
  waitingOnClient: WaitingOnClientItem[]
  service: DeskServiceSummary
  activity: DeskActivity[]
}

/** The client console's home: the client's queue and its views, its service at a glance, and what the desk did there. */
export async function deskConsole(ctx: Ctx): Promise<DeskConsoleView> {
  const { user, client } = await requireDeskClient(ctx)
  /* The console's own home, so the views mean the same on the desk: same queue, same definitions, same gate (requireOfficerView) under the desk's. */
  const home = await consoleHomeForOfficer(ctx)
  const queue = home.queue
  return {
    client: { ...client, officerName: demoDisplayName(user.userId) },
    officerApproved: (await officerApprovalForOrg(ctx)).mayDecide,
    queue,
    today: home.today,
    thisWeek: home.thisWeek,
    waitingOnClient: home.waitingOnClient,
    service: summarise(ctx, client.orgId, queue, await lastActivityAt(ctx, true)),
    activity: await activityFor(ctx, user, client.orgId, true),
  }
}

/* Work through the desk ----------------------------------------------------- */

/*
 * Every piece of work in the client console goes through here. It checks that
 * the officer is still the client's named officer or approved deputy, runs
 * the console's own use-case (which checks again and writes the client's
 * record, access log included), and then writes the desk's record. The work
 * and the desk's line are one write (ctx.system.atomically): in supabase mode
 * one database transaction, in local mode the local store's. So the client's
 * record never holds work the desk's record does not show, and a failure of
 * the desk's line takes the client's writes back. A refusal writes nothing on
 * either record. Work that calls the identity provider does not come here: it
 * goes through throughDeskAfterProvider or throughDeskBeforeProvider below,
 * so the provider is never called with a transaction open.
 */
async function throughDesk<T>(ctx: Ctx, action: DeskAction, work: () => Promise<T>, subject: (result: T) => { type: string; id: string } | null): Promise<T> {
  const { user, client } = await requireDeskClient(ctx)
  return ctx.system.atomically(async () => {
    const result = await work()
    await logDeskAction(ctx, user, client.orgId, action, subject(result))
    return result
  })
}

/*
 * Work that calls the identity provider (parity pass, 10 December 2026).
 * throughDesk holds one transaction around the whole use-case, so the
 * provider's call ran with the transaction open: a slow provider held the
 * client's and the desk's writes (and, in supabase mode, a database
 * connection) for as long as it took. These two keep the provider's call
 * outside any transaction and keep the desk's line on record with the work:
 *
 *  - throughDeskAfterProvider: the use-case calls the provider first, then
 *    makes its own write, and the desk's line is written inside that write
 *    (`within`). The client's record and the desk's record still stand or
 *    fall together; a failure between the provider's answer and the write
 *    leaves neither. The record is safe to make again: a document copy lands
 *    at the path named by its hash, and a screening asks the provider again.
 *  - throughDeskBeforeProvider: the owner link retry writes one event per
 *    try as it goes, with no single write to join, so the desk's line (that
 *    the officer tried again, true whatever the provider answers) is its own
 *    write, after every check and before the provider's call. Each try reads
 *    the provider first and never links an owner twice, so asking again after
 *    a failure in between is safe.
 *
 * A refusal before the provider is called writes nothing on either record.
 */
/*
 * Work that puts files in storage (robustness pass, 10 December 2026): the
 * desk's buyer file, inspection export and policy PDF (the last added in the
 * pass's review). Under throughDesk the files were
 * stored before the desk's line, so a refused line rolled back the rows and
 * left the files, named by their hash, with no row. Here the work's storage
 * writes are held (holdStorageWrites) and put in storage only once the desk's
 * line is written, inside the same transaction: a refused line stores
 * nothing. A put that fails after the line throws, and the transaction rolls
 * back the rows and the line; files already put by then stay named by their
 * hash with no row, as before.
 */
async function throughDeskHoldingFiles<T>(ctx: Ctx, action: DeskAction, work: (inner: Ctx) => Promise<T>, subject: (result: T) => { type: string; id: string } | null): Promise<T> {
  const { user, client } = await requireDeskClient(ctx)
  const held = holdStorageWrites(ctx.gateways.storage)
  const inner: Ctx = { ...ctx, gateways: { ...ctx.gateways, storage: held.storage } }
  return ctx.system.atomically(async () => {
    const result = await work(inner)
    await logDeskAction(ctx, user, client.orgId, action, subject(result))
    await held.flush()
    return result
  })
}

async function throughDeskAfterProvider<T>(ctx: Ctx, action: DeskAction, work: (within: () => Promise<void>) => Promise<T>, subject: { type: string; id: string }): Promise<T> {
  const { user, client } = await requireDeskClient(ctx)
  let written = false
  const result = await work(async () => {
    await logDeskAction(ctx, user, client.orgId, action, subject)
    written = true
  })
  /* Every use-case passed here calls `within`; this is the line for one that someday returns without its write. */
  if (!written) await logDeskAction(ctx, user, client.orgId, action, subject)
  return result
}

async function throughDeskBeforeProvider<T>(ctx: Ctx, action: DeskAction, work: (before: () => Promise<void>) => Promise<T>, subject: { type: string; id: string }): Promise<T> {
  const { user, client } = await requireDeskClient(ctx)
  return work(() => logDeskAction(ctx, user, client.orgId, action, subject))
}

const idOf = (value: unknown): string => (typeof value === 'string' ? value : '')

/** "Record decision" on a deal in the client console. The decision is the managed officer's own, under requireNamedOfficer. */
export async function deskRecordDecision(ctx: Ctx, input: RecordDecisionInput) {
  const result = await throughDesk(ctx, 'decision_recorded', () => recordDecision(ctx, input), (done) => ({ type: done.decision.subjectType, id: done.decision.subjectId }))
  return { recorded: true as const, decisionId: result.decision.id }
}

/** "Record decision" on a possible match in the client console. */
export async function deskRecordMatchDecision(ctx: Ctx, input: RecordMatchDecisionInput) {
  await throughDesk(ctx, 'match_decision_recorded', () => recordMatchDecision(ctx, input), () => ({ type: 'party', id: idOf(input.partyId) }))
  return { recorded: true as const }
}

/**
 * "Raise a report" in the client console: the managed officer flags a
 * suspicion and a draft STR or SAR is created in the client's record. Only
 * the client's named officer or approved deputy may: requireDeskClient
 * refuses an officer who only assists, and flagSuspicion checks the named
 * officer and the officer approval again. The draft and its event are
 * officer-only in the client's record (flagSuspicion's own); the desk's
 * record gets an officer-only line with the report id, never the grounds.
 * A refusal writes nothing on either record.
 */
export async function deskFlagSuspicion(ctx: Ctx, input: FlagSuspicionInput) {
  const result = await throughDesk(ctx, 'report_raised', () => flagSuspicion(ctx, input), (done) => ({ type: 'report', id: done.report.id }))
  return { reportId: result.report.id }
}

/** "Mark ready to file" in the client console. */
export async function deskMarkReportReady(ctx: Ctx, input: MarkReportReadyInput) {
  await throughDesk(ctx, 'report_marked_ready', () => markReportReady(ctx, input), () => ({ type: 'report', id: idOf(input.reportId) }))
  return { ready: true as const }
}

/** "Mark as filed in goAML" in the client console. The officer filed in goAML themselves; this records the reference. */
export async function deskMarkReportFiled(ctx: Ctx, input: MarkReportFiledInput) {
  await throughDesk(ctx, 'report_filed', () => markReportFiled(ctx, input), () => ({ type: 'report', id: idOf(input.reportId) }))
  return { filed: true as const }
}

/**
 * "Screen now" in the client console (reused identities). Preparation, not a
 * decision, but the desk console opens to the named officer only, so the
 * same check applies, and the work is logged on the desk's record.
 */
export async function deskRunScreening(ctx: Ctx, input: RunScreeningInput) {
  return throughDeskAfterProvider(ctx, 'party_screened', (within) => runScreening(ctx, input, { within }), { type: 'party', id: idOf(input.partyId) })
}

/** "Assess risk" in the client console (reused identities). As above. */
export async function deskAssessPartyRisk(ctx: Ctx, input: AssessPartyRiskInput) {
  return throughDesk(ctx, 'risk_assessed', () => assessPartyRisk(ctx, input), () => ({ type: 'party', id: idOf(input.partyId) }))
}


/** "Verify source of funds" on a party in the client console. A recorded judgement: verifySourceOfFunds asks for the named officer. */
export async function deskVerifySourceOfFunds(ctx: Ctx, input: VerifySourceOfFundsInput) {
  return throughDesk(ctx, 'funds_verified', () => verifySourceOfFunds(ctx, input), () => ({ type: 'source_of_funds', id: idOf(input.sourceOfFundsId) }))
}

/**
 * "Place a legal hold" on a deal or party in the client console, with the
 * console's gates: only the client's named officer or approved deputy
 * (requireDeskClient refuses an officer who only assists), then
 * placeLegalHold's own requireNamedOfficer, one live hold per record and its
 * officer-only event in the client's record. The desk's line is officer-only
 * and, like report work, shown only to the client's named officer circle
 * (DESK_REPORT_ACTIONS): a hold can reveal an investigation. Its reason
 * stays in the client's record only.
 */
export async function deskPlaceLegalHold(ctx: Ctx, input: PlaceLegalHoldInput) {
  const result = await throughDesk(ctx, 'legal_hold_placed', () => placeLegalHold(ctx, input), (done) => ({ type: done.hold.subjectType, id: done.hold.subjectId }))
  return { holdId: result.hold.id }
}

/** "Release the legal hold" in the client console. Same gates as placing one. */
export async function deskReleaseLegalHold(ctx: Ctx, input: ReleaseLegalHoldInput) {
  const result = await throughDesk(ctx, 'legal_hold_released', () => releaseLegalHold(ctx, input), (done) => ({ type: done.hold.subjectType, id: done.hold.subjectId }))
  return { holdId: result.hold.id }
}

/** "Record enhanced check" on a party in the client console. */
export async function deskRecordEnhancedCheck(ctx: Ctx, input: RecordEnhancedCheckInput) {
  return throughDesk(ctx, 'enhanced_check_recorded', () => recordEnhancedCheck(ctx, input), () => ({ type: idOf(input.subjectType), id: idOf(input.subjectId) }))
}

/**
 * "Save the group" on a trust in the client console (trusts on every surface
 * pass, 11 December 2026): the client's named officer or approved deputy
 * records the trust's beneficiaries as a group, through the same use case as
 * the console, with its event in the client's record and the desk's line.
 */
export async function deskRecordBeneficiaryClass(ctx: Ctx, input: RecordBeneficiaryClassInput) {
  return throughDesk(ctx, 'beneficiary_class_recorded', () => recordBeneficiaryClassAsOfficer(ctx, input), (done) => ({ type: 'party', id: done.partyId }))
}

/** "Save countries" on a party in the client console (countries pass): the console's own use case, for the client's desk officer or deputy. */
export async function deskRecordPartyCountry(ctx: Ctx, input: RecordPartyCountryInput) {
  return throughDesk(ctx, 'party_country_recorded', () => recordPartyCountry(ctx, input), (done) => ({ type: 'party', id: done.partyId }))
}

/** "Record source of wealth" on a party in the client console. Only a declaration of wealth: funds come from the party's own link. */
export async function deskRecordSourceOfWealth(ctx: Ctx, input: SubmitSourceOfFundsInput) {
  return throughDesk(ctx, 'wealth_recorded', () => submitSourceOfFunds(ctx, { ...input, kind: 'wealth' }), () => ({ type: 'party', id: idOf(input.partyId) }))
}

/**
 * "Screen again" on the client's monitoring page. It decides nothing. After
 * the desk's write, with no transaction open, any owner link the identity
 * provider holds that the client's record does not is recorded
 * (reconcileOwnerLinks; robustness pass, 10 December 2026).
 */
export async function deskRescreenParties(ctx: Ctx) {
  const result = await throughDesk(ctx, 'parties_rescreened', () => rescreenParties(ctx), () => null)
  await reconcileOwnerLinksQuietly(ctx)
  return result
}

/** "Issue buyer file" on a party in the client console. */
export async function deskIssueBuyerFile(ctx: Ctx, input: IssueBuyerFileInput) {
  return throughDeskHoldingFiles(ctx, 'buyer_file_issued', (inner) => issueBuyerFile(inner, input), () => ({ type: 'party', id: idOf(input.partyId) }))
}

/** "Share with developer" in the client console. shareBuyerFile asks for the named officer. */
export async function deskShareBuyerFile(ctx: Ctx, input: ShareBuyerFileInput) {
  return throughDesk(ctx, 'buyer_file_shared', () => shareBuyerFile(ctx, input), () => ({ type: 'file', id: idOf(input.fileId) }))
}

/** "Withdraw sharing" in the client console. */
export async function deskWithdrawBuyerFileShare(ctx: Ctx, input: WithdrawBuyerFileShareInput) {
  return throughDesk(ctx, 'buyer_file_share_withdrawn', () => withdrawBuyerFileShare(ctx, input), () => ({ type: 'file_share', id: idOf(input.shareId) }))
}

/** "Download PDF" of a buyer file in the client console. */
export async function deskBuyerFilePdf(ctx: Ctx, input: BuyerFilePdfInput) {
  return throughDesk(ctx, 'buyer_file_downloaded', () => buyerFilePdfForOfficer(ctx, input), () => ({ type: 'file', id: idOf(input.fileId) }))
}

/**
 * "Open" on a document a party of the client uploaded, from the party page of
 * the client console. The client's named officer or approved deputy only; the
 * client's officer-only `document.read` event is partyDocumentForOfficer's
 * own, and the desk's record gets the party id, never the document.
 */
export async function deskPartyDocument(ctx: Ctx, input: PartyDocumentForOfficerInput) {
  return throughDesk(ctx, 'document_read', () => partyDocumentForOfficer(ctx, input), () => ({ type: 'party', id: idOf(input.partyId) }))
}

/* Deals and links for the client -------------------------------------------- */

/**
 * "Create deal" in the client console (brief 5: our managed officer may
 * create deals and send links for an assigned client). The workspace's own
 * use-case (startDeal: createDeal and addParty, each with its event, in one
 * ctx.system.atomically), run in the client in the session, behind the
 * desk's gate (requireDeskClient: the client's named officer or approved
 * deputy; the scoped store checks the assignment again on every write). The
 * deal, its parties, their events and the desk's line are one write. The
 * managed officer is recorded as the deal's agent, as an officer of a
 * brokerage is when they start one (the database accepts an assigned managed
 * officer there, app.deals_agent_guard).
 */
export async function deskStartDeal(ctx: Ctx, input: StartDealInput) {
  return throughDesk(ctx, 'deal_started', () => startDeal(ctx, input), (done) => ({ type: 'deal', id: done.dealId }))
}

/** "Continue" on the client console's new deal wizard: the workspace's step check, behind the desk's gate. Writes nothing. */
export async function deskCheckNewDealStep(ctx: Ctx, input: CheckNewDealStepInput) {
  await requireDeskClient(ctx)
  return checkNewDealStep(ctx, input)
}

/**
 * "Send link" or "Create link to copy" for a party of the client, from the
 * deal page of the client console. The workspace's own use-case
 * (issuePartyLink: requireWriter, partyFor, dealFor, the brokerage's link
 * lifetime), with the desk's line written in the link's own transaction, so
 * the link, its event and the desk's line stand or fall together. The email
 * goes after the write, as in the workspace, in the client's name. The link
 * is returned once, to the officer who asked.
 */
export async function deskIssuePartyLink(ctx: Ctx, input: IssuePartyLinkInput) {
  const { user, client } = await requireDeskClient(ctx)
  const issued = await issuePartyLinkWithin(ctx, input, () => logDeskAction(ctx, user, client.orgId, 'link_issued', { type: 'party', id: idOf(input.partyId) }))
  return { url: issued.url, expiresAt: issued.expiresAt }
}

/* The identity provider panel ----------------------------------------------- */

/**
 * "Copy the documents from the provider" on a party in the client console.
 * The same use-case as the console (copyProviderDocuments): only for a report
 * whose pack type asks for this party's documents, and only by the client's
 * officer. throughDesk adds the desk's gate (the client's named officer) and
 * the desk's line, which names the party and never the report.
 */
export async function deskCopyProviderDocuments(ctx: Ctx, input: CopyProviderDocumentsInput) {
  /*
   * The copies and their manifests are held and put in storage only once the
   * desk's line is written, in the same write as the copy's events (review of
   * the robustness pass): a refused line leaves no copied document in storage
   * with no event. The provider is still called with no transaction open.
   */
  const held = holdStorageWrites(ctx.gateways.storage)
  const inner: Ctx = { ...ctx, gateways: { ...ctx.gateways, storage: held.storage } }
  return throughDeskAfterProvider(
    ctx,
    'provider_documents_copied',
    (within) =>
      copyProviderDocuments(inner, input, {
        within: async () => {
          await within()
          await held.flush()
        },
      }),
    { type: 'party', id: idOf(input.partyId) },
  )
}

/** "Try the owner link again" on a party in the client console. The console's use-case, through the desk's gate. */
export async function deskRetryOwnerLinks(ctx: Ctx, input: RetryOwnerLinksInput) {
  return throughDeskBeforeProvider(ctx, 'owner_links_retried', (before) => retryOwnerLinks(ctx, input, { before }), { type: 'party', id: idOf(input.partyId) })
}

/**
 * "Open document" on a copy from the provider, in the client console. The
 * read is written to the client's record by providerDocumentForOfficer (an
 * officer-only event) and to the desk's record, which gets the party id only.
 */
export async function deskProviderDocument(ctx: Ctx, input: ProviderDocumentForOfficerInput) {
  return throughDesk(ctx, 'provider_document_read', () => providerDocumentForOfficer(ctx, input), () => ({ type: 'party', id: idOf(input.partyId) }))
}

/**
 * "Export inspection pack" for the client in hand. exportInspectionPack asks
 * for the client's named officer or deputy, builds the pack from the client's
 * records only, and writes its officer-only event and access log row in the
 * client's record. The desk's record gets the pack id, never its contents.
 */
export async function deskExportInspectionPack(ctx: Ctx, input: ExportInspectionPackInput) {
  return throughDeskHoldingFiles(ctx, 'inspection_exported', (inner) => exportInspectionPack(inner, input), (result) => ({ type: 'inspection_pack', id: result.packId }))
}

/** A pack's ZIP or PDF index for the client in hand. The integrity check and the client's access log row are downloadInspectionPack's own. */
export async function deskDownloadInspectionPack(ctx: Ctx, input: InspectionPackDownloadInput) {
  return throughDesk(ctx, 'inspection_downloaded', () => downloadInspectionPack(ctx, input), () => ({ type: 'inspection_pack', id: idOf(input.packId) }))
}

/** "Save draft" of the client's business risk assessment. */
export async function deskSaveBusinessRiskDraft(ctx: Ctx, input: SaveBusinessRiskDraftInput) {
  return throughDesk(ctx, 'business_risk_saved', () => saveBusinessRiskDraft(ctx, input), (result) => ({ type: 'business_risk', id: result.revisionId }))
}

/** "Sign off" the client's business risk assessment. signOffBusinessRisk asks for the named officer. */
export async function deskSignOffBusinessRisk(ctx: Ctx, input: SignOffBusinessRiskInput) {
  return throughDesk(ctx, 'business_risk_signed_off', () => signOffBusinessRisk(ctx, input), () => ({ type: 'business_risk', id: idOf(input.revisionId) }))
}

/**
 * A new version of one of the client's policies, from the policy save route.
 * The route passes a reader for its form: the body (up to 10 MB) is read only
 * once the officer is checked as the client's named officer or deputy.
 */
export async function deskSavePolicyVersion(ctx: Ctx, input: SavePolicyVersionInput | (() => Promise<SavePolicyVersionInput>)) {
  /* The uploaded PDF is held until the desk's line is written (review of the robustness pass): a refused line stores no file. */
  return throughDeskHoldingFiles(ctx, 'policy_saved', async (inner) => savePolicyVersion(inner, typeof input === 'function' ? await input() : input), (result) => ({ type: 'policy', id: result.versionId }))
}

/** "Approve policy" for the client. approvePolicy asks for the named officer. */
export async function deskApprovePolicy(ctx: Ctx, input: ApprovePolicyInput) {
  return throughDesk(ctx, 'policy_approved', () => approvePolicy(ctx, input), () => ({ type: 'policy', id: idOf(input.versionId) }))
}

/** One version of a client's policy PDF. A read, so nothing is logged; it opens only to the named officer, like the rest of the client console. */
export async function deskPolicyDocument(ctx: Ctx, input: PolicyDocumentInput) {
  await requireDeskClient(ctx)
  return policyDocumentForOfficer(ctx, input)
}

/** "Save course" in the client's training register. */
export async function deskSaveCourse(ctx: Ctx, input: SaveCourseInput) {
  return throughDesk(ctx, 'course_saved', () => saveCourse(ctx, input), (result) => ({ type: 'course', id: result.courseId }))
}

/** "Record training" for people at the client. */
export async function deskRecordTrainingCompletion(ctx: Ctx, input: RecordTrainingCompletionInput) {
  return throughDesk(ctx, 'training_recorded', () => recordTrainingCompletion(ctx, input), () => ({ type: 'course', id: idOf(input.courseId) }))
}

/* The desk's view of its clients ------------------------------------------- */

export type DeskTargetView = DeskServiceTargetView | { state: 'set'; openItemBusinessDays: number; outside: null; met: null }

export interface DeskClientService {
  orgId: string
  name: string
  namedAsOfficer: boolean
  /** The client's first sector pack, for its colour on the desk (sector pass). Null when it has none. */
  packId: string | null
  /** The queue counts open to the named officer. Null for an officer who only assists: the queue stays closed to them. */
  open: number | null
  overdue: number | null
  urgent: number | null
  notConfirmed: number | null
  lastActivityAt: string | null
  target: DeskTargetView
}

/** One client's service, as this officer may see it. */
async function serviceFor(ctx: Ctx, user: UserActor, org: { id: string; name: string; sectorPackIds: readonly string[] }, namedAsOfficer: boolean): Promise<DeskClientService> {
  const clientOrgId = org.id
  const name = org.name
  const packId = org.sectorPackIds[0] ?? null
  const clientCtx: Ctx = { ...ctx, orgId: clientOrgId }
  const activity = await lastActivityAt(clientCtx, namedAsOfficer)
  if (namedAsOfficer) {
    const summary = summarise(ctx, clientOrgId, await queueForOfficer(clientCtx), activity)
    return { orgId: clientOrgId, name, namedAsOfficer, packId, open: summary.open, overdue: summary.overdue, urgent: summary.urgent, notConfirmed: summary.notConfirmed, lastActivityAt: summary.lastActivityAt, target: summary.target }
  }
  const empty = deskServiceSummary({ items: [], activity, target: deskServiceTargetFor(clientOrgId), today: today(ctx) })
  const target: DeskTargetView = empty.target.state === 'set' ? { state: 'set', openItemBusinessDays: empty.target.openItemBusinessDays, outside: null, met: null } : empty.target
  return { orgId: clientOrgId, name, namedAsOfficer, packId, open: null, overdue: null, urgent: null, notConfirmed: null, lastActivityAt: empty.lastActivityAt, target }
}

/** Every client this officer is assigned to, with its service at a glance. Clients they only assist at show no queue counts. */
export async function deskServiceView(ctx: Ctx): Promise<DeskClientService[]> {
  const user = requireDeskOfficer(ctx)
  if (ctx.orgId !== user.orgId) throw notPermitted()
  const assignments = await ctx.store.managedAssignments.list(user.orgId, { userId: user.userId })
  const rows: DeskClientService[] = []
  for (const assignment of assignments) {
    const org = await ctx.store.organisations.get(assignment.clientOrgId)
    if (org === null) continue
    rows.push(await serviceFor(ctx, user, org, assignment.namedAsOfficer))
  }
  /* Named clients first, the most urgent of them first; then the rest by name. */
  return rows.sort((a, b) => Number(b.namedAsOfficer) - Number(a.namedAsOfficer) || (b.urgent ?? 0) - (a.urgent ?? 0) || (b.overdue ?? 0) - (a.overdue ?? 0) || a.name.localeCompare(b.name))
}

export const deskClientServiceInput = z.object({ orgId: z.string().min(1).max(120) })

/** One client's service and the desk's activity there, for the client's page on the desk. */
export async function deskClientService(ctx: Ctx, input: z.input<typeof deskClientServiceInput>): Promise<{ service: DeskClientService; activity: DeskActivity[] }> {
  const user = requireDeskOfficer(ctx)
  const data = parse(deskClientServiceInput, input)
  if (ctx.orgId !== user.orgId) throw notPermitted()
  const assignment = await assignmentFor(ctx, user, data.orgId)
  if (assignment === null) throw notFound()
  const org = await ctx.store.organisations.get(data.orgId)
  if (org === null) throw notFound()
  return { service: await serviceFor(ctx, user, org, assignment.namedAsOfficer), activity: await activityFor(ctx, user, org.id, assignment.namedAsOfficer) }
}

/** Ordering shared with the cross-client queue: by deadline, with items whose deadline is not confirmed after every dated one. */
export function orderDeskQueue<T extends { clientOrgId: string; item: QueueItem }>(rows: readonly T[]): T[] {
  return orderDeskItems(rows.map((row) => ({ row, deadline: row.item.deadline, since: row.item.since, key: `${row.clientOrgId}:${row.item.id}` }))).map((entry) => entry.row)
}

