import {
  matchCallStanding,
  braRevisions,
  braSignOffs,
  braState,
  buildInspectionPack,
  buildManifest,
  completionRecords,
  courseRecords,
  currentCourses,
  INSPECTION_PROGRAMME_RECORDS,
  policyApprovals,
  policyRegister,
  policyVersions,
  programmeRecordsHeld,
  INSPECTION_INDEX_ENTRY,
  INSPECTION_PACK_KIND,
  INSPECTION_PACK_ZIP_KIND,
  INSPECTION_SOURCES,
  INSPECTION_ZIP_ENTRY,
  inspectionJson,
  isEmergencyRead,
  inspectionPeriodProblems,
  officerApprovalState,
  partyTree,
  programmeRecordsNotHeld,
  renderInspectionIndexPdf,
  rootOfParty,
  selectInspectionDeals,
  sha256Hex,
  verifyInspectionZip,
  verifyManifest,
  withinPeriod,
  type DealRow,
  type EventRecord,
  type IssuedFileRow,
  type InspectionPeriod,
  type InspectionProgrammeRecordId,
  type InspectionTone,
  type PolicyStatus,
  type ReportRow,
  type ReviewState,
  type StoredProgrammeRecord,
  type SectorPack,
  type ZipEntry,
  latestOf,
} from '@identlayer/core'
import { LOGO_LOCKUP_HEIGHT, LOGO_LOCKUP_MARK, LOGO_LOCKUP_WIDTH, LOGO_LOCKUP_WORD } from '@identlayer/ui/logo-paths'
import { z } from 'zod'
import { formatAmount, formatDate, formatDateTime, formatNumber } from '../../i18n/format'
import common from '../../messages/en/common.json'
import words from '../../messages/en/inspection.json'
import programmeWords from '../../messages/en/programme.json'
import { demoDisplayName } from '../personas'
import { emit, notFound, packFor, parse, requireNamedOfficer, storeCaller, today, UseCaseError, type Ctx, type UserActor } from './_ctx'
import { listLabel, reportDeadline, requireOfficerView, type DeadlineView, type ListLabel } from './_console'
import { callStandingOf, identityFailed, identityPassed, matchesFor } from './_facts'
import { readProgramme } from './_programme'

/**
 * The inspection pack (brief, sections 8 and 15; milestone M7).
 *
 * The named officer or deputy chooses a period and a scope, and the product
 * assembles what an inspector asks for into a ZIP: one JSON file per deal
 * file and customer, the report log, the event chain with its check, the
 * access log, the lists used, a list of the programme records identlayer does
 * not hold, an index (`index.json` for the screen, `index.pdf` to print) and
 * `manifest.json` with every entry's SHA-256 and the root hash. Rules and the
 * archive format are in @identlayer/core (platform/inspection.ts).
 *
 * Report material is officer material, so only the named officer or deputy
 * may export, preview or download a pack. Every export and download is an
 * officer-only event and a row in the access log. Nobody else can learn that
 * a pack exists: the masked store hides its rows (core hideInspectionPacks).
 */

const INDEX_JSON = 'index.json'
const fill = (template: string, values: Record<string, string>): string => template.replace(/\{(\w+)\}/g, (match, key: string) => values[key] ?? match)

/* The index: what the pack holds, in data. The PDF and the screen both read it. -------- */

export type InspectionIdentity = 'passed' | 'failed' | 'pending' | 'not_started'
export type InspectionRating = 'low' | 'medium' | 'high'
export type InspectionDecisionKind = 'proceed' | 'proceed_after_enhanced_checks' | 'decline' | 'exit_relationship' | 'hold'
export type InspectionCite = { kind: 'requirement'; id: string } | { kind: 'not_confirmed'; openQuestion: number | null }

export interface InspectionPartyIndex {
  partyId: string
  name: string
  side: 'buyer' | 'seller'
  kind: 'individual' | 'company' | 'legal_arrangement'
  identity: InspectionIdentity
  /** People and entities recorded beneath a company. */
  owners: number
  ownersVerified: number
  funds: { declared: number; verified: number; documents: number; documentsNotIncluded: number }
  screenings: number
  possibleMatches: number
  matchCalls: number
  /**
   * Calls whose list entry changed after them, so each needs a new call
   * (calls pass: callStandingOf in _facts.ts, as the console reads it). The
   * earlier calls stay in the pack; what they count for is question 270.
   */
  matchCallsNeedingNewCall: number
  rating: InspectionRating | null
  /** The latest assessment's reasons, each with what it cites. */
  factors: Array<{ reason: string; cite: InspectionCite | null }>
  enhancedChecks: number
  /** The file in the pack that holds everything about this customer. */
  path: string
}

export interface InspectionDecisionIndex {
  subject: 'deal' | 'party'
  subjectName: string | null
  decision: InspectionDecisionKind
  reason: string
  officer: string | null
  at: string
}

export interface InspectionDealIndex {
  dealId: string
  community: string | null
  unit: string | null
  reference: string | null
  priceAed: number | null
  status: string
  agent: string | null
  payments: number
  cashAed: number
  parties: InspectionPartyIndex[]
  decisions: InspectionDecisionIndex[]
  path: string
}

export interface InspectionReportIndex {
  reportId: string
  type: string
  typeName: string
  status: 'draft' | 'ready' | 'filed'
  deal: { community: string | null; unit: string | null } | null
  partyName: string | null
  goamlReference: string | null
  filedBy: string | null
  filedAt: string | null
  createdAt: string
  deadline: DeadlineView
}

/** The compliance programme (milestone M8) as the pack holds it. Null for a record identlayer does not hold: it is then listed in notHeld. */
export interface InspectionProgrammeIndex {
  businessRiskAssessment: {
    requirementIds: string[]
    /** The latest signed version, as at export. */
    current: { version: number; signedBy: string | null; signedAt: string; reviewDue: string; overall: InspectionRating | null; seniorManagement: boolean } | null
    /** A version being drafted after the latest sign-off, if any. */
    draftVersion: number | null
    versions: number
    review: ReviewState
    path: string
  } | null
  policies: {
    requirementIds: string[]
    topics: Array<{ topicId: string; title: string | null; status: PolicyStatus; approvedVersion: number | null; approvedBy: string | null; approvedAt: string | null; reviewDue: string | null }>
    documents: number
    documentsNotIncluded: number
    path: string
  } | null
  training: { requirementIds: string[]; courses: number; completions: number; path: string } | null
}

export interface InspectionIndex {
  version: 1
  organisation: {
    name: string
    tradeLicenceNumber: string | null
    licensingAuthority: string | null
    jurisdictionKind: string | null
    goamlOrgReference: string | null
    sectorPack: { id: string; version: string }
  }
  period: InspectionPeriod
  scope: { kind: 'all' } | { kind: 'selected'; deals: number; parties: number }
  exportedAt: string
  exportedBy: { name: string | null; role: 'officer' | 'deputy_officer' }
  officerApproval: {
    status: string
    officer: string | null
    supervisorReference: string | null
    outsourced: boolean
    approvedAt: string | null
    submissions: number
    requirementIds: string[]
  }
  deals: InspectionDealIndex[]
  reports: InspectionReportIndex[]
  chain: { ok: boolean; events: number; inPack: number; firstBrokenSeq: number | null; head: { seq: number; hash: string } | null }
  /** Rows in record/access-log.json: reads of issued files and reads under emergency access. */
  accessLog: number
  /** Of those, the reads made under emergency access. Absent in packs exported before 10 December 2026. */
  emergencyReads?: number
  lists: Array<{ listId: string; label: ListLabel; versionHashes: string[]; screenings: number }>
  programme: InspectionProgrammeIndex
  notHeld: Array<{ id: InspectionProgrammeRecordId; requirementIds: string[] }>
  recordRequirementIds: string[]
}

const NO_PROGRAMME: InspectionProgrammeIndex = { businessRiskAssessment: null, policies: null, training: null }

/* Who may */

/**
 * The owner of the brokerage in hand (brief 5: "Export the inspection pack":
 * officer and deputy Yes, owner Yes). Exporting records no judgement, so the
 * owner needs neither to be named nor the officer approval on record; their
 * export, preview and download are written to the access log and the event
 * chain with them as the actor, as an officer's are. The database lets the
 * owner insert the pack and its ZIP (files_insert,
 * 20261210270000_owner_inspection_pack.sql).
 */
function ownerHere(ctx: Ctx, user: UserActor): boolean {
  return user.role === 'owner' && user.orgType === 'brokerage' && user.orgId === ctx.orgId
}

/** The named officer or deputy of the organisation in hand, or its owner: the only people who export, preview or download a pack. */
async function requirePackOfficer(ctx: Ctx): Promise<UserActor> {
  const user = await requireOfficerView(ctx)
  if (ownerHere(ctx, user)) return user
  return requireNamedOfficer(ctx)
}

