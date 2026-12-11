/**
 * What the identity provider holds about a party, for compliance only: the
 * checks at the provider, the provider's own view of each screening hit, its
 * monitoring alerts and the documents copied from it for a report.
 *
 * Every read here starts with requireOfficerView (officer, deputy, owner, or
 * an assigned managed officer). An agent, a viewer, a link holder, a
 * developer or a system actor is refused before anything is read, and the
 * officer-only events these screens are built from are hidden from them by
 * the store as well (rule 3: a screening hit, a held check or a copy made for
 * a report would tell them a report may exist).
 *
 * Nothing here decides anything. The provider's call on a hit is shown as its
 * view, never applied (open question 135).
 */
import { hashCanonical, packDocumentsForParty, sha256Hex, type CandidateMatch, type EventRecord, type PartyRow, type ReportRow, type ScreeningRow } from '@identlayer/core'
import { z } from 'zod'
import { listLabel, mayPrepare, newestFirst, partyPlaces, requireOfficerHere, requireOfficerView, type ListLabel } from './_console'
import { emit, notFound, packFor, parse, partyFor, storeCaller, UseCaseError, type Ctx } from './_ctx'
import { linkProviderOwners, type OwnerLinkOptions } from './_providerOwners'
import { PROVIDER_LIST_PREFIX } from './runScreening'
import { providerCopyManifestPath } from './providerScreening'

/** Officer-only and provider events the screen lists, newest first. */
export const PROVIDER_TIMELINE_KINDS = [
  'verification.held_for_officer',
  'verification.not_started',
  'verification.provider_changed',
  'verification.owner_linked',
  'verification.owner_link_retried',
  'verification.owner_link_failed',
  'screening.provider_refreshed',
  'screening.monitoring_alert',
  'screening.provider_refresh_superseded',
  'screening.provider_not_available',
  'document.copied_from_provider',
  'document.not_at_provider',
] as const
export type ProviderTimelineKind = (typeof PROVIDER_TIMELINE_KINDS)[number]

export interface ProviderCheckView {
  id: string
  provider: string
  /** The provider's applicant id. Officer only. */
  providerReference: string | null
  level: string | null
  status: string
  reviewAnswer: string | null
  rejectType: 'RETRY' | 'FINAL' | null
  startedAt: string
}

export interface ProviderCandidateView {
  listEntryReference: string
  entryName: string
  list: ListLabel
  score: number
  band: CandidateMatch['band']
  /** What the provider said about the hit: its view, never applied. */
  provider: NonNullable<CandidateMatch['provider']>
}

export interface ProviderScreeningView {
  id: string
  list: ListLabel
  result: string
  candidates: number
  recordedAt: string
  /** When the answer was read from the provider. Null on rows written before it was kept. */
  observedAt: string | null
}

export interface CopiedDocumentView {
  sha256: string
  idDocType: string | null
  idDocSubType: string | null
  country: string | null
  packDocumentIds: string[]
  reportId: string
  copiedAt: string
  /** False when the record of the copy no longer matches its event: shown, never opened. */
  intact: boolean
}

export interface ProviderPartyView {
  partyId: string
  provider: string
  simulated: boolean
  /** The party's applicant id at the provider, or null before a check. */
  providerReference: string | null
  checks: ProviderCheckView[]
  candidates: ProviderCandidateView[]
  screenings: ProviderScreeningView[]
  timeline: Array<{ kind: ProviderTimelineKind; summary: string; at: string }>
  documents: CopiedDocumentView[]
  /** Reports the pack asks this party's documents for, which an officer may copy them for. Empty for someone who may not prepare. */
  copyFor: Array<{ reportId: string; type: string; status: ReportRow['status']; documents: number }>
  /** Whether "Try the owner link again" is offered: the party has a company or owners and the provider links them. */
  canRetryOwnerLinks: boolean
}

export const providerViewInput = z.object({ partyId: z.string().min(1).max(200) })
export type ProviderViewInput = z.input<typeof providerViewInput>

const TIMELINE = new Set<string>(PROVIDER_TIMELINE_KINDS)

