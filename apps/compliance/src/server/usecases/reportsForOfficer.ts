import type { EventRecord, ReportRow, ReportRowType, SectorPack } from '@identlayer/core'
import { z } from 'zod'
import { notFound, packFor, parse, storeCaller, today, type Ctx } from './_ctx'
import { actorView, dealRef, mayDecide, newestFirst, partyPlaces, reportDeadline, requireOfficerView, sourceView, storedSourceView, type ActorView, type DeadlineView, type DealRef, type SourceView } from './_console'

export interface ReportSummary {
  id: string
  type: ReportRowType
  /** The report's name as the sources give it. */
  typeName: string
  status: 'draft' | 'ready' | 'filed'
  /** `engine_trigger`: created by the engine from recorded facts. `officer_decision`: raised by an officer. */
  raisedBy: 'engine_trigger' | 'officer_decision' | 'fiu_request' | null
  deal: DealRef | null
  partyName: string | null
  deadline: DeadlineView
  /** Things the engine could not settle, shown to the officer. */
  gaps: number
  createdAt: string
  filedAt: string | null
}

async function summarise(ctx: Ctx, reports: readonly ReportRow[], pack: SectorPack): Promise<ReportSummary[]> {
  const places = await partyPlaces(ctx)
  const parties = await ctx.store.parties.list(ctx.orgId)
  const asOf = today(ctx)
  return reports.map((report) => {
    const deal = report.dealId ? (places.deals.find((item) => item.id === report.dealId) ?? null) : report.partyId ? places.dealOf(report.partyId) : null
    const def = pack.reportTypes.find((item) => item.code === report.type)
    return {
      id: report.id,
      type: report.type,
      typeName: def?.name ?? report.type,
      status: report.status,
      raisedBy: def?.raisedBy ?? null,
      deal: deal ? dealRef(deal) : null,
      partyName: parties.find((party) => party.id === report.partyId)?.displayName ?? null,
      deadline: reportDeadline(report, pack, asOf),
      gaps: Array.isArray(report.payload['gaps']) ? report.payload['gaps'].length : 0,
      createdAt: report.createdAt,
      filedAt: report.filedAt,
    }
  })
}

const URGENCY: Record<DeadlineView['kind'], number> = { without_delay: 0, due: 1, not_confirmed: 2, none: 3 }
function byDeadline(a: ReportSummary, b: ReportSummary): number {
  const kind = URGENCY[a.deadline.kind] - URGENCY[b.deadline.kind]
  if (kind !== 0) return kind
  if (a.deadline.kind === 'due' && b.deadline.kind === 'due' && a.deadline.dueOn !== b.deadline.dueOn) return a.deadline.dueOn < b.deadline.dueOn ? -1 : 1
  return a.createdAt < b.createdAt ? -1 : 1
}

/**
 * Every report of the organisation in three groups: drafts, ready to file,
 * and filed. The first two are ordered by deadline, as the sector pack gives
 * it. For officers only: the store answers everyone else with nothing.
 */
export async function reportsForOfficer(ctx: Ctx): Promise<{ drafts: ReportSummary[]; ready: ReportSummary[]; filed: ReportSummary[] }> {
  await requireOfficerView(ctx)
  const pack = await packFor(ctx)
  const all = await summarise(ctx, await ctx.store.reports.list(storeCaller(ctx), ctx.orgId), pack)
  return {
    drafts: all.filter((item) => item.status === 'draft').sort(byDeadline),
    ready: all.filter((item) => item.status === 'ready').sort(byDeadline),
    filed: all.filter((item) => item.status === 'filed').sort((a, b) => ((a.filedAt ?? '') < (b.filedAt ?? '') ? 1 : -1)),
  }
}

export const reportForOfficerInput = z.object({ reportId: z.string().min(1) })
export type ReportForOfficerInput = z.input<typeof reportForOfficerInput>