/** Whether the person may export here, and if not, why, in a word a screen can show. Never throws. */
async function exportAccess(ctx: Ctx): Promise<{ canExport: boolean; reason: 'not_named_officer' | 'officer_not_approved' | null }> {
  try {
    if (ctx.caller.kind === 'user' && ownerHere(ctx, ctx.caller)) return { canExport: true, reason: null }
    await requireNamedOfficer(ctx)
    return { canExport: true, reason: null }
  } catch (error) {
    if (error instanceof UseCaseError && error.code === 'blocked') return { canExport: false, reason: 'officer_not_approved' }
    return { canExport: false, reason: 'not_named_officer' }
  }
}

/* Gathering ------------------------------------------------------------------- */

function ratingOf(value: string | null | undefined): InspectionRating | null {
  return value === 'low' || value === 'medium' || value === 'high' ? value : null
}

function citeOf(value: unknown): InspectionCite | null {
  if (typeof value !== 'object' || value === null) return null
  const source = value as Record<string, unknown>
  if (source['kind'] === 'unconfirmed') return { kind: 'not_confirmed', openQuestion: typeof source['openQuestion'] === 'number' ? source['openQuestion'] : null }
  if (typeof source['requirementId'] === 'string') return { kind: 'requirement', id: source['requirementId'] }
  return null
}

const byTime = <T extends { createdAt: string }>(rows: readonly T[]): T[] => [...rows].sort((a, b) => (a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : 0))
const name = (userId: string | null): string | null => (userId === null ? null : demoDisplayName(userId))

/** `uploads/<org>/<party>/<sha256>.<ext>`: the only form an uploaded document is stored in. */
const UPLOAD_PATH = /^uploads\/[^/]+\/[^/]+\/([0-9a-f]{64})\.(pdf|jpg|jpeg|png)$/

interface Gathered {
  evidence: ZipEntry[]
  index: InspectionIndex
}

