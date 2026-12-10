import { canonicalJson, hashCanonical, packDocumentsForParty, sha256Hex, StaleProviderScreeningError } from '@identlayer/core'
import { z } from 'zod'
import { actorId, emit, notFound, notPermitted, packFor, parse, partyFor, storeCaller, UseCaseError, type Ctx } from './_ctx'
import { partyPlaces, requireOfficerHere } from './_console'
import { PROVIDER_LIST_PREFIX, type WithinWrite } from './runScreening'
import { holdStorageWrites } from '../gateways/storage'

export const refreshProviderScreeningInput = z.object({
  partyId: z.string().min(1),
  /** `review`: the provider finished its review. `ongoing_aml`: its ongoing monitoring changed something. */
  reason: z.enum(['review', 'ongoing_aml']),
})
export type RefreshProviderScreeningInput = z.input<typeof refreshProviderScreeningInput>

/**
 * Read the provider's screening again and record it: after the provider's
 * review (its screening runs as part of the check, so it may not exist when
 * the party submits), and when its ongoing monitoring says something changed.
 *
 * Run by the provider's webhook (a system actor) or by an officer. The
 * provider's answer is set against the last one and the match decisions on
 * record by the system port, which raises an officer-only monitoring alert
 * for a new candidate or a changed entry. Nothing here decides a match, and
 * the answer is the same whatever was found.
 */
export async function refreshProviderScreening(ctx: Ctx, input: RefreshProviderScreeningInput) {
  if (ctx.caller.kind === 'link') throw notPermitted()
  if (ctx.caller.kind === 'user') await requireOfficerHere(ctx)
  const data = parse(refreshProviderScreeningInput, input)
  const party = await partyFor(ctx, data.partyId)
  const provider = await ctx.gateways.identity.screen({
    partyId: party.id,
    partyKind: party.kind,
    providerReference: party.sumsubApplicantId,
    names: [party.displayName],
  })
  /* The provider's call is above, outside the write. */
  const observedAt = provider.status === 'completed' ? (provider.observedAt ?? null) : null
  /* On the record, officer only: this read was older than one already kept, so the newer answer stands and nothing else was written. */
  const superseded = () =>
    emit(ctx, {
      subjectType: 'party',
      subjectId: party.id,
      kind: 'screening.provider_refresh_superseded',
      summary: 'Provider screening read again, but a newer answer was already on record',
      payload: { provider: provider.provider, prompt: data.reason, observedAt },
      officerOnly: true,
    })
  try {
    await ctx.system.atomically(async () => {
      if (provider.status === 'not_available') {
        await emit(ctx, {
          subjectType: 'party',
          subjectId: party.id,
          kind: 'screening.provider_not_available',
          summary: 'Provider screening was not recorded, so screening is incomplete',
          payload: { reason: provider.reason, prompt: data.reason },
          officerOnly: true,
        })
        return
      }
      const outcome = await ctx.system.recordProviderScreeningRefresh(ctx.orgId, {
        partyId: party.id,
        provider: provider.provider,
        listsCovered: provider.listsCovered,
        listId: `${PROVIDER_LIST_PREFIX}${provider.provider}`,
        listVersionHash: provider.resultHash,
        matches: provider.matches,
        reason: data.reason,
        observedAt,
        actor: actorId(ctx),
        at: ctx.now,
      })
      if (outcome === 'superseded') await superseded()
    })
  } catch (error) {
    /* Two refreshes at once: the other wrote a newer answer between our check and our write, and the store refused ours. */
    if (!(error instanceof StaleProviderScreeningError)) throw error
    await superseded()
  }
  return { refreshed: true as const }
}

export const copyProviderDocumentsInput = z.object({
  partyId: z.string().min(1),
  /** The report whose required documents the copies are for. It must be about this party or its deal. */
  reportId: z.string().min(1),
})
export type CopyProviderDocumentsInput = z.input<typeof copyProviderDocumentsInput>

const EXTENSION_BY_TYPE: Readonly<Record<string, string>> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'application/pdf': 'pdf' }

/** Where the record of one copy is kept: by organisation, party and the hash of the copy event's payload. */
export function providerCopyManifestPath(orgId: string, partyId: string, payloadHash: string): string {
  return `provider-documents/${orgId}/${partyId}/copies/${payloadHash}.json`
}

/** Where a provider's copy of a party's document is kept: by organisation, party and content hash, as uploads are. */
export function providerDocumentPath(orgId: string, partyId: string, sha256: string, contentType: string | null): string {
  const extension = EXTENSION_BY_TYPE[(contentType ?? '').split(';')[0]?.trim().toLowerCase() ?? ''] ?? 'bin'
  return `provider-documents/${orgId}/${partyId}/${sha256}.${extension}`
}

