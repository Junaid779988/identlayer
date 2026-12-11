/**
 * Gold supplier due diligence files (M12), for dealers that source from
 * suppliers: open a file, record the origin of the gold, add chain of custody
 * documents, record each due diligence step against its requirement, and read
 * the file back with every requirement and its citation.
 *
 * Every entry is appended to the supplier's file and none is ever changed:
 * the file keeps the whole history (packages/core/src/platform/dealer.ts).
 * Supplier files are compliance work: only the officer and deputy prepare
 * them, the owner can read them, and the decision to engage, suspend or end
 * goes through recordDecision, by the named officer.
 */
import {
  CUSTODY_DOCUMENT_KINDS,
  custodyDocumentSource,
  GOLD_FORMS,
  goldFormSource,
  originSource,
  readSupplierRows,
  SUPPLIER_CHECK_OUTCOMES,
  SUPPLIER_NOT_CONFIRMED,
  SUPPLIER_SUBJECT,
  supplierFileState,
  supplierRequirements,
  supplierRow,
  supplierSubjectId,
  type CountryListReassessment,
  type CustodyDocumentKind,
  type GoldForm,
  type SupplierCheckOutcome,
  type SupplierRecord,
  type SupplierRequirementGroup,
  latestOf,
} from '@identlayer/core'
import { z } from 'zod'
import { emit, notFound, parse, UseCaseError, type Ctx } from './_ctx'
import { actorView, mayDecide, mayPrepare, newestFirst, requireOfficerHere, requireOfficerView, sourceView, type ActorView, type SourceView } from './_console'
import { dealerMatchRows, dealerSpine, requireDealerOrg, type DealerMatchRow, type SpineEntry } from './_dealer'
import { dealerRiskOptions, dealerRiskView, withCountryNotes, type DecisionView, type RiskView } from './dealerOfficer'
import { ratingCountryNotes, ratingReassessment, recordStaleRatings, type StaleRating } from './_countries'
import { riskEvidenceFinder } from './_riskEvidence'
import { matchesFor, partyGraph } from './_facts'

async function supplierRecords(ctx: Ctx, partyId?: string) {
  const rows = await ctx.store.riskAssessments.list(ctx.orgId, partyId === undefined ? { subjectType: SUPPLIER_SUBJECT } : { subjectType: SUPPLIER_SUBJECT, subjectId: supplierSubjectId(partyId) })
  return readSupplierRows(rows)
}

/** The supplier's newest rating (core latestOf, the rule every reader of the latest rating uses). Its rows are `party` ratings; the file's own rows are `supplier_file`. */
async function latestSupplierRating(ctx: Ctx, partyId: string) {
  return latestOf((await ctx.store.riskAssessments.list(ctx.orgId, { subjectId: partyId })).filter((row) => row.subjectType === 'party'))
}

/** The supplier, when there is a file for them. The same `not_found` as a party that does not exist. */
async function supplierFor(ctx: Ctx, partyId: string) {
  const party = await ctx.store.parties.get(ctx.orgId, partyId)
  if (party === null) throw notFound()
  const records = await supplierRecords(ctx, party.id)
  if (!records.some((item) => item.record.type === 'supplier.opened')) throw notFound()
  return { party, records }
}

async function append(ctx: Ctx, partyId: string, record: SupplierRecord, summary: string) {
  const pack = await requireDealerOrg(ctx)
  /* The record and its event are one write. */
  const { row } = await ctx.system.atomically(async () => {
    const row = await ctx.store.riskAssessments.append(ctx.orgId, supplierRow(partyId, record, pack.version))
    await emit(ctx, { subjectType: 'party', subjectId: partyId, kind: record.type, summary, payload: { recordId: row.id, record }, officerOnly: true })
    return { row }
  })
  return row
}

const country = z
  .string()
  .trim()
  .transform((value) => value.toUpperCase())
  .pipe(z.string().regex(/^[A-Z]{2}$/))
  .nullable()
  .default(null)

/* Writing --------------------------------------------------------------------- */

export const openSupplierFileInput = z.object({
  kind: z.enum(['individual', 'company', 'legal_arrangement']),
  displayName: z.string().trim().min(1).max(200),
  /** Where the supplier is incorporated or lives. */
  country,
})
export type OpenSupplierFileInput = z.input<typeof openSupplierFileInput>