async function gather(ctx: Ctx, officer: UserActor, period: InspectionPeriod, scope: { kind: 'all' } | { kind: 'selected'; dealIds: string[]; partyIds: string[] }): Promise<Gathered> {
  const pack = await packFor(ctx)
  const org = await ctx.store.organisations.get(ctx.orgId)
  if (org === null) throw notFound()
  const caller = storeCaller(ctx)
  const [deals, dealParties, partyLinks, parties, events, chain] = await Promise.all([
    ctx.store.deals.list(ctx.orgId),
    ctx.store.dealParties.list(ctx.orgId),
    ctx.store.partyLinks.list(ctx.orgId),
    ctx.store.parties.list(ctx.orgId),
    ctx.store.events.list(caller, ctx.orgId) as Promise<EventRecord[]>,
    ctx.store.events.verify(ctx.orgId),
  ])
  const partyById = new Map(parties.map((party) => [party.id, party]))
  const selection = selectInspectionDeals({ deals, dealParties, partyLinks, activity: events.map((event) => ({ subjectId: event.subjectId, at: event.at })) }, scope, period)

  const evidence: ZipEntry[] = []
  const included = new Set<string>()
  const lists = new Map<string, { versionHashes: Set<string>; screenings: number }>()
  const dealIndex: InspectionDealIndex[] = []
  const allDecisions = await ctx.store.decisions.list(ctx.orgId)

  for (const chosen of selection) {
    const deal = deals.find((row) => row.id === chosen.dealId) as DealRow
    included.add(deal.id)
    const dealPath = `deals/${deal.id}`
    const payments = byTime(await ctx.store.payments.list(ctx.orgId, { dealId: deal.id }))
    const partyIndex: InspectionPartyIndex[] = []
    const treeIds = new Set<string>()

    for (const rootId of chosen.partyIds) {
      const root = partyById.get(rootId)
      const side = dealParties.find((row) => row.dealId === deal.id && row.partyId === rootId)?.side
      if (root === undefined || side === undefined) continue
      const tree = partyTree(partyLinks, rootId)
      const people = []
      let documents = 0
      let documentsNotIncluded = 0
      let possibleMatches = 0
      let matchCalls = 0
      let matchCallsNeedingNewCall = 0
      let screeningCount = 0
      let ownersVerified = 0
      for (const partyId of tree) {
        const party = partyById.get(partyId)
        if (party === undefined) continue
        treeIds.add(partyId)
        included.add(partyId)
        const verifications = byTime(await ctx.store.verifications.list(ctx.orgId, { partyId }))
        const screenings = byTime(await ctx.store.screenings.list(ctx.orgId, { partyId }))
        const matchDecisions = byTime(await ctx.store.matchDecisions.list(ctx.orgId, { partyId }))
        const assessments = byTime(await ctx.store.riskAssessments.list(ctx.orgId, { subjectId: partyId }))
        const enhanced = byTime(await ctx.store.enhancedChecks.list(ctx.orgId, { subjectId: partyId }))
        const funds = byTime(await ctx.store.sourceOfFunds.list(ctx.orgId, { partyId }))
        const identity: InspectionIdentity = identityPassed(verifications) ? 'passed' : identityFailed(verifications) ? 'failed' : verifications.length > 0 ? 'pending' : 'not_started'
        if (partyId !== rootId && identity === 'passed') ownersVerified += 1
        screeningCount += screenings.length
        possibleMatches += screenings.reduce((sum, row) => sum + row.matches.length, 0)
        matchCalls += matchDecisions.length
        /* Calls pass: each call's standing against the entry the party's latest screening holds, the console's reading (callStandingOf). */
        /* Review of the leftovers pass: each call row is read with its own screening's list version against the current one, so a call that kept no entry hash on a list that moved on is marked as the count reads it (question 302). */
        const currentEntry = new Map<string, { listEntryHash: string; listVersionHash: string | null }>()
        const versionOfScreening = new Map(screenings.map((row) => [row.id, row.listVersionHash]))
        for (const open of await matchesFor(ctx, [partyId])) {
          currentEntry.set(open.match.listEntryRef, { listEntryHash: open.match.listEntryHash, listVersionHash: versionOfScreening.get(open.screeningId) ?? open.match.listVersionHash })
          if ((await callStandingOf(ctx, open)).state === 'needs_new_call') matchCallsNeedingNewCall += 1
        }
        for (const screening of screenings) {
          const list = lists.get(screening.listId) ?? { versionHashes: new Set<string>(), screenings: 0 }
          list.versionHashes.add(screening.listVersionHash)
          list.screenings += 1
          lists.set(screening.listId, list)
        }
        const fundRows = []
        for (const row of funds) {
          const docs = []
          for (const path of row.documentPaths) {
            const match = UPLOAD_PATH.exec(path)
            const bytes = match ? await ctx.gateways.storage.get(path) : null
            /* The hash is the file's name. A document whose bytes no longer give that hash is recorded as such and not copied. */
            if (match && bytes !== null && sha256Hex(bytes) === match[1]) {
              const inPack = `${dealPath}/documents/${match[1]}.${match[2]}`
              if (!evidence.some((entry) => entry.path === inPack)) evidence.push({ path: inPack, bytes })
              docs.push({ sha256: match[1], state: 'included', path: inPack })
              documents += 1
            } else {
              docs.push({ sha256: match?.[1] ?? null, state: bytes === null ? 'missing' : 'does_not_match_its_hash', path: null })
              documentsNotIncluded += 1
            }
          }
          fundRows.push({
            id: row.id,
            kind: row.kind,
            sourceType: row.sourceType,
            amountAed: row.amountAed ?? null,
            description: row.description,
            documents: docs,
            verifiedBy: name(row.verifiedBy),
            verifiedByUserId: row.verifiedBy,
            verifiedAt: row.verifiedAt,
            recordedAt: row.createdAt,
          })
        }
        people.push({
          partyId,
          name: party.displayName,
          kind: party.kind,
          role: partyId === rootId ? side : 'owner',
          residenceCountry: party.residenceCountry,
          nationalityCountry: party.nationalityCountry,
          status: party.status,
          identity: {
            result: identity,
            checks: verifications.map((row) => ({ provider: row.provider, simulated: row.provider === 'simulator', level: row.level, status: row.status, reviewAnswer: row.reviewAnswer, resultHash: row.resultHash, at: row.createdAt })),
          },
          ownership: partyLinks
            .filter((link) => link.parentPartyId === partyId)
            .map((link) => ({ holderPartyId: link.childPartyId, holder: partyById.get(link.childPartyId)?.displayName ?? null, role: link.role, ownershipPercent: link.ownershipPercent, controlBasis: link.controlBasis, isNominee: link.isNominee })),
          sourceOfFunds: fundRows,
          screening: screenings.map((row) => ({ listId: row.listId, list: listLabel(pack, row.listId), listVersionHash: row.listVersionHash, result: row.result, possibleMatches: row.matches, at: row.createdAt })),
          matchDecisions: matchDecisions.map((row) => {
            const current = currentEntry.get(row.listEntryReference)
            const standing = current === undefined ? null : matchCallStanding({ listEntryHash: row.listEntryHash, listVersionHash: row.screeningId === null ? null : (versionOfScreening.get(row.screeningId) ?? null) }, current).state
            return { listEntryReference: row.listEntryReference, listEntryHash: row.listEntryHash, decision: row.decision, reason: row.reason, officer: name(row.decidedBy), officerUserId: row.decidedBy, at: row.decidedAt, entryChangedSince: standing === 'needs_new_call' }
          }),
          riskAssessments: assessments.map((row) => ({
            rating: row.rating,
            score: row.score,
            engineVersion: row.engineVersion,
            packVersion: row.packVersion,
            at: row.createdAt,
            factors: row.factors.map((factor) => ({ factorId: factor['factorId'] ?? null, weight: factor.weight, reason: factor.reason, cites: citeOf(factor['source']), evidenceEventHash: factor.evidenceEventId })),
          })),
          enhancedChecks: enhanced.map((row) => ({ measure: row.measure, finding: row.finding, recordedBy: name(row.recordedBy), recordedByUserId: row.recordedBy, at: row.createdAt })),
        })
      }
      const latest = latestOf(await ctx.store.riskAssessments.list(ctx.orgId, { subjectId: rootId }))
      const rootFunds = await ctx.store.sourceOfFunds.list(ctx.orgId, { partyId: rootId })
      const path = `${dealPath}/parties/${rootId}.json`
      evidence.push({ path, bytes: inspectionJson({ dealId: deal.id, customer: rootId, side, parties: people }) })
      partyIndex.push({
        partyId: rootId,
        name: root.displayName,
        side,
        kind: root.kind,
        identity: (people[0]?.identity.result ?? 'not_started') as InspectionIdentity,
        owners: tree.length - 1,
        ownersVerified,
        funds: { declared: rootFunds.length, verified: rootFunds.filter((row) => row.verifiedAt !== null).length, documents, documentsNotIncluded },
        screenings: screeningCount,
        possibleMatches,
        matchCalls,
        matchCallsNeedingNewCall,
        rating: ratingOf(latest?.rating),
        factors: (latest?.factors ?? []).slice(0, 3).map((factor) => ({ reason: factor.reason, cite: citeOf(factor['source']) })),
        enhancedChecks: (await ctx.store.enhancedChecks.list(ctx.orgId, { subjectId: rootId })).length,
        path,
      })
    }

    const decisions = byTime(allDecisions.filter((row) => (row.subjectType === 'deal' && row.subjectId === deal.id) || (row.subjectType === 'party' && treeIds.has(row.subjectId))))
    const decisionIndex = decisions.map((row) => ({
      subject: row.subjectType,
      subjectName: row.subjectType === 'party' ? (partyById.get(row.subjectId)?.displayName ?? null) : null,
      decision: row.decision,
      reason: row.reason,
      officer: name(row.officerUserId),
      at: row.createdAt,
    }))
    evidence.push({
      path: `${dealPath}/deal.json`,
      bytes: inspectionJson({
        dealId: deal.id,
        sector: deal.sector,
        type: deal.type,
        emirate: deal.emirate,
        community: deal.community,
        unit: deal.unit,
        permitOrTitleReference: deal.permitOrTitleReference,
        tenure: deal.tenure,
        priceAed: deal.priceAed,
        status: deal.status,
        agent: name(deal.agentUserId),
        agentUserId: deal.agentUserId,
        openedAt: deal.createdAt,
        parties: partyIndex.map((party) => ({ partyId: party.partyId, side: party.side, file: party.path })),
        payments: payments.map((row) => ({
          method: row.method,
          amountAed: row.amountAed,
          paidOn: row.paidOn,
          payer: row.payerPartyId === null ? null : (partyById.get(row.payerPartyId)?.displayName ?? null),
          thirdPartyPayer: row.thirdPartyPayer,
          virtualAssetConversion: row.virtualAssetConversion,
          anonymityEnhanced: row.anonymityEnhanced,
          recordedAt: row.createdAt,
        })),
        decisions: decisions.map((row) => ({ subjectType: row.subjectType, subjectId: row.subjectId, decision: row.decision, reason: row.reason, officer: name(row.officerUserId), officerUserId: row.officerUserId, at: row.createdAt })),
      }),
    })
    dealIndex.push({
      dealId: deal.id,
      community: deal.community,
      unit: deal.unit,
      reference: deal.permitOrTitleReference,
      priceAed: deal.priceAed,
      status: deal.status,
      agent: name(deal.agentUserId),
      payments: payments.length,
      cashAed: payments.filter((row) => row.method === 'cash').reduce((sum, row) => sum + row.amountAed, 0),
      parties: partyIndex,
      decisions: decisionIndex,
      path: `${dealPath}/deal.json`,
    })
  }

  /* Reports: those about a deal or a customer in the pack, and with every deal in scope, any opened or filed in the period. */
  const reports = byTime(await ctx.store.reports.list(caller, ctx.orgId)).filter(
    (report) =>
      (report.dealId !== null && included.has(report.dealId)) ||
      (report.partyId !== null && included.has(report.partyId)) ||
      (scope.kind === 'all' && (withinPeriod(report.createdAt, period) || (report.filedAt !== null && withinPeriod(report.filedAt, period)))),
  )
  const filings = await ctx.store.reportFilings.list(caller, ctx.orgId)
  for (const report of reports) included.add(report.id)
  evidence.push({ path: 'reports/reports.json', bytes: inspectionJson(reports.map((report) => reportRecord(report, pack, filings.filter((row) => row.reportId === report.id), today(ctx)))) })
  const reportIndex = reports.map((report): InspectionReportIndex => {
    const deal = report.dealId === null ? null : (deals.find((row) => row.id === report.dealId) ?? null)
    return {
      reportId: report.id,
      type: report.type,
      typeName: pack.reportTypes.find((item) => item.code === report.type)?.name ?? report.type,
      status: report.status,
      deal: deal === null ? null : { community: deal.community, unit: deal.unit },
      partyName: report.partyId === null ? null : (partyById.get(report.partyId)?.displayName ?? null),
      goamlReference: report.goamlReference,
      filedBy: name(report.filedBy),
      filedAt: report.filedAt,
      createdAt: report.createdAt,
      deadline: reportDeadline(report, pack, today(ctx)),
    }
  })

  /* The officer's appointment and approval. */
  const approvals = byTime(await ctx.store.officerApprovals.list(ctx.orgId))
  const approval = officerApprovalState(approvals)
  evidence.push({
    path: 'organisation/officer-approval.json',
    bytes: inspectionJson({
      requirementIds: INSPECTION_SOURCES.officerApproval,
      rule: pack.complianceOfficer ? { id: `${pack.id}.compliance_officer`, text: pack.complianceOfficer.text } : null,
      state: { status: approval.status, officer: name(approval.officerUserId), officerUserId: approval.officerUserId, supervisorReference: approval.supervisorReference, outsourced: approval.outsourced, approvedAt: approval.approvedAt },
      submissions: approvals.map((row) => ({ officer: name(row.userId), officerUserId: row.userId, kind: row.kind, outsourced: row.outsourced, supervisorReference: row.moetApprovalReference, documentPath: row.documentPath, approvedAt: row.approvedAt, recordedAt: row.createdAt })),
    }),
  })
  evidence.push({
    path: 'organisation/organisation.json',
    bytes: inspectionJson({
      name: org.name,
      type: org.type,
      tradeLicenceNumber: org.tradeLicenceNumber,
      licensingAuthority: org.licensingAuthority,
      jurisdictionKind: org.jurisdictionKind,
      goamlOrgReference: org.goamlOrgReference,
      sectorPack: { id: pack.id, version: pack.version, effectiveDate: pack.effectiveDate },
    }),
  })

  /* The event chain: every event of the period in scope, with the check of the whole chain and its head at export. */
  const orgSubjects = new Set(['organisation', 'officer_approval', 'membership', 'managed_assignment', 'inspection_pack'])
  const eventsInPack = events.filter((event) => withinPeriod(event.at, period) && (scope.kind === 'all' || included.has(event.subjectId) || orgSubjects.has(event.subjectType)))
  const last = events.at(-1)
  const firstBrokenSeq = chain.firstBrokenIndex === null ? null : (events[chain.firstBrokenIndex]?.seq ?? chain.firstBrokenIndex + 1)
  evidence.push({
    path: 'record/events.json',
    bytes: inspectionJson({
      check: { ok: chain.ok, reason: chain.reason, firstBrokenSeq, events: events.length, checkedAt: ctx.now.toISOString() },
      head: last ? { seq: last.seq, hash: last.hash } : null,
      events: eventsInPack.map((event) => ({ seq: event.seq, at: event.at, kind: event.kind, subjectType: event.subjectType, subjectId: event.subjectId, actor: event.actor, actorName: event.actor.includes(':') ? null : name(event.actor), summary: event.summary, officerOnly: event.officerOnly, payloadHash: event.payloadHash, prevHash: event.prevHash, hash: event.hash })),
    }),
  })

  /*
   * The access log: every read of an issued file, and every read made under
   * emergency access (brief, section 5), in one list by time, each row saying
   * which it is. An emergency read names what was read by kind and id only
   * (a report list, one report, the event chain), with the grant it was made
   * under: its holder, reason, start and end. Never a report's type, state,
   * grounds or payload. The pack is opened only by the organisation's named
   * officer or deputy (and the desk's named officer for a client), who see
   * these reads on the audit page already; nobody else can open it.
   */
  const files = await ctx.store.files.list(ctx.orgId)
  const fileById = new Map(files.map((file) => [file.id, file]))
  const logRows = await ctx.store.accessLog.list(ctx.orgId)
  const fileRows = logRows.flatMap((row) => (row.fileId === null ? [] : [{ ...row, fileId: row.fileId, createdAt: row.at }]))
  const access = byTime(fileRows).filter((row) => {
    if (!withinPeriod(row.at, period)) return false
    if (scope.kind === 'all') return true
    const file = fileById.get(row.fileId)
    return file !== undefined && (included.has(file.subjectId) || included.has(fileById.get(file.subjectId)?.subjectId ?? ''))
  })
  const grants = new Map((await ctx.store.emergencyAccess.list(ctx.orgId)).map((grant) => [grant.id, grant]))
  const emergencyReads = byTime(logRows.filter(isEmergencyRead).map((row) => ({ ...row, createdAt: row.at }))).filter((row) => {
    if (!withinPeriod(row.at, period)) return false
    if (scope.kind === 'all') return true
    /* A read of a whole list or of the organisation touched the selected records too; a read of one row, only if it is one of them. */
    const subjectId = row.subjectId ?? null
    return subjectId === null || subjectId === ctx.orgId || included.has(subjectId)
  })
  /*
   * Review of the leftovers pass: the platform team's openings of an unclaimed officer approval document
   * (`openUnclaimedOfficerDocument`, migration 20261211281500) are rows of the same access log, naming the stored
   * path and nothing else. They are about the organisation, as its officer approval is
   * (organisation/officer-approval.json), so every pack of the period lists them, whatever its scope.
   */
  const storedReads = byTime(logRows.flatMap((row) => (typeof row.storedPath === 'string' && row.storedPath.length > 0 ? [{ ...row, storedPath: row.storedPath, createdAt: row.at }] : []))).filter((row) => withinPeriod(row.at, period))
  const organisationNames = new Map<string, string | null>()
  for (const row of [...access, ...emergencyReads, ...storedReads]) {
    if (!organisationNames.has(row.viewerOrgId)) organisationNames.set(row.viewerOrgId, (await ctx.system.publicOrganisation(row.viewerOrgId))?.name ?? null)
  }
  const accessLines = [
    ...access.map((row) => ({ kind: 'file_read' as const, fileId: row.fileId, fileKind: fileById.get(row.fileId)?.kind ?? null, fileRootHash: fileById.get(row.fileId)?.rootHash ?? null, viewer: name(row.viewerUserId), viewerUserId: row.viewerUserId, organisation: organisationNames.get(row.viewerOrgId) ?? null, viewerOrgId: row.viewerOrgId, at: row.at })),
    ...emergencyReads.map((row) => {
      const grant = grants.get(row.emergencyAccessId ?? '') ?? null
      return {
        kind: 'emergency_read' as const,
        emergencyAccessId: row.emergencyAccessId ?? null,
        subjectType: row.subjectType ?? null,
        subjectId: row.subjectId ?? null,
        viewer: name(row.viewerUserId),
        viewerUserId: row.viewerUserId,
        organisation: organisationNames.get(row.viewerOrgId) ?? null,
        viewerOrgId: row.viewerOrgId,
        at: row.at,
        grant: grant === null ? null : { holderUserId: grant.platformUserId, reason: grant.reason, grantedAt: grant.grantedAt, expiresAt: grant.expiresAt },
      }
    }),
    ...storedReads.map((row) => ({ kind: 'stored_document_read' as const, storedPath: row.storedPath, viewer: name(row.viewerUserId), viewerUserId: row.viewerUserId, organisation: organisationNames.get(row.viewerOrgId) ?? null, viewerOrgId: row.viewerOrgId, at: row.at })),
  ].sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0))
  evidence.push({ path: 'record/access-log.json', bytes: inspectionJson(accessLines) })

  /* The lists every screening in the pack ran against, by version. */
  const listIndex = [...lists.entries()]
    .sort((a, b) => (a[0] < b[0] ? -1 : 1))
    .map(([listId, value]) => ({ listId, label: listLabel(pack, listId), versionHashes: [...value.versionHashes].sort(), screenings: value.screenings }))
  evidence.push({ path: 'record/lists.json', bytes: inspectionJson(listIndex) })

  /* The compliance programme (M8), where identlayer holds it, and what it does not hold, said plainly. */
  const stored = await readProgramme(ctx)
  const programme = await gatherProgramme(ctx, stored, evidence)
  const notHeld = notHeldFor(stored)
  evidence.push({ path: 'record/not-held.json', bytes: inspectionJson(notHeld.map((record) => ({ record: record.id, heldInIdentlayer: false, requirementIds: record.requirementIds }))) })

  const index: InspectionIndex = {
    version: 1,
    organisation: {
      name: org.name,
      tradeLicenceNumber: org.tradeLicenceNumber,
      licensingAuthority: org.licensingAuthority,
      jurisdictionKind: org.jurisdictionKind,
      goamlOrgReference: org.goamlOrgReference,
      sectorPack: { id: pack.id, version: pack.version },
    },
    period,
    scope: scope.kind === 'all' ? { kind: 'all' } : { kind: 'selected', deals: scope.dealIds.length, parties: scope.partyIds.length },
    exportedAt: ctx.now.toISOString(),
    exportedBy: { name: name(officer.userId), role: officer.role === 'deputy_officer' ? 'deputy_officer' : 'officer' },
    officerApproval: {
      status: approval.status,
      officer: name(approval.officerUserId),
      supervisorReference: approval.supervisorReference,
      outsourced: approval.outsourced,
      approvedAt: approval.approvedAt,
      submissions: approvals.length,
      requirementIds: [...INSPECTION_SOURCES.officerApproval],
    },
    deals: dealIndex,
    reports: reportIndex,
    chain: { ok: chain.ok, events: events.length, inPack: eventsInPack.length, firstBrokenSeq, head: last ? { seq: last.seq, hash: last.hash } : null },
    accessLog: accessLines.length,
    emergencyReads: emergencyReads.length,
    lists: listIndex,
    programme,
    notHeld,
    recordRequirementIds: [...INSPECTION_SOURCES.records],
  }
  evidence.push({ path: INDEX_JSON, bytes: inspectionJson(index) })
  evidence.push({ path: 'pack.json', bytes: inspectionJson({ kind: INSPECTION_PACK_KIND, organisationId: ctx.orgId, period, scope, exportedAt: index.exportedAt, exportedBy: officer.userId, exportedByRole: officer.role }) })
  return { evidence, index }
}