const isProviderScreening = (row: ScreeningRow): boolean => row.listId.startsWith(PROVIDER_LIST_PREFIX) || (typeof row.providerObservedAt === 'string' && row.providerObservedAt.length > 0)

/** The reports the pack asks this party's documents for: about the party, its company or a deal they are on. */
async function reportsNeedingCopies(ctx: Ctx, party: PartyRow): Promise<Array<{ report: ReportRow; packDocumentIds: string[] }>> {
  const pack = await packFor(ctx)
  const places = await partyPlaces(ctx)
  const root = places.rootOf(party.id)
  const dealIds = new Set(places.dealsOf(root).map((deal) => deal.id))
  const reports = (await ctx.store.reports.list(storeCaller(ctx), ctx.orgId)).filter(
    (report) => report.partyId === party.id || report.partyId === root || (report.dealId !== null && dealIds.has(report.dealId)),
  )
  const ownerRoles = (await ctx.store.partyLinks.list(ctx.orgId, { childPartyId: party.id })).map((link) => link.role)
  const out: Array<{ report: ReportRow; packDocumentIds: string[] }> = []
  for (const report of reports) {
    const type = pack.reportTypes.find((item) => item.code === report.type)
    const packDocumentIds = packDocumentsForParty(type?.requiredDocuments ?? [], { kind: party.kind, ownerRoles })
    if (packDocumentIds.length > 0) out.push({ report, packDocumentIds })
  }
  return out
}

/** Each copy on the party's record, read back from its manifest and checked against its event's hash. */
async function copiedDocumentsFor(ctx: Ctx, partyId: string, events: readonly EventRecord[]): Promise<Array<CopiedDocumentView & { path: string | null }>> {
  const out: Array<CopiedDocumentView & { path: string | null }> = []
  for (const event of events) {
    if (event.kind !== 'document.copied_from_provider' || event.subjectId !== partyId) continue
    const bytes = await ctx.gateways.storage.get(providerCopyManifestPath(ctx.orgId, partyId, event.payloadHash))
    let manifest: Record<string, unknown> | null = null
    if (bytes !== null) {
      try {
        const parsed = JSON.parse(new TextDecoder().decode(bytes)) as unknown
        if (typeof parsed === 'object' && parsed !== null && hashCanonical(parsed) === event.payloadHash) manifest = parsed as Record<string, unknown>
      } catch {
        manifest = null
      }
    }
    const text = (key: string): string | null => (manifest !== null && typeof manifest[key] === 'string' ? (manifest[key] as string) : null)
    const sha256 = text('sha256')
    const path = text('path')
    /* A path outside this party's own folder is not this party's copy. */
    const ownPath = path !== null && sha256 !== null && path.startsWith(`provider-documents/${ctx.orgId}/${partyId}/${sha256}.`)
    out.push({
      sha256: sha256 ?? event.payloadHash,
      idDocType: text('idDocType'),
      idDocSubType: text('idDocSubType'),
      country: text('country'),
      packDocumentIds: manifest !== null && Array.isArray(manifest['packDocumentIds']) ? (manifest['packDocumentIds'] as unknown[]).filter((id): id is string => typeof id === 'string') : [],
      reportId: text('reportId') ?? '',
      copiedAt: text('copiedAt') ?? event.at,
      intact: manifest !== null && ownPath,
      path: manifest !== null && ownPath ? path : null,
    })
  }
  return out
}

async function partyEvents(ctx: Ctx, partyId: string): Promise<EventRecord[]> {
  return ((await ctx.store.events.list(storeCaller(ctx), ctx.orgId, { subjectType: 'party', subjectId: partyId })) as EventRecord[]).filter((event) => typeof event.payloadHash === 'string')
}

