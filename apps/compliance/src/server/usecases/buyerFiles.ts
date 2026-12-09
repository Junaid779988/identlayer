import { buildManifest, verifyManifest, type EventRecord } from '@identlayer/core'
import { z } from 'zod'
import { emit, notFound, notPermitted, parse, requireNamedOfficer, requireOfficer, requireUser, storeCaller, UseCaseError, type Ctx } from './_ctx'
import { agentDealView } from './dealStatusForAgent'
import { CONSENT_EVENT_KIND } from './recordConsent'

/**
 * Buyer files: the minimum needed for the developer portal to have something
 * real to show. The PDF, the web view and the tamper test belong to M5.
 *
 * A buyer file holds what a developer may see and nothing more: the property,
 * the buyer's name, the status the agent sees, and which checks were done.
 * It never holds screening results, risk reasons, decisions' wording or
 * anything about a report.
 */

export const issueBuyerFileInput = z.object({ dealId: z.string().min(1), partyId: z.string().min(1) })
export type IssueBuyerFileInput = z.input<typeof issueBuyerFileInput>

export interface BuyerFileSummary {
  brokerage: string
  community: string | null
  unit: string | null
  buyer: string
  status: 'with_compliance' | 'cleared' | 'declined'
  issuedAt: string
}

const encode = (value: unknown): Uint8Array => new TextEncoder().encode(JSON.stringify(value, null, 2))

export async function issueBuyerFile(ctx: Ctx, input: IssueBuyerFileInput) {
  requireOfficer(ctx)
  const data = parse(issueBuyerFileInput, input)
  const deal = await ctx.store.deals.get(ctx.orgId, data.dealId)
  if (deal === null) throw notFound()
  const view = await agentDealView(ctx, deal)
  const party = view.parties.find((item) => item.partyId === data.partyId)
  if (party === undefined) throw notFound()
  const org = await ctx.system.publicOrganisation(ctx.orgId)

  const summary: BuyerFileSummary = {
    brokerage: org?.name ?? '',
    community: deal.community,
    unit: deal.unit,
    buyer: party.displayName,
    status: view.status,
    issuedAt: ctx.now.toISOString(),
  }
  const sources = [
    { path: 'summary.json', bytes: encode(summary) },
    { path: 'checks.json', bytes: encode({ steps: party.steps }) },
  ]
  const manifest = buildManifest(sources)
  const storagePath = `files/${ctx.orgId}/${manifest.rootHash}`
  for (const source of sources) await ctx.gateways.storage.put({ path: `${storagePath}/${source.path}`, bytes: source.bytes, contentType: 'application/json' })

  const file = await ctx.store.files.append(ctx.orgId, {
    kind: 'buyer_file',
    subjectId: party.partyId,
    manifest,
    rootHash: manifest.rootHash,
    storagePath,
    retainUntil: null,
  })
  await emit(ctx, {
    subjectType: 'party',
    subjectId: party.partyId,
    kind: 'file.issued',
    summary: 'Buyer file issued',
    payload: { fileId: file.id, rootHash: manifest.rootHash, dealId: deal.id },
  })
  return { file }
}

export const shareBuyerFileInput = z.object({ fileId: z.string().min(1), toOrgId: z.string().min(1) })
export type ShareBuyerFileInput = z.input<typeof shareBuyerFileInput>

/** "Share with developer". Refused unless the buyer themselves consented to it through their link. */
export async function shareBuyerFile(ctx: Ctx, input: ShareBuyerFileInput) {
  const officer = await requireNamedOfficer(ctx)
  const data = parse(shareBuyerFileInput, input)
  if ((await ctx.system.organisationType(data.toOrgId)) !== 'developer') {
    throw new UseCaseError('invalid_input', 'A buyer file can be shared with a developer only', ['toOrgId'])
  }
  const file = await ctx.store.files.get(ctx.orgId, data.fileId)
  if (file === null || file.kind !== 'buyer_file') throw notFound()
  const events = (await ctx.store.events.list(storeCaller(ctx), ctx.orgId, {
    subjectType: 'party',
    subjectId: file.subjectId,
    kind: CONSENT_EVENT_KIND.share_with_developer,
  })) as EventRecord[]
  const consent = events[events.length - 1]
  if (consent === undefined) throw new UseCaseError('blocked', 'The buyer has not consented to sharing this file', ['Ask the buyer to consent through their link.'])
  const share = await ctx.store.shares.append(ctx.orgId, { fileId: file.id, toOrgId: data.toOrgId, consentEventId: consent.hash, sharedBy: officer.userId })
  await emit(ctx, {
    subjectType: 'party',
    subjectId: file.subjectId,
    kind: 'file.shared',
    summary: 'Buyer file shared with the developer',
    payload: { fileId: file.id, shareId: share.id, toOrgId: data.toOrgId, consentEventId: consent.hash },
  })
  return { share }
}

export interface SharedBuyerFile {
  fileId: string
  fromOrgId: string
  sharedAt: string
  /** Null when the stored file no longer matches its manifest. Such a file is listed as refused and never shown. */
  summary: BuyerFileSummary | null
  intact: boolean
}

/**
 * The buyer files other organisations have shared with the caller's
 * organisation. Each file's manifest is recomputed against storage and
 * against the root hash recorded at issue before anything from it is returned.
 *
 * The list shows what is in each file (the buyer and the status), so showing
 * it is a view: every file returned leaves a row in the sharing brokerage's
 * append-only access log, with the viewer set by the store (brief, section 8).
 * A file that is refused shows nothing and logs nothing.
 */
export async function sharedFilesForDeveloper(ctx: Ctx): Promise<SharedBuyerFile[]> {
  const user = requireUser(ctx)
  if (user.orgType !== 'developer') throw notPermitted()
  const shared = await ctx.system.sharesTo(user.orgId)
  const result: SharedBuyerFile[] = []
  for (const { share, file, fromOrg } of shared) {
    if (file.kind !== 'buyer_file') continue
    const read = (path: string) => ctx.gateways.storage.get(`${file.storagePath}/${path}`)
    const check = await verifyManifest(file.manifest, read, { expectedRootHash: file.rootHash })
    let summary: BuyerFileSummary | null = null
    if (check.ok) {
      const bytes = await read('summary.json')
      summary = bytes === null ? null : (JSON.parse(new TextDecoder().decode(bytes)) as BuyerFileSummary)
    }
    if (summary !== null) {
      await ctx.store.accessLog.append(fromOrg.id, { fileId: file.id, viewerUserId: user.userId, viewerOrgId: user.orgId, at: ctx.now.toISOString() })
    }
    result.push({ fileId: file.id, fromOrgId: fromOrg.id, sharedAt: share.createdAt, summary, intact: check.ok && summary !== null })
  }
  return result
}