const requirementIdsOf = (id: InspectionProgrammeRecordId): string[] => [...(INSPECTION_PROGRAMME_RECORDS.find((record) => record.id === id)?.requirementIds ?? [])]

function notHeldFor(stored: readonly StoredProgrammeRecord[]): Array<{ id: InspectionProgrammeRecordId; requirementIds: string[] }> {
  return programmeRecordsNotHeld(programmeRecordsHeld(stored)).map((record) => ({ id: record.id, requirementIds: [...record.requirementIds] }))
}

/**
 * The programme records identlayer holds, as at export: every version of the
 * business risk assessment with its sign-off, every policy version with its
 * approval and its document, every course and completion. The whole history
 * goes in, since an inspector may ask what was in force on any day.
 */
async function gatherProgramme(ctx: Ctx, stored: readonly StoredProgrammeRecord[], evidence: ZipEntry[]): Promise<InspectionProgrammeIndex> {
  const held = new Set(programmeRecordsHeld(stored))
  const asOf = today(ctx)
  const index: InspectionProgrammeIndex = { businessRiskAssessment: null, policies: null, training: null }

  if (held.has('business_risk_assessment')) {
    const path = 'programme/business-risk-assessment.json'
    const state = braState(braRevisions(stored), braSignOffs(stored), asOf)
    const overallOf = (signOffId: string | undefined): InspectionRating | null => {
      const row = stored.find((item) => item.id === signOffId)?.record
      return row?.type === 'bra.signoff' ? ratingOf(row.overall) : null
    }
    const requirementIds = requirementIdsOf('business_risk_assessment')
    evidence.push({
      path,
      bytes: inspectionJson({
        requirementIds,
        review: state.review,
        versions: state.versions.map((version) => ({
          version: version.version,
          saves: version.saves,
          content: version.revision.content,
          savedBy: name(version.revision.savedBy),
          savedByUserId: version.revision.savedBy,
          savedAt: version.revision.savedAt,
          signOff: version.signOff
            ? { signedBy: name(version.signOff.signedBy), signedByUserId: version.signOff.signedBy, signedAt: version.signOff.signedAt, reviewDue: version.signOff.reviewDue, overall: overallOf(version.signOff.id), seniorManagement: version.signOff.seniorManagement }
            : null,
        })),
      }),
    })
    const signOff = state.current?.signOff ?? null
    index.businessRiskAssessment = {
      requirementIds,
      current:
        state.current && signOff
          ? { version: state.current.version, signedBy: name(signOff.signedBy), signedAt: signOff.signedAt, reviewDue: signOff.reviewDue, overall: overallOf(signOff.id), seniorManagement: signOff.seniorManagement !== null }
          : null,
      draftVersion: state.draft?.version ?? null,
      versions: state.versions.length,
      review: state.review,
      path,
    }
  }

  if (held.has('policies')) {
    const path = 'programme/policies.json'
    const register = policyRegister(policyVersions(stored), policyApprovals(stored), asOf)
    let documents = 0
    let documentsNotIncluded = 0
    const topics = []
    for (const entry of register) {
      const versions = []
      for (const { record, approval } of entry.versions) {
        let document: { sha256: string; state: 'included' | 'missing' | 'does_not_match_its_hash'; path: string | null } | null = null
        if (record.document !== null) {
          const bytes = await ctx.gateways.storage.get(record.document.path)
          /* Copied only when the bytes still give the hash the record names. */
          if (bytes !== null && /^[0-9a-f]{64}$/.test(record.document.sha256) && sha256Hex(bytes) === record.document.sha256) {
            const inPack = `programme/policies/documents/${record.document.sha256}.pdf`
            if (!evidence.some((item) => item.path === inPack)) {
              evidence.push({ path: inPack, bytes })
              documents += 1
            }
            document = { sha256: record.document.sha256, state: 'included', path: inPack }
          } else {
            document = { sha256: record.document.sha256, state: bytes === null ? 'missing' : 'does_not_match_its_hash', path: null }
            documentsNotIncluded += 1
          }
        }
        versions.push({
          version: record.version,
          title: record.title,
          owner: name(record.ownerUserId),
          ownerUserId: record.ownerUserId,
          body: record.body,
          document,
          reviewDue: record.reviewDue,
          savedBy: name(record.savedBy),
          savedByUserId: record.savedBy,
          savedAt: record.savedAt,
          approval: approval ? { approvedBy: name(approval.approvedBy), approvedByUserId: approval.approvedBy, approvedAt: approval.approvedAt, seniorManagement: approval.seniorManagement } : null,
        })
      }
      topics.push({ topicId: entry.topic.id, status: entry.status, reviewDue: entry.reviewDue, sources: entry.topic.sources, versions })
    }
    const requirementIds = requirementIdsOf('policies')
    evidence.push({ path, bytes: inspectionJson({ requirementIds, topics }) })
    index.policies = {
      requirementIds,
      topics: register.map((entry) => ({
        topicId: entry.topic.id,
        title: (entry.approved?.record ?? entry.pending ?? entry.versions.at(-1)?.record)?.title ?? null,
        status: entry.status,
        approvedVersion: entry.approved?.record.version ?? null,
        approvedBy: entry.approved ? name(entry.approved.approval.approvedBy) : null,
        approvedAt: entry.approved?.approval.approvedAt ?? null,
        reviewDue: entry.reviewDue,
      })),
      documents,
      documentsNotIncluded,
      path,
    }
  }

  if (held.has('training')) {
    const path = 'programme/training.json'
    const courses = courseRecords(stored)
    const completions = completionRecords(stored)
    const requirementIds = requirementIdsOf('training')
    evidence.push({
      path,
      bytes: inspectionJson({
        requirementIds,
        courses: currentCourses(courses).map((course) => ({ courseId: course.courseId, title: course.title, content: course.content, roles: course.roles, dueBy: course.dueBy, repeatMonths: course.repeatMonths, savedBy: name(course.savedBy), savedAt: course.savedAt })),
        courseHistory: courses.map((course) => ({ courseId: course.courseId, title: course.title, content: course.content, roles: course.roles, dueBy: course.dueBy, repeatMonths: course.repeatMonths, savedBy: name(course.savedBy), savedByUserId: course.savedBy, savedAt: course.savedAt })),
        completions: completions.map((row) => ({ courseId: row.courseId, person: name(row.userId), userId: row.userId, completedOn: row.completedOn, evidence: row.evidence, recordedBy: name(row.recordedBy), recordedByUserId: row.recordedBy, recordedAt: row.recordedAt })),
      }),
    })
    index.training = { requirementIds, courses: currentCourses(courses).length, completions: completions.length, path }
  }
  return index
}