/** The provider panel on a party's console page. */
export async function providerViewForOfficer(ctx: Ctx, input: ProviderViewInput): Promise<ProviderPartyView> {
  await requireOfficerView(ctx)
  const data = parse(providerViewInput, input)
  const party = await partyFor(ctx, data.partyId)
  const identity = ctx.gateways.identity
  const pack = await packFor(ctx)

  const checks = newestFirst(await ctx.store.verifications.list(ctx.orgId, { partyId: party.id })).map((row) => ({
    id: row.id,
    provider: row.provider,
    providerReference: row.providerReference,
    level: row.level,
    status: row.status,
    reviewAnswer: row.reviewAnswer,
    rejectType: row.rejectType ?? null,
    startedAt: row.createdAt,
  }))

  const screenings = newestFirst((await ctx.store.screenings.list(ctx.orgId, { partyId: party.id })).filter(isProviderScreening))
  const latestByList = new Map<string, ScreeningRow>()
  for (const row of screenings) if (!latestByList.has(row.listId)) latestByList.set(row.listId, row)
  const candidates: ProviderCandidateView[] = []
  for (const row of latestByList.values()) {
    for (const match of row.matches) {
      if (match.provider === undefined) continue
      candidates.push({ listEntryReference: match.listEntryRef, entryName: match.matchedEntryName, list: listLabel(pack, match.listId ?? row.listId), score: match.score, band: match.band, provider: match.provider })
    }
  }

  const events = await partyEvents(ctx, party.id)
  const timeline = [...events]
    .filter((event) => TIMELINE.has(event.kind))
    .sort((a, b) => b.seq - a.seq)
    .map((event) => ({ kind: event.kind as ProviderTimelineKind, summary: event.summary, at: event.at }))

  const documents = (await copiedDocumentsFor(ctx, party.id, events)).map(({ path: _path, ...rest }) => rest)
  const mayPrepareHere = mayPrepare(ctx)
  const copyFor =
    mayPrepareHere && identity.fetchDocuments !== undefined && party.sumsubApplicantId !== null
      ? (await reportsNeedingCopies(ctx, party)).map(({ report, packDocumentIds }) => ({ reportId: report.id, type: report.type, status: report.status, documents: packDocumentIds.length }))
      : []
  const links = await ctx.store.partyLinks.list(ctx.orgId)
  const hasStructure = links.some((link) => link.childPartyId === party.id || link.parentPartyId === party.id)

  return {
    partyId: party.id,
    provider: identity.provider,
    simulated: identity.simulated,
    providerReference: party.sumsubApplicantId,
    checks,
    candidates,
    screenings: screenings.map((row) => ({
      id: row.id,
      list: listLabel(pack, row.listId),
      result: row.result,
      candidates: row.matches.length,
      recordedAt: row.createdAt,
      observedAt: typeof row.providerObservedAt === 'string' ? row.providerObservedAt : null,
    })),
    timeline,
    documents,
    copyFor,
    canRetryOwnerLinks: mayPrepareHere && identity.linkOwner !== undefined && party.sumsubApplicantId !== null && hasStructure,
  }
}

export const providerMatchInput = z.object({ partyId: z.string().min(1).max(200), listEntryReference: z.string().min(1).max(400) })
export type ProviderMatchInput = z.input<typeof providerMatchInput>

/** The provider's view of one hit, for the match page. Null when the hit is not one the provider returned. */
export async function providerMatchForOfficer(ctx: Ctx, input: ProviderMatchInput): Promise<(NonNullable<CandidateMatch['provider']> & { screenedAt: string; observedAt: string | null }) | null> {
  await requireOfficerView(ctx)
  const data = parse(providerMatchInput, input)
  const party = await partyFor(ctx, data.partyId)
  for (const row of newestFirst(await ctx.store.screenings.list(ctx.orgId, { partyId: party.id }))) {
    const match = row.matches.find((item) => item.listEntryRef === data.listEntryReference && item.provider !== undefined)
    if (match?.provider !== undefined) return { ...match.provider, screenedAt: row.createdAt, observedAt: typeof row.providerObservedAt === 'string' ? row.providerObservedAt : null }
  }
  return null
}

export interface ProviderAlertView {
  partyId: string
  partyName: string
  summary: string
  at: string
  kind: 'screening.monitoring_alert' | 'screening.provider_refresh_superseded'
}