/** "Open supplier file": a new supplier and their due diligence file. */
export async function openSupplierFile(ctx: Ctx, input: OpenSupplierFileInput): Promise<{ supplierId: string }> {
  const user = await requireOfficerHere(ctx)
  await requireDealerOrg(ctx)
  const data = parse(openSupplierFileInput, input)
  /* The supplier, its file and their events are one write. */
  const { party } = await ctx.system.atomically(async () => {
    const party = await ctx.store.parties.insert(ctx.orgId, {
      kind: data.kind,
      displayName: data.displayName,
      residenceCountry: data.country,
      nationalityCountry: data.kind === 'individual' ? data.country : null,
      sumsubApplicantId: null,
      riskRating: null,
      status: 'supplier',
    })
    await emit(ctx, { subjectType: 'party', subjectId: party.id, kind: 'party.added', summary: 'Supplier added', payload: { kind: data.kind }, officerOnly: true })
    await append(ctx, party.id, { type: 'supplier.opened', partyId: party.id, by: user.userId, at: ctx.now.toISOString() }, 'Supplier file opened')
    return { party }
  })
  return { supplierId: party.id }
}

export const recordSupplierOriginInput = z.object({
  supplierId: z.string().min(1).max(200),
  /** The country the gold comes from, where it is known. */
  originCountry: country,
  goldForm: z.enum(GOLD_FORMS),
  /** What the origin rests on: the mine, the recycler, the evidence seen. */
  description: z.string().trim().min(1).max(2000),
})
export type RecordSupplierOriginInput = z.input<typeof recordSupplierOriginInput>

/** "Record origin". A later entry takes the place of an earlier one on the screen; both stay in the file. */
export async function recordSupplierOrigin(ctx: Ctx, input: RecordSupplierOriginInput): Promise<{ recorded: true }> {
  const user = await requireOfficerHere(ctx)
  const data = parse(recordSupplierOriginInput, input)
  const { party } = await supplierFor(ctx, data.supplierId)
  await append(ctx, party.id, { type: 'supplier.origin', originCountry: data.originCountry, goldForm: data.goldForm, description: data.description, by: user.userId, at: ctx.now.toISOString() }, 'Origin of gold recorded')
  return { recorded: true }
}

export const addCustodyDocumentInput = z.object({
  supplierId: z.string().min(1).max(200),
  kind: z.enum(CUSTODY_DOCUMENT_KINDS),
  /** The document's own number or reference. */
  reference: z.string().trim().min(1).max(120),
  issuedOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().default(null),
  note: z.string().trim().max(2000).default(''),
})
export type AddCustodyDocumentInput = z.input<typeof addCustodyDocumentInput>

/** "Add document": a chain of custody document seen for this supplier. */
export async function addCustodyDocument(ctx: Ctx, input: AddCustodyDocumentInput): Promise<{ recorded: true }> {
  const user = await requireOfficerHere(ctx)
  const data = parse(addCustodyDocumentInput, input)
  const { party } = await supplierFor(ctx, data.supplierId)
  await append(ctx, party.id, { type: 'supplier.document', kind: data.kind, reference: data.reference, issuedOn: data.issuedOn, note: data.note, by: user.userId, at: ctx.now.toISOString() }, 'Chain of custody document added')
  return { recorded: true }
}

export const recordSupplierCheckInput = z.object({
  supplierId: z.string().min(1).max(200),
  /** The id of a step from supplierRequirements(). */
  requirementId: z.string().min(1).max(120),
  outcome: z.enum(SUPPLIER_CHECK_OUTCOMES),
  /** What was done or seen, or why it could not be done. */
  note: z.string().trim().min(1).max(4000),
})
export type RecordSupplierCheckInput = z.input<typeof recordSupplierCheckInput>