function reportRecord(report: ReportRow, pack: SectorPack, filings: ReadonlyArray<{ goamlReference: string | null; filedBy: string; filedAt: string; goamlFiledOn?: string | null; createdAt: string }>, asOf: string) {
  return {
    reportId: report.id,
    type: report.type,
    typeName: pack.reportTypes.find((item) => item.code === report.type)?.name ?? report.type,
    status: report.status,
    dealId: report.dealId,
    partyId: report.partyId,
    triggerRuleId: report.triggerRuleId,
    deadline: reportDeadline(report, pack, asOf),
    holdUntil: report.holdUntil,
    goamlReference: report.goamlReference,
    filedBy: name(report.filedBy),
    filedByUserId: report.filedBy,
    filedAt: report.filedAt,
    openedAt: report.createdAt,
    filings: filings.map((row) => ({ goamlReference: row.goamlReference, filedBy: name(row.filedBy), filedByUserId: row.filedBy, filedAt: row.filedAt, goamlFiledOn: row.goamlFiledOn ?? null, recordedAt: row.createdAt })),
    draft: report.payload,
  }
}

/* Words for the PDF -------------------------------------------------------------- */

function dealName(deal: { community: string | null; unit: string | null } | null): string {
  if (deal === null) return words.pdf.noDeal
  if (deal.community !== null && deal.unit !== null) return fill(common.deal.title, { community: deal.community, unit: deal.unit })
  return deal.community ?? common.deal.untitled
}

function periodText(period: InspectionPeriod): string {
  return fill(words.period.range, { from: formatDate(period.from), to: formatDate(period.to) })
}

function citeText(cite: InspectionCite | null): string | null {
  if (cite === null) return null
  if (cite.kind === 'requirement') return fill(words.cite.requirement, { id: cite.id })
  return cite.openQuestion === null ? words.cite.notConfirmed : fill(words.cite.notConfirmedQuestion, { number: String(cite.openQuestion) })
}

const IDENTITY_TONE: Record<InspectionIdentity, InspectionTone> = { passed: 'cleared', failed: 'declined', pending: 'progress', not_started: 'neutral' }
const REPORT_TONE: Record<InspectionReportIndex['status'], InspectionTone> = { draft: 'progress', ready: 'hold', filed: 'cleared' }

const REVIEW_TONE: Record<ReviewState, InspectionTone> = { not_signed: 'hold', current: 'cleared', due_soon: 'hold', overdue: 'declined' }
const POLICY_TONE: Record<PolicyStatus, InspectionTone> = { missing: 'neutral', review_overdue: 'declined', awaiting_approval: 'progress', review_due_soon: 'hold', approved: 'cleared' }

function policyTopicTitle(topicId: string): string {
  return (programmeWords.policies.topic as Record<string, { title: string } | undefined>)[topicId]?.title ?? topicId
}