/** The provider's monitoring alerts across the organisation, newest first, for the monitoring page. */
export async function providerAlertsForOfficer(ctx: Ctx): Promise<{ provider: string; simulated: boolean; alerts: ProviderAlertView[] }> {
  await requireOfficerView(ctx)
  const events = (await ctx.store.events.list(storeCaller(ctx), ctx.orgId, { subjectType: 'party', kind: 'screening.monitoring_alert' })) as EventRecord[]
  const parties = new Map((await ctx.store.parties.list(ctx.orgId)).map((party) => [party.id, party.displayName]))
  const alerts = [...events]
    .sort((a, b) => b.seq - a.seq)
    .flatMap((event) => {
      const name = parties.get(event.subjectId)
      return name === undefined ? [] : [{ partyId: event.subjectId, partyName: name, summary: event.summary, at: event.at, kind: 'screening.monitoring_alert' as const }]
    })
  return { provider: ctx.gateways.identity.provider, simulated: ctx.gateways.identity.simulated, alerts }
}

export const providerDocumentForOfficerInput = z.object({ partyId: z.string().min(1).max(200), sha256: z.string().regex(/^[0-9a-f]{64}$/) })
export type ProviderDocumentForOfficerInput = z.input<typeof providerDocumentForOfficerInput>

const TYPE_BY_EXTENSION: Readonly<Record<string, string>> = { jpg: 'image/jpeg', png: 'image/png', pdf: 'application/pdf' }

/**
 * One document copied from the provider, for compliance. It must be a copy
 * this party's record holds (a `document.copied_from_provider` event whose
 * manifest matches its hash), at this organisation's and this party's path,
 * and its bytes must match the hash in its name. Each read is written first
 * as an officer-only `document.read` event, as for an upload.
 */
export async function providerDocumentForOfficer(ctx: Ctx, input: ProviderDocumentForOfficerInput): Promise<{ fileName: string; contentType: string; bytes: Uint8Array; sha256: string }> {
  await requireOfficerView(ctx)
  const data = parse(providerDocumentForOfficerInput, input)
  const party = await partyFor(ctx, data.partyId)
  const copies = await copiedDocumentsFor(ctx, party.id, await partyEvents(ctx, party.id))
  const copy = copies.find((item) => item.intact && item.sha256 === data.sha256 && item.path !== null)
  if (copy === undefined || copy.path === null) throw notFound()
  const extension = copy.path.slice(copy.path.lastIndexOf('.') + 1)
  const contentType = TYPE_BY_EXTENSION[extension]
  if (contentType === undefined) throw notFound()
  const bytes = await ctx.gateways.storage.get(copy.path)
  if (bytes === null) throw notFound()
  if (sha256Hex(bytes) !== data.sha256) throw new UseCaseError('blocked', 'This document no longer matches the record made when it was copied')
  await emit(ctx, {
    subjectType: 'party',
    subjectId: party.id,
    kind: 'document.read',
    summary: 'Document copied from the identity provider read by compliance',
    payload: { path: copy.path, sha256: data.sha256 },
    officerOnly: true,
  })
  return { fileName: `${data.sha256.slice(0, 16)}.${extension}`, contentType, bytes, sha256: data.sha256 }
}

export const retryOwnerLinksInput = z.object({ partyId: z.string().min(1).max(200) })
export type RetryOwnerLinksInput = z.input<typeof retryOwnerLinksInput>

/**
 * "Try the owner link again": an officer asks for the party's company and
 * owner links at the provider to be made again. The provider is read first,
 * so an owner already linked is not linked twice; each try is an event on
 * the company, as when the check started. Prepares; decides nothing.
 */
export async function retryOwnerLinks(ctx: Ctx, input: RetryOwnerLinksInput, options: OwnerLinkOptions & { before?: () => Promise<void> } = {}) {
  await requireOfficerHere(ctx)
  const data = parse(retryOwnerLinksInput, input)
  const party = await partyFor(ctx, data.partyId)
  if (ctx.gateways.identity.linkOwner === undefined || party.sumsubApplicantId === null) {
    throw new UseCaseError('blocked', 'The identity provider has no check for this party to link.')
  }
  /*
   * Work a caller records once every check above has passed and before the
   * provider is called: the desk's line (throughDeskBeforeProvider in
   * deskConsole.ts). A refusal above writes nothing on either record.
   */
  await options.before?.()
  return linkProviderOwners(ctx, party, party.sumsubApplicantId, options)
}