/** "Record check": one step of supplier due diligence, against the requirement that asks for it. */
export async function recordSupplierCheck(ctx: Ctx, input: RecordSupplierCheckInput): Promise<{ recorded: true }> {
  const user = await requireOfficerHere(ctx)
  const data = parse(recordSupplierCheckInput, input)
  if (!supplierRequirements().some((item) => item.id === data.requirementId)) throw new UseCaseError('invalid_input', 'No such step', ['requirementId'])
  const { party } = await supplierFor(ctx, data.supplierId)
  await append(ctx, party.id, { type: 'supplier.check', requirementId: data.requirementId, outcome: data.outcome, note: data.note, by: user.userId, at: ctx.now.toISOString() }, 'Supplier check recorded')
  return { recorded: true }
}

/* Reading --------------------------------------------------------------------- */

export interface SupplierListItem {
  supplierId: string
  name: string
  kind: 'individual' | 'company' | 'legal_arrangement'
  country: string | null
  settled: number
  open: number
  total: number
  couldNotComplete: number
  decision: string | null
  /** The supplier's newest rating needs a new assessment because of the high-risk country list (ratings pass; core countryListReassessment). Null when it does not, or there is no rating. */
  reassessment: CountryListReassessment | null
  openedAt: string
}

/** Every supplier with a file, newest first. */
export async function suppliersForOfficer(ctx: Ctx): Promise<{ suppliers: SupplierListItem[]; mayPrepare: boolean }> {
  await requireOfficerView(ctx)
  const pack = await requireDealerOrg(ctx)
  const stale: StaleRating[] = []
  const records = await supplierRecords(ctx)
  const byParty = new Map<string, typeof records>()
  for (const item of records) byParty.set(item.partyId, [...(byParty.get(item.partyId) ?? []), item])
  const suppliers: SupplierListItem[] = []
  for (const [partyId, items] of byParty) {
    const party = await ctx.store.parties.get(ctx.orgId, partyId)
    const opened = items.find((item) => item.record.type === 'supplier.opened')
    if (party === null || opened === undefined) continue
    const state = supplierFileState(items)
    const decision = newestFirst(await ctx.store.decisions.list(ctx.orgId, { subjectType: 'party', subjectId: partyId }))[0]
    /* Ratings pass: a supplier is rated with the same list as a customer (assessDealerRisk, riskCountries), so its newest rating is checked the same way. */
    const rated = await latestSupplierRating(ctx, partyId)
    const reassessment = rated === undefined ? null : ratingReassessment(pack, rated)
    if (rated !== undefined && reassessment !== null) stale.push({ row: rated, reason: reassessment, subjectType: 'party', subjectId: partyId })
    suppliers.push({
      supplierId: party.id,
      name: party.displayName,
      kind: party.kind,
      country: party.residenceCountry,
      settled: state.settled,
      open: state.open,
      total: state.checks.length,
      couldNotComplete: state.couldNotComplete.length,
      decision: decision?.decision ?? null,
      reassessment,
      openedAt: opened.createdAt,
    })
  }
  await recordStaleRatings(ctx, stale)
  return { suppliers: suppliers.sort((a, b) => (a.openedAt < b.openedAt ? 1 : -1)), mayPrepare: mayPrepare(ctx) }
}

export interface SupplierRequirementView {
  id: string
  group: SupplierRequirementGroup
  text: string
  /** The row of docs/regulatory/requirements.json the step comes from. */
  source: SourceView
  supporting: SourceView[]
  latest: { outcome: SupplierCheckOutcome; note: string; by: ActorView; at: string } | null
  entries: number
}

export interface SupplierFileView {
  supplier: { supplierId: string; name: string; kind: 'individual' | 'company' | 'legal_arrangement'; country: string | null }
  opened: { by: ActorView; at: string } | null
  origin: { originCountry: string | null; goldForm: GoldForm; description: string; by: ActorView; at: string } | null
  originSource: SourceView
  goldFormSource: SourceView
  documents: { kind: CustodyDocumentKind; reference: string; issuedOn: string | null; note: string; by: ActorView; at: string }[]
  documentSource: SourceView
  requirements: SupplierRequirementView[]
  /** Parts the sources name that no row of the map holds, each with its open question. Shown as not confirmed. */
  notConfirmed: { id: (typeof SUPPLIER_NOT_CONFIRMED)[number]['id']; openQuestion: number }[]
  progress: { settled: number; open: number; total: number; couldNotComplete: string[] }
  /**
   * Possible matches from the latest screening of each list, for the supplier
   * and anyone recorded beneath it, with whether the officer decided each
   * (sumsub pass, as the customer file). Officer only: the use case starts
   * with requireOfficerView. The first row per list entry is on the page as
   * `#match-<reference>`, so a risk reason resting on one match links to it.
   * Each row names the party that matched and the call in force (matches pass).
   */
  matches: DealerMatchRow[]
  risk: RiskView | null
  riskOptions: ReturnType<typeof dealerRiskOptions>
  decisions: DecisionView[]
  /** The file spine: every event on the supplier the reader may see, newest first (brief 6.7). */
  spine: SpineEntry[]
  mayPrepare: boolean
  mayDecide: boolean
}