/** The programme section of the index: one row per record held. None when nothing is held; the records not held have their own section. */
function programmeSection(programme: InspectionProgrammeIndex) {
  const p = words.programme
  const rows = []
  const bra = programme.businessRiskAssessment
  if (bra !== null) {
    rows.push({
      title: p.braTitle,
      lines: [
        bra.current === null
          ? p.braNotSigned
          : fill(p.braCurrent, {
              version: String(bra.current.version),
              officer: bra.current.signedBy ?? words.pdf.nameNotOnRecord,
              date: formatDate(bra.current.signedAt),
              rating: bra.current.overall === null ? p.braRatingNone : words.rating[bra.current.overall].toLowerCase(),
              review: formatDate(bra.current.reviewDue),
            }),
        ...(bra.current === null ? [] : [bra.current.seniorManagement ? p.braSenior : p.braNoSenior]),
        ...(bra.draftVersion === null || bra.current === null ? [] : [fill(p.braDraft, { version: String(bra.draftVersion) })]),
        fill(p.cite, { ids: bra.requirementIds.join(', ') }),
        fill(words.pdf.filePath, { path: bra.path }),
      ],
      status: { label: p.review[bra.review], tone: REVIEW_TONE[bra.review] },
    })
  }
  const policies = programme.policies
  if (policies !== null) {
    rows.push({
      title: p.policiesTitle,
      lines: [
        fill(p.policiesLine, { approved: formatNumber(policies.topics.filter((topic) => topic.approvedVersion !== null).length), topics: formatNumber(policies.topics.length) }),
        ...(policies.documentsNotIncluded > 0 ? [fill(p.policyDocumentsNotIncluded, { count: formatNumber(policies.documentsNotIncluded) })] : []),
        fill(p.cite, { ids: policies.requirementIds.join(', ') }),
        fill(words.pdf.filePath, { path: policies.path }),
      ],
      status: { label: p.held, tone: 'neutral' as InspectionTone },
    })
    for (const topic of policies.topics) {
      rows.push({
        title: policyTopicTitle(topic.topicId),
        lines: [
          topic.approvedVersion === null
            ? p.policyNotApproved
            : fill(p.policyApproved, { version: String(topic.approvedVersion), officer: topic.approvedBy ?? words.pdf.nameNotOnRecord, date: topic.approvedAt ? formatDate(topic.approvedAt) : words.pdf.notOnRecord }),
          ...(topic.reviewDue === null ? [] : [fill(p.policyReview, { date: formatDate(topic.reviewDue) })]),
        ],
        status: { label: p.policyStatus[topic.status], tone: POLICY_TONE[topic.status] },
      })
    }
  }
  const training = programme.training
  if (training !== null) {
    rows.push({
      title: p.trainingTitle,
      lines: [
        fill(p.trainingLine, { courses: formatNumber(training.courses), completions: formatNumber(training.completions) }),
        fill(p.cite, { ids: training.requirementIds.join(', ') }),
        fill(words.pdf.filePath, { path: training.path }),
      ],
      status: { label: p.held, tone: 'neutral' as InspectionTone },
    })
  }
  return rows.length === 0 ? [] : [{ title: p.title, body: p.body, rows }]
}

function indexPdf(index: InspectionIndex, entries: ReadonlyArray<ZipEntry>): Uint8Array {
  const officerLine = index.officerApproval.officer ?? words.pdf.nameNotOnRecord
  const sections = [
    {
      title: words.pdf.officerTitle,
      body: fill(words.pdf.officerBody, { ids: index.officerApproval.requirementIds.join(', ') }),
      rows: [
        {
          title: officerLine,
          lines: [
            fill(words.pdf.officerReference, { reference: index.officerApproval.supervisorReference ?? words.pdf.notOnRecord }),
            index.officerApproval.approvedAt ? fill(words.pdf.officerApproved, { date: formatDate(index.officerApproval.approvedAt) }) : words.pdf.officerNotApproved,
            index.officerApproval.outsourced ? words.pdf.outsourced : words.pdf.inHouse,
          ],
          status: { label: words.approval[index.officerApproval.status as keyof typeof words.approval] ?? index.officerApproval.status, tone: (index.officerApproval.status === 'approved' ? 'cleared' : 'hold') as InspectionTone },
        },
      ],
    },
    {
      title: words.pdf.dealsTitle,
      body: words.pdf.dealsBody,
      empty: words.pdf.dealsEmpty,
      rows: index.deals.flatMap((deal) => [
        {
          title: dealName(deal),
          lines: [
            fill(words.pdf.dealLine, {
              reference: deal.reference ?? words.pdf.notOnRecord,
              price: deal.priceAed === null ? common.money.notSet : fill(words.pdf.aed, { amount: formatAmount(deal.priceAed) ?? '' }),
              agent: deal.agent ?? words.pdf.nameNotOnRecord,
            }),
            deal.cashAed > 0 ? fill(words.pdf.dealCash, { amount: formatAmount(deal.cashAed) ?? '' }) : fill(words.pdf.dealPayments, { count: formatNumber(deal.payments) }),
            ...deal.decisions.map((decision) =>
              fill(words.pdf.decisionLine, {
                decision: words.decision[decision.decision],
                subject: decision.subjectName ?? words.pdf.theDeal,
                officer: decision.officer ?? words.pdf.nameNotOnRecord,
                date: formatDate(decision.at),
                reason: decision.reason,
              }),
            ),
            fill(words.pdf.filePath, { path: deal.path }),
          ],
          status: { label: words.dealStatus[deal.status as keyof typeof words.dealStatus] ?? deal.status, tone: (deal.status === 'cleared' ? 'cleared' : deal.status === 'declined' ? 'declined' : deal.status === 'on_hold' ? 'hold' : 'progress') as InspectionTone },
        },
        ...deal.parties.map((party) => ({
          title: fill(words.pdf.partyTitle, { name: party.name, side: words.side[party.side] }),
          lines: [
            fill(words.pdf.partyChecks, {
              owners: party.kind === 'individual' ? words.pdf.ownersNone : fill(words.pdf.ownersLine, { verified: formatNumber(party.ownersVerified), owners: formatNumber(party.owners) }),
              funds: fill(words.pdf.fundsLine, { verified: formatNumber(party.funds.verified), declared: formatNumber(party.funds.declared), documents: formatNumber(party.funds.documents) }),
            }),
            fill(words.pdf.screeningLine, { screenings: formatNumber(party.screenings), matches: formatNumber(party.possibleMatches), calls: formatNumber(party.matchCalls) }),
            ...(party.matchCallsNeedingNewCall > 0 ? [fill(words.pdf.needsNewCallLine, { count: formatNumber(party.matchCallsNeedingNewCall) })] : []),
            party.rating === null ? words.pdf.notAssessed : fill(words.pdf.ratingLine, { rating: words.rating[party.rating] }),
            ...party.factors.map((factor) => {
              const cite = citeText(factor.cite)
              return cite === null ? fill(words.pdf.factorLine, { reason: factor.reason }) : fill(words.pdf.factorCited, { reason: factor.reason, cite })
            }),
            ...(party.funds.documentsNotIncluded > 0 ? [fill(words.pdf.documentsNotIncluded, { count: formatNumber(party.funds.documentsNotIncluded) })] : []),
            fill(words.pdf.filePath, { path: party.path }),
          ],
          status: { label: fill(words.pdf.identityStatus, { state: words.identity[party.identity] }), tone: IDENTITY_TONE[party.identity] },
        })),
      ]),
    },
    {
      title: words.pdf.reportsTitle,
      body: words.pdf.reportsBody,
      empty: words.pdf.reportsEmpty,
      rows: index.reports.map((report) => ({
        title: fill(words.pdf.reportTitle, { type: report.typeName, code: report.type }),
        lines: [
          fill(words.pdf.reportAbout, { deal: dealName(report.deal), party: report.partyName ?? words.pdf.noParty }),
          fill(words.pdf.reportOpened, { date: formatDate(report.createdAt) }),
          report.status === 'filed'
            ? fill(words.pdf.reportFiled, { reference: report.goamlReference ?? words.pdf.notOnRecord, officer: report.filedBy ?? words.pdf.nameNotOnRecord, date: report.filedAt ? formatDate(report.filedAt) : words.pdf.notOnRecord })
            : report.deadline.kind === 'not_confirmed'
              ? words.pdf.deadlineNotConfirmed
              : report.deadline.kind === 'due'
                ? fill(words.pdf.deadlineDue, { date: formatDate(report.deadline.dueOn) })
                : report.deadline.kind === 'without_delay'
                  ? words.pdf.deadlineWithoutDelay
                  : words.pdf.notFiled,
        ],
        status: { label: words.reportStatus[report.status], tone: REPORT_TONE[report.status] },
      })),
    },
    {
      title: words.pdf.recordTitle,
      body: fill(words.pdf.recordBody, { ids: index.recordRequirementIds.join(', ') }),
      rows: [
        {
          title: words.pdf.chainTitle,
          lines: [
            index.chain.ok ? fill(words.pdf.chainOk, { count: formatNumber(index.chain.events) }) : fill(words.pdf.chainBroken, { number: String(index.chain.firstBrokenSeq ?? '') }),
            fill(words.pdf.chainInPack, { count: formatNumber(index.chain.inPack) }),
            index.chain.head ? fill(words.pdf.chainHead, { seq: String(index.chain.head.seq), hash: index.chain.head.hash }) : words.pdf.chainEmpty,
          ],
          status: { label: index.chain.ok ? words.chain.ok : words.chain.broken, tone: (index.chain.ok ? 'cleared' : 'declined') as InspectionTone },
        },
        { title: words.pdf.accessTitle, lines: [fill(words.pdf.accessLine, { count: formatNumber(index.accessLog) })] },
        {
          title: words.pdf.listsTitle,
          lines:
            index.lists.length === 0
              ? [words.pdf.listsEmpty]
              : index.lists.map((list) => fill(words.pdf.listLine, { list: listText(list.label), count: formatNumber(list.screenings), versions: list.versionHashes.map((hash) => hash.slice(0, 12)).join(', ') })),
        },
      ],
    },
    ...programmeSection(index.programme),
    {
      title: words.pdf.notHeldTitle,
      body: words.pdf.notHeldBody,
      rows: index.notHeld.map((record) => ({
        title: words.notHeld[record.id].title,
        lines: [words.notHeld[record.id].body, fill(words.pdf.notHeldCite, { ids: record.requirementIds.join(', ') })],
        status: { label: words.notHeldLabel, tone: 'neutral' as InspectionTone },
      })),
    },
  ]
  return renderInspectionIndexPdf({
    createdAt: index.exportedAt,
    logo: { mark: LOGO_LOCKUP_MARK, word: LOGO_LOCKUP_WORD, width: LOGO_LOCKUP_WIDTH, height: LOGO_LOCKUP_HEIGHT },
    documentLabel: words.pdf.documentLabel,
    headerNote: periodText(index.period),
    title: index.organisation.name,
    subtitle: fill(words.pdf.subtitle, { period: periodText(index.period) }),
    facts: [
      { label: words.pdf.facts.period, value: periodText(index.period) },
      { label: words.pdf.facts.scope, value: index.scope.kind === 'all' ? words.scope.all : fill(words.scope.selectedCount, { deals: formatNumber(index.scope.deals), parties: formatNumber(index.scope.parties) }) },
      { label: words.pdf.facts.exportedBy, value: fill(words.pdf.exportedBy, { name: index.exportedBy.name ?? words.pdf.nameNotOnRecord, role: words.role[index.exportedBy.role] }) },
      { label: words.pdf.facts.exportedAt, value: formatDateTime(index.exportedAt) },
      { label: words.pdf.facts.licence, value: index.organisation.tradeLicenceNumber ?? words.pdf.notOnRecord },
      { label: words.pdf.facts.goaml, value: index.organisation.goamlOrgReference ?? words.pdf.notOnRecord },
      { label: words.pdf.facts.pack, value: fill(words.pdf.packVersion, { id: index.organisation.sectorPack.id, version: index.organisation.sectorPack.version }) },
      { label: words.pdf.facts.deals, value: formatNumber(index.deals.length) },
      { label: words.pdf.facts.reports, value: formatNumber(index.reports.length) },
    ],
    sections,
    contentsTitle: words.pdf.contentsTitle,
    contentsBody: words.pdf.contentsBody,
    entries: entries.map((entry) => ({ path: entry.path, sha256: sha256Hex(entry.bytes), detail: fill(words.pdf.bytes, { size: formatNumber(entry.bytes.byteLength) }) })),
    footer: words.pdf.footer,
    pageLabel: words.pdf.page,
    metaTitle: fill(words.pdf.metaTitle, { organisation: index.organisation.name }),
    metaSubject: periodText(index.period),
  })
}