export interface ReportView extends ReportSummary {
  description: string | null
  /** Why the report exists: each trigger in the pack's words, with its source. */
  triggers: { triggerId: string; explanation: string; source: SourceView | null }[]
  /** The source of the deadline the chip counts, when the pack gives one. Null when it gives none. */
  deadlineSource: SourceView | null
  /** Other periods the sources state for the same report. */
  otherDeadlines: { text: string; source: SourceView }[]
  gapList: { code: string; text: string; openQuestion: number | null }[]
  /** The officer's own grounds, for a report they raised. */
  grounds: string | null
  /** What the pack says must happen after a match call, when the report came from one. */
  sanctionsActions: { text: string; withinHours: number | null; source: SourceView | null }[]
  /** Where the report is filed, as the sources say. Null when no source read names it. */
  platform: { name: string; text: string; source: SourceView } | null
  documents: { appliesTo: string; text: string; source: SourceView }[]
  hold: { workingDays: number; text: string; source: SourceView } | null
  /** The facts on record that the officer copies into the form. The form's own fields are not confirmed (open question 10). */
  record: {
    deal: { community: string | null; unit: string | null; emirate: string | null; reference: string | null; type: 'sale' | 'purchase'; tenure: string; priceAed: number | null } | null
    parties: { partyId: string; name: string; kind: string; side: 'buyer' | 'seller' | null; residenceCountry: string | null; nationalityCountry: string | null }[]
    payments: { id: string; method: string; amountAed: number; paidOn: string | null; payer: string | null; thirdPartyPayer: boolean; virtualAssetConversion: string; inTrigger: boolean }[]
  }
  filing: { goamlReference: string | null; filedAt: string; goamlFiledOn: string | null; filedBy: ActorView } | null
  events: { id: string; at: string; actor: ActorView; summary: string; hash: string }[]
  canDecide: boolean
}

function asRecords(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value) ? value.filter((item): item is Record<string, unknown> => typeof item === 'object' && item !== null) : []
}
const text = (value: unknown): string => (typeof value === 'string' ? value : '')

/**
 * One report as the officer works on it: why it exists, its deadline and
 * where that deadline comes from, what is still unsettled, and the facts on
 * record to copy into the form. Nothing here files anything: the officer
 * files in the FIU's system and records the reference (markReportFiled).
 */
export async function reportForOfficer(ctx: Ctx, input: ReportForOfficerInput): Promise<ReportView> {
  await requireOfficerView(ctx)
  const data = parse(reportForOfficerInput, input)
  const report = await ctx.store.reports.get(storeCaller(ctx), ctx.orgId, data.reportId)
  if (report === null) throw notFound()
  const pack = await packFor(ctx)
  const [summary] = await summarise(ctx, [report], pack)
  if (summary === undefined) throw notFound()
  const def = pack.reportTypes.find((item) => item.code === report.type)
  const trigger = pack.triggers.find((item) => item.id === report.triggerRuleId)

  const deal = report.dealId ? await ctx.store.deals.get(ctx.orgId, report.dealId) : null
  const dealParties = deal ? await ctx.store.dealParties.list(ctx.orgId, { dealId: deal.id }) : []
  const partyIds = [...new Set([...dealParties.map((row) => row.partyId), ...(report.partyId ? [report.partyId] : [])])]
  const parties: ReportView['record']['parties'] = []
  for (const id of partyIds) {
    const party = await ctx.store.parties.get(ctx.orgId, id)
    if (party) parties.push({ partyId: party.id, name: party.displayName, kind: party.kind, side: dealParties.find((row) => row.partyId === id)?.side ?? null, residenceCountry: party.residenceCountry, nationalityCountry: party.nationalityCountry })
  }
  const inTrigger = new Set(Array.isArray(report.payload['paymentIds']) ? (report.payload['paymentIds'] as unknown[]).map(String) : [])
  const payments = deal ? await ctx.store.payments.list(ctx.orgId, { dealId: deal.id }) : []

  const filings = newestFirst(await ctx.store.reportFilings.list(storeCaller(ctx), ctx.orgId, { reportId: report.id }))
  const filing = filings[0]
  const all = (await ctx.store.events.list(storeCaller(ctx), ctx.orgId)) as EventRecord[]
  const about = new Set([report.id, ...filings.map((row) => row.id)])
  const events = all.filter((event) => about.has(event.subjectId))

  return {
    ...summary,
    description: def?.description ?? null,
    triggers: asRecords(report.payload['triggers']).map((item) => ({ triggerId: text(item['triggerId']), explanation: text(item['explanation']), source: storedSourceView(item['source']) })),
    deadlineSource: trigger?.deadline ? sourceView(trigger.deadlineSource ?? trigger.source) : null,
    otherDeadlines: (trigger?.otherStatedDeadlines ?? []).map((item) => ({ text: item.text, source: sourceView(item.source) })),
    gapList: asRecords(report.payload['gaps']).map((item) => ({ code: text(item['code']), text: text(item['text']), openQuestion: typeof item['openQuestion'] === 'number' ? item['openQuestion'] : null })),
    grounds: typeof report.payload['grounds'] === 'string' ? report.payload['grounds'] : null,
    sanctionsActions: asRecords(report.payload['sanctionsActions']).map((item) => ({ text: text(item['text']), withinHours: typeof item['withinHours'] === 'number' ? item['withinHours'] : null, source: storedSourceView(item['source']) })),
    platform: def?.platform ? { name: def.platform.name, text: def.platform.text, source: sourceView(def.platform.source) } : null,
    documents: (def?.requiredDocuments ?? []).map((item) => ({ appliesTo: item.appliesTo, text: item.text, source: sourceView(item.source) })),
    hold: def?.holdAfterReporting ? { workingDays: def.holdAfterReporting.workingDays, text: def.holdAfterReporting.text, source: sourceView(def.holdAfterReporting.source) } : null,
    record: {
      deal: deal ? { community: deal.community, unit: deal.unit, emirate: deal.emirate, reference: deal.permitOrTitleReference, type: deal.type, tenure: deal.tenure, priceAed: deal.priceAed } : null,
      parties,
      payments: payments.map((row) => ({
        id: row.id,
        method: row.method,
        amountAed: row.amountAed,
        paidOn: row.paidOn,
        payer: parties.find((party) => party.partyId === row.payerPartyId)?.name ?? null,
        thirdPartyPayer: row.thirdPartyPayer,
        virtualAssetConversion: row.virtualAssetConversion,
        inTrigger: inTrigger.has(row.id),
      })),
    },
    filing: filing ? { goamlReference: filing.goamlReference, filedAt: filing.filedAt, goamlFiledOn: filing.goamlFiledOn ?? null, filedBy: actorView(filing.filedBy) } : null,
    events: events.map((event) => ({ id: event.hash, at: event.at, actor: actorView(event.actor), summary: event.summary, hash: event.hash })),
    canDecide: await mayDecide(ctx),
  }
}