/**
 * Copy a party's identity documents from the provider into our own storage,
 * only where the sector pack asks for them: the report's type must list
 * documents (`requiredDocuments`) that this party's documents answer
 * (packDocumentsForParty in core). Brief, section 12: "Copy documents into our
 * storage only where the sector pack requires it."
 *
 * An officer prepares this; it decides nothing. Each stored copy is an
 * officer-only event on the party (it is made for a report), with the path and
 * hash. The provider's call comes first, outside any write; then, in one
 * write, the events and only after them the bytes and manifests (held until
 * then); a copy stored twice lands on the same path.
 */
export async function copyProviderDocuments(ctx: Ctx, input: CopyProviderDocumentsInput, options: WithinWrite = {}) {
  await requireOfficerHere(ctx)
  const data = parse(copyProviderDocumentsInput, input)
  const party = await partyFor(ctx, data.partyId)
  const report = await ctx.store.reports.get(storeCaller(ctx), ctx.orgId, data.reportId)
  if (report === null) throw notFound()
  const places = await partyPlaces(ctx)
  const root = places.rootOf(party.id)
  const onDeal = report.dealId !== null && places.dealsOf(root).some((deal) => deal.id === report.dealId)
  if (!(report.partyId === party.id || report.partyId === root || onDeal)) throw notFound()

  const pack = await packFor(ctx)
  const type = pack.reportTypes.find((item) => item.code === report.type)
  const ownerRoles = (await ctx.store.partyLinks.list(ctx.orgId, { childPartyId: party.id })).map((link) => link.role)
  const packDocumentIds = packDocumentsForParty(type?.requiredDocuments ?? [], { kind: party.kind, ownerRoles })
  if (packDocumentIds.length === 0) {
    throw new UseCaseError('blocked', 'The sector pack asks for no document from this party for this report, so nothing is copied.')
  }
  const fetchDocuments = ctx.gateways.identity.fetchDocuments
  if (fetchDocuments === undefined || party.sumsubApplicantId === null) {
    throw new UseCaseError('blocked', 'The identity provider holds no documents for this party.')
  }
  const documents = await fetchDocuments.call(ctx.gateways.identity, { providerReference: party.sumsubApplicantId, packDocumentIds })
  /*
   * The copies and their manifests are held and put in storage only once
   * their events are written, inside the same write (hardening pass, as the
   * desk's held writes in deskConsole.ts): a write that fails leaves no copied
   * document or manifest in storage with no event. Flushed before `within`,
   * so through the desk they pass into the desk's own held storage, which
   * puts them after the desk's line.
   */
  const held = holdStorageWrites(ctx.gateways.storage)
  const storage = held.storage
  const stored: Array<{ path: string; sha256: string; packDocumentIds: string[]; providerImageId: string; idDocType: string | null; idDocSubType: string | null; country: string | null }> = []
  for (const document of documents) {
    const sha256 = sha256Hex(document.bytes)
    const path = providerDocumentPath(ctx.orgId, party.id, sha256, document.contentType)
    const put = await storage.put({ path, bytes: document.bytes, ...(document.contentType !== null ? { contentType: document.contentType } : {}) })
    stored.push({ path: put.path, sha256: put.sha256, packDocumentIds: document.packDocumentIds, providerImageId: document.providerImageId, idDocType: document.idDocType, idDocSubType: document.idDocSubType, country: document.country })
  }
  /*
   * An event keeps only the hash of its payload ("The payload itself is
   * stored elsewhere", core events.ts). For a copy, elsewhere is a manifest
   * in the same private storage, named by that hash, held here and put in
   * storage in the event's own write: the officer's screen finds each copy
   * from its event and checks the manifest against the event's hash
   * (copiedDocumentsFor).
   */
  const payloads = stored.map((item) => ({ ...item, reportId: report.id, provider: ctx.gateways.identity.provider, copiedAt: ctx.now.toISOString() }))
  for (const payload of payloads) {
    await storage.put({ path: providerCopyManifestPath(ctx.orgId, party.id, hashCanonical(payload)), bytes: new TextEncoder().encode(canonicalJson(payload)), contentType: 'application/json' })
  }
  await ctx.system.atomically(async () => {
    for (const payload of payloads) {
      await emit(ctx, {
        subjectType: 'party',
        subjectId: party.id,
        kind: 'document.copied_from_provider',
        summary: 'Document copied from the identity provider for a report',
        payload,
        officerOnly: true,
      })
    }
    const missing = packDocumentIds.filter((id) => !stored.some((item) => item.packDocumentIds.includes(id)))
    if (missing.length > 0) {
      await emit(ctx, {
        subjectType: 'party',
        subjectId: party.id,
        kind: 'document.not_at_provider',
        summary: missing.length === 1 ? 'One document the report needs was not found at the identity provider' : `${missing.length} documents the report needs were not found at the identity provider`,
        payload: { reportId: report.id, packDocumentIds: missing },
        officerOnly: true,
      })
    }
    /* The files, once their events are in this write. */
    await held.flush()
    /* The desk's line, when the copy is made through the desk: in this write, after the provider's call. */
    await options.within?.()
  })
  return { copied: stored.length, missing: packDocumentIds.filter((id) => !stored.some((item) => item.packDocumentIds.includes(id))) }
}
