/**
 * One set of console screens, two ways in.
 *
 * The compliance console (/console) and the managed service desk's client
 * console (/desk/console) show the same screens. Each screen in
 * `src/components/console/screens` takes a ConsoleScope: the context the page
 * already gated, the base path its links start from, the banner to show at
 * the top (the desk's client banner, nothing on the console), and the server
 * actions its forms post to. The console passes its own actions; the desk
 * passes actions that run in the client in the session and go through the
 * desk's use-cases, so the work is checked against the named officer and
 * written to the desk's record as well.
 *
 * A screen never chooses its surface, never reads the session and never
 * builds a context. Its page does that, and passes the scope in. A record
 * screen reads its record and returns null (the page answers notFound()) or
 * a render function (the page renders it under RecordSuspense).
 */
import type { ReactNode } from 'react'
import type { ActionResult } from '@/server/action-result'
import type { ApprovePolicyInput, Ctx, ExportInspectionPackInput, SaveBusinessRiskDraftInput } from '@/server/usecases'
import type { SendLinkWords } from '@/components/workspace/SendLinkPanel'
import type { FormValues } from './OfficerForm'
import type { ConsoleSector } from '@/config/console-sector'

type Result = Promise<ActionResult<unknown>>

export interface ConsoleActions {
  recordDecision: (dealId: string, values: FormValues) => Result
  recordMatchDecision: (partyId: string, listEntryReference: string, dealId: string | null, listEntryHash: string, values: FormValues) => Result
  /** "Raise a report": the subject is `deal:<id>` or `party:<id>` in the form's values. */
  raiseReport: (values: FormValues) => Result
  /** "Raise a report" on a decision or party page: the subject is the page's own record, bound in. */
  raiseReportAbout: (subjectType: 'deal' | 'party', subjectId: string, values: FormValues) => Result
  markReportReady: (reportId: string, values: FormValues) => Result
  markReportFiled: (reportId: string, values: FormValues) => Result
  verifySourceOfFunds: (sourceOfFundsId: string, values: FormValues) => Result
  recordEnhancedCheck: (partyId: string, values: FormValues) => Result
  /** "Save the group": a trust's beneficiaries recorded as a group, officer-only (trusts on every surface pass). Optional: a surface without it shows no form. */
  recordBeneficiaryClass?: (partyId: string, values: FormValues) => Result
  /** Countries pass: set or correct a party's countries, officer or deputy only. */
  recordPartyCountry?: (partyId: string, values: FormValues) => Result
  recordSourceOfWealth: (partyId: string, dealId: string | null, values: FormValues) => Result
  assessPartyRisk: (partyId: string, dealId: string | null, values: FormValues) => Result
  issueBuyerFile: (dealId: string, partyId: string, values: FormValues) => Result
  shareBuyerFile: (fileId: string, partyId: string, values: FormValues) => Result
  withdrawShare: (shareId: string, partyId: string, values: FormValues) => Result
  /** Legal holds on a record. Optional: a surface without them shows the retention panel read-only. */
  placeLegalHold?: (subjectType: 'deal' | 'party', subjectId: string, values: FormValues) => Result
  releaseLegalHold?: (subjectType: 'deal' | 'party', subjectId: string, holdId: string, values: FormValues) => Result
  /** The identity provider panel's actions. Optional: a surface without them shows the panel read-only. The console and the desk both have them. */
  copyProviderDocuments?: (partyId: string, values: FormValues) => Result
  retryOwnerLinks?: (partyId: string, values: FormValues) => Result
  /**
   * "Send link" or "Create link to copy" for a party, or an owner beneath one,
   * on a deal (brief 5 and 7.2). The console's runs the workspace's
   * issuePartyLink; the desk's runs deskIssuePartyLink (the same use-case
   * after the desk's named officer gate). Optional: a surface without it shows
   * no link panel.
   */
  sendLink?: (dealId: string, partyId: string, email: string | null) => Promise<ActionResult<{ url: string; expiresAt: string }>>
  screenReusedParty: (partyId: string, values: FormValues) => Result
  assessReusedParty: (partyId: string, dealId: string | null, values: FormValues) => Result
  rescreen: (values: FormValues) => Result
  exportInspectionPack: (input: ExportInspectionPackInput) => Promise<ActionResult<{ packId: string }>>
  saveBraDraft: (input: SaveBusinessRiskDraftInput) => Promise<ActionResult<{ revisionId: string; version: number; saved: boolean }>>
  signOffBra: (revisionId: string, values: FormValues) => Result
  approvePolicy: (topicId: ApprovePolicyInput['topicId'], versionId: string, values: FormValues) => Result
  saveCourse: (courseId: string | null, values: FormValues) => Result
  recordTraining: (courseId: string, values: FormValues) => Result
}

/** The console's lists. On the desk only some exist; a back link to a missing one goes to the client console's home. */
export type ConsoleList = 'queue' | 'matches' | 'parties' | 'decisions' | 'reports' | 'monitoring' | 'inspection' | 'risk' | 'policies' | 'training' | 'audit' | 'reused'

export interface ConsoleScope {
  ctx: Ctx
  surface: 'console' | 'desk'
  /**
   * The organisation's sector (sector pass): its kind, pack and colour token.
   * A screen reads its nouns through sectorNouns(scope) and colours "Our
   * record" with `colour`. On the desk it is the client's.
   */
  sector: ConsoleSector
  /** '/console' or '/desk/console'. Every link a screen makes starts here. */
  base: string
  /** Shown at the top of every screen: the desk's client banner. Null on the console. */
  banner: ReactNode
  /** The lists this surface has. */
  lists: readonly ConsoleList[]
  /** Where a back link to a list this surface lacks goes instead, with its words. */
  home: { href: string; label: string }
  actions: ConsoleActions
  /** The words of the link panel on a deal's party cards and their owners, when the surface has `actions.sendLink`. */
  linkWords?: { words: SendLinkWords; title: string; resendTitle: string; description: string }
}

/** A link into the console, under the scope's base. `path` starts with a slash. */
export function consoleHref(scope: Pick<ConsoleScope, 'base'>, path: string): string {
  return `${scope.base}${path}`
}

/** The back link to a list: the list when this surface has it, otherwise the console's home. */
export function backTo(scope: ConsoleScope, list: ConsoleList, label: string): { href: string; label: string } {
  return scope.lists.includes(list) ? { href: `${scope.base}/${list}`, label } : scope.home
}