export const supplierFileForOfficerInput = z.object({ supplierId: z.string().min(1).max(200) })
export type SupplierFileForOfficerInput = z.input<typeof supplierFileForOfficerInput>

/** One supplier's file: every requirement with its citation and its latest entry, the origin, the documents, the risk and the decisions. */
export async function supplierFileForOfficer(ctx: Ctx, input: SupplierFileForOfficerInput): Promise<SupplierFileView> {
  await requireOfficerView(ctx)
  await requireDealerOrg(ctx)
  const data = parse(supplierFileForOfficerInput, input)
  const { party, records } = await supplierFor(ctx, data.supplierId)
  const state = supplierFileState(records)
  const latestRisk = await latestSupplierRating(ctx, party.id)
  const pack = await requireDealerOrg(ctx)
  /* The same parties the risk assessment reads its sanctions decisions from (assessDealerRisk: partyGraph, then matchesFor). */
  const graph = await partyGraph(ctx, party.id)
  const matches = await matchesFor(ctx, graph.parties.map((node) => node.id))
  return {
    supplier: { supplierId: party.id, name: party.displayName, kind: party.kind, country: party.residenceCountry },
    opened: state.opened === null ? null : { by: actorView(state.opened.by), at: state.opened.at },
    origin: state.origin === null ? null : { originCountry: state.origin.originCountry, goldForm: state.origin.goldForm, description: state.origin.description, by: actorView(state.origin.by), at: state.origin.at },
    originSource: sourceView(originSource()),
    goldFormSource: sourceView(goldFormSource()),
    documents: state.documents.map((item) => ({ kind: item.kind, reference: item.reference, issuedOn: item.issuedOn, note: item.note, by: actorView(item.by), at: item.at })),
    documentSource: sourceView(custodyDocumentSource()),
    requirements: state.checks.map((check) => ({
      id: check.requirement.id,
      group: check.requirement.group,
      text: check.requirement.text,
      source: sourceView(check.requirement.source),
      supporting: check.requirement.supportingSources.map(sourceView),
      latest: check.latest === null ? null : { outcome: check.latest.outcome, note: check.latest.note, by: actorView(check.latest.by), at: check.latest.at },
      entries: check.entries,
    })),
    notConfirmed: SUPPLIER_NOT_CONFIRMED.map((item) => ({ id: item.id, openQuestion: item.openQuestion })),
    progress: { settled: state.settled, open: state.open, total: state.checks.length, couldNotComplete: state.couldNotComplete },
    matches: await dealerMatchRows(ctx, matches),
    /* Ratings pass: the country list's notes and "Needs a new assessment" on a supplier's rating, as on a customer's (they were null here before). */
    risk: latestRisk === undefined ? null : withCountryNotes(dealerRiskView(latestRisk, await Promise.all(latestRisk.factors.map(riskEvidenceFinder(ctx)))), ratingCountryNotes(pack, latestRisk, latestRisk.factors)),
    riskOptions: dealerRiskOptions('supplier'),
    decisions: newestFirst(await ctx.store.decisions.list(ctx.orgId, { subjectType: 'party', subjectId: party.id })).map((row) => ({ decision: row.decision, reason: row.reason, officer: actorView(row.officerUserId), at: row.createdAt })),
    spine: await dealerSpine(ctx, new Set([party.id])),
    mayPrepare: mayPrepare(ctx),
    mayDecide: await mayDecide(ctx),
  }
}