export interface ReportSubjects {
  deals: (DealRef & { parties: string[] })[]
  parties: { partyId: string; name: string }[]
  /** The report types an officer raises on their own judgement, as the pack names them. */
  types: { code: 'STR' | 'SAR'; name: string; description: string | null }[]
  canDecide: boolean
}

/**
 * What an officer can raise a report about: the organisation's deals and
 * parties, and the report types the pack leaves to the officer's judgement.
 * For officers only, so that nobody else learns that the form exists.
 */
export async function reportSubjects(ctx: Ctx): Promise<ReportSubjects> {
  await requireOfficerView(ctx)
  const types = await officerRaisedTypes(ctx)
  const places = await partyPlaces(ctx)
  const parties = await ctx.store.parties.list(ctx.orgId)
  const links = await ctx.store.dealParties.list(ctx.orgId)
  return {
    deals: places.deals.map((deal) => ({
      ...dealRef(deal),
      parties: links.filter((row) => row.dealId === deal.id).map((row) => parties.find((party) => party.id === row.partyId)?.displayName ?? '').filter((name) => name !== ''),
    })),
    parties: parties.map((party) => ({ partyId: party.id, name: party.displayName })),
    types,
    canDecide: await mayDecide(ctx),
  }
}

/** The report types the pack leaves to the officer's judgement (STR, SAR), as the pack names them. */
async function officerRaisedTypes(ctx: Ctx): Promise<ReportSubjects['types']> {
  const pack = await packFor(ctx)
  const types: ReportSubjects['types'] = []
  for (const code of ['STR', 'SAR'] as const) {
    const def = pack.reportTypes.find((item) => item.code === code)
    if (def) types.push({ code, name: def.name, description: def.description ?? null })
  }
  return types
}

export interface ReportTypesForOfficer {
  types: ReportSubjects['types']
  canDecide: boolean
}

/**
 * What "Raise a report" on a decision or party page needs: the report types
 * the officer may raise, and whether this person may raise one. The subject
 * is the page's own record. For officers only, like reportSubjects, so that
 * nobody else learns that the form exists.
 */
export async function reportTypesForOfficer(ctx: Ctx): Promise<ReportTypesForOfficer> {
  await requireOfficerView(ctx)
  return { types: await officerRaisedTypes(ctx), canDecide: await mayDecide(ctx) }
}