function listText(label: ListLabel): string {
  if (label.kind === 'pack') return label.name
  if (label.kind === 'provider') return fill(words.list.provider, { provider: label.provider })
  return words.list[label.kind]
}

/* Export ----------------------------------------------------------------------- */

const id = z.string().min(1).max(200)
export const exportInspectionPackInput = z.object({
  from: z.string().min(1).max(20),
  to: z.string().min(1).max(20),
  scope: z.enum(['all', 'selected']),
  dealIds: z.array(id).max(500).default([]),
  partyIds: z.array(id).max(500).default([]),
})
export type ExportInspectionPackInput = z.input<typeof exportInspectionPackInput>

export interface ExportedInspectionPack {
  packId: string
  rootHash: string
  zipSha256: string
  deals: number
  reports: number
}

/**
 * "Export inspection pack". The named officer or deputy, or the owner. Builds the pack
 * for the period and scope, stores its entries and its ZIP, records both as
 * issued files, appends an officer-only event and an access log row.
 */
export async function exportInspectionPack(ctx: Ctx, input: ExportInspectionPackInput): Promise<ExportedInspectionPack> {
  const officer = await requirePackOfficer(ctx)
  const data = parse(exportInspectionPackInput, input)
  const period = { from: data.from, to: data.to }
  const problems = inspectionPeriodProblems(period, today(ctx))
  if (problems.length > 0) throw new UseCaseError('invalid_input', 'The period is not valid', problems)
  const dealIds = [...new Set(data.dealIds)]
  const partyIds = [...new Set(data.partyIds)]
  if (data.scope === 'selected') {
    if (dealIds.length + partyIds.length === 0) throw new UseCaseError('invalid_input', 'Choose at least one deal or party', ['scope_empty'])
    /* Anything the person may not see answers not_found, the same as anything that is not there. */
    for (const dealId of dealIds) if ((await ctx.store.deals.get(ctx.orgId, dealId)) === null) throw notFound()
    for (const partyId of partyIds) if ((await ctx.store.parties.get(ctx.orgId, partyId)) === null) throw notFound()
  }
  const scope = data.scope === 'all' ? ({ kind: 'all' } as const) : ({ kind: 'selected', dealIds, partyIds } as const)
  const { evidence, index } = await gather(ctx, officer, period, scope)
  const built = buildInspectionPack(evidence, indexPdf(index, evidence), index.exportedAt)

  const storagePath = `inspection/${ctx.orgId}/${built.manifest.rootHash}`
  for (const entry of built.entries) await ctx.gateways.storage.put({ path: `${storagePath}/${entry.path}`, bytes: entry.bytes, contentType: contentTypeOf(entry.path) })
  const zipManifest = buildManifest([{ path: INSPECTION_ZIP_ENTRY, bytes: built.zip }])
  const zipPath = `inspection-zips/${ctx.orgId}/${zipManifest.rootHash}`
  await ctx.gateways.storage.put({ path: `${zipPath}/${INSPECTION_ZIP_ENTRY}`, bytes: built.zip, contentType: 'application/zip' })

  /*
   * The pack, its ZIP, the access log row and the export event are one write
   * (in supabase mode one transaction): never a pack without its ZIP or
   * without the record of who exported it. The stored bytes are addressed by
   * their hash, so a failure leaves nothing that names them.
   */
  const file = await ctx.system.atomically(async () => {
    const pack = await ctx.store.files.append(storeCaller(ctx), ctx.orgId, { kind: INSPECTION_PACK_KIND, subjectId: ctx.orgId, manifest: built.manifest, rootHash: built.manifest.rootHash, storagePath, retainUntil: null })
    await ctx.store.files.append(storeCaller(ctx), ctx.orgId, { kind: INSPECTION_PACK_ZIP_KIND, subjectId: pack.id, manifest: zipManifest, rootHash: zipManifest.rootHash, storagePath: zipPath, retainUntil: null })
    await ctx.store.accessLog.append(ctx.orgId, { fileId: pack.id, viewerUserId: officer.userId, viewerOrgId: officer.orgId, at: ctx.now.toISOString() })
    await emit(ctx, {
      subjectType: 'inspection_pack',
      subjectId: pack.id,
      kind: 'inspection.exported',
      summary: 'Inspection pack exported',
      payload: { rootHash: built.manifest.rootHash, zipSha256: zipManifest.entries[0]?.sha256, period, scope },
      officerOnly: true,
    })
    return pack
  })
  return { packId: file.id, rootHash: built.manifest.rootHash, zipSha256: zipManifest.entries[0]?.sha256 ?? '', deals: index.deals.length, reports: index.reports.length }
}

function contentTypeOf(path: string): string {
  if (path.endsWith('.json')) return 'application/json'
  if (path.endsWith('.pdf')) return 'application/pdf'
  if (path.endsWith('.png')) return 'image/png'
  if (path.endsWith('.jpg') || path.endsWith('.jpeg')) return 'image/jpeg'
  return 'application/octet-stream'
}

/* Reading a pack back ------------------------------------------------------------- */

type OpenedPack = { ok: true; index: InspectionIndex; read: (path: string) => Promise<Uint8Array | null> } | { ok: false }

/** Recompute the pack's manifest against storage and the root hash recorded at export, then read the index. Anything wrong is a refusal. */
async function openPack(ctx: Ctx, file: IssuedFileRow): Promise<OpenedPack> {
  if (file.kind !== INSPECTION_PACK_KIND) return { ok: false }
  const read = (path: string) => ctx.gateways.storage.get(`${file.storagePath}/${path}`)
  const check = await verifyManifest(file.manifest, read, { expectedRootHash: file.rootHash })
  if (!check.ok) return { ok: false }
  try {
    const bytes = await read(INDEX_JSON)
    if (bytes === null) return { ok: false }
    const index = JSON.parse(new TextDecoder().decode(bytes)) as InspectionIndex
    /* Packs exported before the programme was held have no programme in their index: everything was listed as not held. */
    return { ok: true, index: { ...index, programme: index.programme ?? NO_PROGRAMME }, read }
  } catch {
    return { ok: false }
  }
}

/** The stored ZIP of a pack, only when its own manifest holds and the archive verifies against the pack's root hash. */
async function openZip(ctx: Ctx, file: IssuedFileRow): Promise<Uint8Array | null> {
  const zips = await ctx.store.files.list(ctx.orgId, { kind: INSPECTION_PACK_ZIP_KIND, subjectId: file.id })
  const zipFile = zips.at(-1)
  if (zipFile === undefined) return null
  const read = (path: string) => ctx.gateways.storage.get(`${zipFile.storagePath}/${path}`)
  if (!(await verifyManifest(zipFile.manifest, read, { expectedRootHash: zipFile.rootHash })).ok) return null
  const bytes = await read(INSPECTION_ZIP_ENTRY)
  if (bytes === null) return null
  return (await verifyInspectionZip(bytes, { expectedRootHash: file.rootHash })).ok ? bytes : null
}

async function packFile(ctx: Ctx, packId: string): Promise<IssuedFileRow> {
  const file = await ctx.store.files.get(ctx.orgId, packId)
  if (file === null || file.kind !== INSPECTION_PACK_KIND) throw notFound()
  return file
}

export interface InspectionPackSummary {
  packId: string
  rootHash: string
  exportedAt: string
  exportedBy: string | null
  period: InspectionPeriod | null
  scope: InspectionIndex['scope'] | null
  deals: number | null
  reports: number | null
  /** False when the stored pack no longer matches the record made at export. */
  intact: boolean
}

export interface InspectionPageView {
  canExport: boolean
  /** Why the person cannot export, when they cannot. */
  refusal: 'not_named_officer' | 'officer_not_approved' | null
  today: string
  /** Choices for a selected scope: the deals and the customers on them. */
  deals: Array<{ dealId: string; community: string | null; unit: string | null; openedAt: string }>
  parties: Array<{ partyId: string; name: string; side: 'buyer' | 'seller'; deal: { community: string | null; unit: string | null } }>
  /** Newest first. Empty for anyone who may not export. */
  packs: InspectionPackSummary[]
  /** Programme records (M8) identlayer holds for this organisation: each goes into every pack. */
  programmeHeld: InspectionProgrammeRecordId[]
  notHeld: Array<{ id: InspectionProgrammeRecordId; requirementIds: string[] }>
}

/**
 * The inspection page. Officers, deputies, owners and assigned managed
 * officers may open it; only the named officer or deputy, and the owner, get
 * the choices, the past packs and the export. Everyone else is refused before anything is read.
 */
export async function inspectionPageForOfficer(ctx: Ctx): Promise<InspectionPageView> {
  await requireOfficerView(ctx)
  const access = await exportAccess(ctx)
  const stored = await readProgramme(ctx)
  const notHeld = notHeldFor(stored)
  const programmeHeld = programmeRecordsHeld(stored)
  if (!access.canExport) return { canExport: false, refusal: access.reason, today: today(ctx), deals: [], parties: [], packs: [], programmeHeld, notHeld }
  const deals = [...(await ctx.store.deals.list(ctx.orgId))].sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
  const dealParties = await ctx.store.dealParties.list(ctx.orgId)
  const parties = await ctx.store.parties.list(ctx.orgId)
  const packs: InspectionPackSummary[] = []
  for (const file of [...(await ctx.store.files.list(ctx.orgId, { kind: INSPECTION_PACK_KIND }))].sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))) {
    const opened = await openPack(ctx, file)
    packs.push({
      packId: file.id,
      rootHash: file.rootHash,
      exportedAt: file.createdAt,
      exportedBy: opened.ok ? opened.index.exportedBy.name : null,
      period: opened.ok ? opened.index.period : null,
      scope: opened.ok ? opened.index.scope : null,
      deals: opened.ok ? opened.index.deals.length : null,
      reports: opened.ok ? opened.index.reports.length : null,
      intact: opened.ok,
    })
  }
  return {
    canExport: true,
    refusal: null,
    today: today(ctx),
    deals: deals.map((deal) => ({ dealId: deal.id, community: deal.community, unit: deal.unit, openedAt: deal.createdAt })),
    parties: deals.flatMap((deal) =>
      dealParties
        .filter((row) => row.dealId === deal.id)
        .flatMap((row) => {
          const party = parties.find((item) => item.id === row.partyId)
          return party ? [{ partyId: party.id, name: party.displayName, side: row.side, deal: { community: deal.community, unit: deal.unit } }] : []
        }),
    ),
    packs,
    programmeHeld,
    notHeld,
  }
}

export const inspectionPackForOfficerInput = z.object({ packId: id })
export type InspectionPackForOfficerInput = z.input<typeof inspectionPackForOfficerInput>

export interface InspectionPackView {
  packId: string
  rootHash: string
  exportedAt: string
  intact: boolean
  /** Null when the pack no longer matches its record: nothing from it is shown. */
  index: InspectionIndex | null
  entries: Array<{ path: string; size: number; sha256: string }>
  zip: { sha256: string; size: number } | null
  access: Array<{ viewer: string | null; at: string }>
}

/** One pack, for the preview: its index as stored, checked first, its contents and who has opened it. */
export async function inspectionPackForOfficer(ctx: Ctx, input: InspectionPackForOfficerInput): Promise<InspectionPackView> {
  await requirePackOfficer(ctx)
  const data = parse(inspectionPackForOfficerInput, input)
  const file = await packFile(ctx, data.packId)
  const opened = await openPack(ctx, file)
  const zipFile = (await ctx.store.files.list(ctx.orgId, { kind: INSPECTION_PACK_ZIP_KIND, subjectId: file.id })).at(-1)
  const zipEntry = zipFile?.manifest.entries[0]
  const access = (await ctx.store.accessLog.list(ctx.orgId, { fileId: file.id })).sort((a, b) => (a.at < b.at ? 1 : -1))
  return {
    packId: file.id,
    rootHash: file.rootHash,
    exportedAt: file.createdAt,
    intact: opened.ok,
    index: opened.ok ? opened.index : null,
    entries: file.manifest.entries.map((entry) => ({ path: entry.path, size: entry.size, sha256: entry.sha256 })),
    zip: zipEntry ? { sha256: zipEntry.sha256, size: zipEntry.size } : null,
    access: access.map((row) => ({ viewer: name(row.viewerUserId), at: row.at })),
  }
}

export const inspectionPackDownloadInput = z.object({ packId: id, format: z.enum(['zip', 'pdf']) })
export type InspectionPackDownloadInput = z.input<typeof inspectionPackDownloadInput>

export interface InspectionPackDownload {
  fileName: string
  contentType: string
  bytes: Uint8Array
}

/**
 * "Download ZIP" and "Download index". The stored pack is checked against the
 * record made at export first, and a changed one is refused. Each download is
 * an officer-only event and a row in the access log.
 */
export async function downloadInspectionPack(ctx: Ctx, input: InspectionPackDownloadInput): Promise<InspectionPackDownload> {
  const officer = await requirePackOfficer(ctx)
  const data = parse(inspectionPackDownloadInput, input)
  const file = await packFile(ctx, data.packId)
  const opened = await openPack(ctx, file)
  if (!opened.ok) throw tampered()
  let bytes: Uint8Array | null
  if (data.format === 'zip') bytes = await openZip(ctx, file)
  else bytes = await opened.read(INSPECTION_INDEX_ENTRY)
  if (bytes === null) throw tampered()
  /* The access log row and its event are one write. */
  await ctx.system.atomically(async () => {
    await ctx.store.accessLog.append(ctx.orgId, { fileId: file.id, viewerUserId: officer.userId, viewerOrgId: officer.orgId, at: ctx.now.toISOString() })
    await emit(ctx, {
      subjectType: 'inspection_pack',
      subjectId: file.id,
      kind: 'inspection.downloaded',
      summary: data.format === 'zip' ? 'Inspection pack downloaded' : 'Inspection pack index downloaded',
      payload: { rootHash: file.rootHash, format: data.format, sha256: sha256Hex(bytes) },
      officerOnly: true,
    })
  })
  const base = `inspection-pack-${opened.index.period.from}-to-${opened.index.period.to}-${file.rootHash.slice(0, 12)}`
  return data.format === 'zip' ? { fileName: `${base}.zip`, contentType: 'application/zip', bytes } : { fileName: `${base}.pdf`, contentType: 'application/pdf', bytes }
}

function tampered(): UseCaseError {
  return new UseCaseError('blocked', 'This pack no longer matches the record made when it was exported')
}

