import {
  logoPdfImage,
  type PdfImage,
  BUYER_FILE_ENTRIES,
  BUYER_FILE_KIND,
  BUYER_FILE_PDF_ENTRY,
  BUYER_FILE_PDF_KIND,
  buildManifest,
  developerSpineEntries,
  fileNumberFor,
  looksLikePdf,
  normaliseFileNumber,
  normaliseRootHash,
  pdfRenditionManifest,
  readDeveloperSpine,
  renderBuyerFilePdf,
  rootHashNamedInPdf,
  SHARE_WITHDRAWN_EVENT,
  ShareRefusedError,
  type ShareRefusal,
  ShareWithdrawnError,
  verifyManifest,
  type BuyerFileChecks,
  type BuyerFileSummary,
  type BuyerFileTone,
  type DecisionRow,
  type DeveloperSpineEntry,
  type EventRecord,
  type IssuedFileRow,
  type ShareRow,
} from '@identlayer/core'
import { LOGO_LOCKUP_HEIGHT, LOGO_LOCKUP_MARK, LOGO_LOCKUP_WIDTH, LOGO_LOCKUP_WORD } from '@identlayer/ui/logo-paths'
import { z } from 'zod'
import { formatDate, formatNumber } from '../../i18n/format'
import words from '../../messages/en/files.json'
import { BUYER_FILE_STEPS, buyerFileCheckLabel } from '../../components/files/check-label'
import { demoDisplayName } from '../personas'
import type { StorageGateway } from '../gateways/types'
import type { SystemPort } from '../system'
import { dealFor, emit, notFound, notPermitted, parse, partyFor, requireNamedOfficer, requireUser, seesOfficerOnly, storeCaller, UseCaseError, type Ctx, type UserActor } from './_ctx'
import { agentDealView } from './dealStatusForAgent'
import { CONSENT_EVENT_KIND } from './recordConsent'
import { retentionOf } from './recomputeRetention'
import { brandingLogo, brandingLogoOf } from './workspaceSettings'
import { LOGO_ZLIB } from '../logo-zlib'
import { WORDS } from './_words'

/**
 * Buyer files (brief, sections 8 and 15; milestone M5).
 *
 * An officer issues a buyer file about a cleared buyer. It is a manifest over
 * two entries (summary.json, checks.json) and a PDF made from them, which is
 * issued as a file of its own so that an uploaded copy can be found by its
 * hash. The officer shares it with a developer only after the buyer agreed,
 * through their own link, and can withdraw the sharing. Every time someone at
 * a developer reads it, the brokerage's append-only access log gains a row.
 *
 * A buyer file holds what a developer may see and nothing more: the property,
 * the buyer's name, the status the agent sees, which checks were done and the
 * officers' names. Never screening results, risk ratings, decision reasons or
 * anything about a report. Before anything from a file is returned, its
 * manifest is recomputed against storage and the root hash recorded at issue.
 */

export type { BuyerFileSummary } from '@identlayer/core'

const PROCEED: readonly string[] = ['proceed', 'proceed_after_enhanced_checks']
/** Larger than any buyer file we write, by far. An upload over this cannot be one. */
export const VERIFY_UPLOAD_MAX_BYTES = 1024 * 1024

const encode = (value: unknown): Uint8Array => new TextEncoder().encode(JSON.stringify(value, null, 2))
const fill = (template: string, values: Record<string, string>): string => template.replace(/\{(\w+)\}/g, (match, key: string) => values[key] ?? match)

/* Reading an issued file ------------------------------------------------------- */

/** `spine` is null for a file issued before the spine was kept (no `spine.json` in its manifest). */
type Opened = { ok: true; summary: BuyerFileSummary; checks: BuyerFileChecks; spine: DeveloperSpineEntry[] | null } | { ok: false }

/** Recompute the manifest against storage and the recorded root hash, then read the entries. Anything wrong is a refusal. */
async function openBuyerFile(storage: StorageGateway, file: IssuedFileRow): Promise<Opened> {
  if (file.kind !== BUYER_FILE_KIND) return { ok: false }
  const read = (path: string) => storage.get(`${file.storagePath}/${path}`)
  const check = await verifyManifest(file.manifest, read, { expectedRootHash: file.rootHash })
  if (!check.ok) return { ok: false }
  try {
    const summary = await read(BUYER_FILE_ENTRIES.summary)
    const checks = await read(BUYER_FILE_ENTRIES.checks)
    if (summary === null || checks === null) return { ok: false }
    let spine: DeveloperSpineEntry[] | null = null
    if (file.manifest.entries.some((entry) => entry.path === BUYER_FILE_ENTRIES.spine)) {
      const bytes = await read(BUYER_FILE_ENTRIES.spine)
      if (bytes === null) return { ok: false }
      /* Read back through core's own filter: only the kinds and fields a developer may see. */
      spine = readDeveloperSpine(JSON.parse(new TextDecoder().decode(bytes)))
    }
    return { ok: true, summary: JSON.parse(new TextDecoder().decode(summary)) as BuyerFileSummary, checks: JSON.parse(new TextDecoder().decode(checks)) as BuyerFileChecks, spine }
  } catch {
    return { ok: false }
  }
}

/** The PDF of a buyer file, only when both its own manifest and the buyer file's hold. */
async function openPdf(storage: StorageGateway, pdfFile: IssuedFileRow | undefined): Promise<Uint8Array | null> {
  if (pdfFile === undefined || pdfFile.kind !== BUYER_FILE_PDF_KIND) return null
  const read = (path: string) => storage.get(`${pdfFile.storagePath}/${path}`)
  const check = await verifyManifest(pdfFile.manifest, read, { expectedRootHash: pdfFile.rootHash })
  if (!check.ok) return null
  return read(BUYER_FILE_PDF_ENTRY)
}

function latestDecision(decisions: readonly DecisionRow[], subjectType: 'deal' | 'party', subjectId: string): DecisionRow | undefined {
  return decisions.filter((row) => row.subjectType === subjectType && row.subjectId === subjectId).sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))[0]
}

/**
 * The decision that cleared the buyer: the latest on the buyer, else the
 * latest on the deal, when it went "proceed" and neither latest decision
 * declined, exited or put the matter on hold.
 */
function clearingDecision(decisions: readonly DecisionRow[], dealId: string, partyId: string): DecisionRow | null {
  const onParty = latestDecision(decisions, 'party', partyId)
  const onDeal = latestDecision(decisions, 'deal', dealId)
  const latest = [onParty, onDeal].filter((row): row is DecisionRow => row !== undefined)
  if (latest.length === 0 || latest.some((row) => !PROCEED.includes(row.decision))) return null
  return onParty ?? onDeal ?? null
}

/* Words for the PDF ------------------------------------------------------------ */

function propertyText(summary: BuyerFileSummary): string | null {
  return summary.community !== null && summary.unit !== null ? fill(words.pdf.property, { community: summary.community, unit: summary.unit }) : summary.community
}

const TONE: Record<BuyerFileSummary['status'], BuyerFileTone> = { cleared: 'cleared', with_compliance: 'progress', declined: 'declined' }

function pdfFor(summary: BuyerFileSummary, checks: BuyerFileChecks, entries: IssuedFileRow['manifest']['entries'], rootHash: string, baseUrl: string, clearedBy: string | null, brokerageLogo: PdfImage | null = null): Uint8Array {
  const fileNumber = fileNumberFor(rootHash)
  const property = propertyText(summary)
  const issued = formatDate(summary.issuedAt)
  const stepIds = BUYER_FILE_STEPS
  return renderBuyerFilePdf({
    fileNumber,
    rootHash,
    createdAt: summary.issuedAt,
    logo: { mark: LOGO_LOCKUP_MARK, word: LOGO_LOCKUP_WORD, width: LOGO_LOCKUP_WIDTH, height: LOGO_LOCKUP_HEIGHT },
    brokerageLogo,
    documentLabel: words.pdf.documentLabel,
    fileNumberLabel: words.pdf.fileNumber,
    title: summary.buyer,
    subtitle: property === null ? fill(words.pdf.subtitleNoProperty, { brokerage: summary.brokerage }) : fill(words.pdf.subtitle, { property, brokerage: summary.brokerage }),
    status: { label: words.pdf.status[summary.status], tone: TONE[summary.status] },
    facts: [
      { label: words.pdf.facts.fileNumber, value: fileNumber },
      { label: words.pdf.facts.issued, value: issued },
      { label: words.pdf.facts.brokerage, value: summary.brokerage },
      { label: words.pdf.facts.property, value: property ?? words.pdf.propertyNotSet },
      { label: words.pdf.facts.buyerKind, value: words.pdf.kind[summary.buyerKind ?? 'individual'] },
      { label: words.pdf.facts.buyerStatus, value: words.pdf.status[summary.status] },
    ],
    checksTitle: words.pdf.checksTitle,
    checks: stepIds.map((id) => ({ label: buyerFileCheckLabel(id, summary.buyerKind ?? null), state: words.pdf.state[checks.steps[id]], done: checks.steps[id] === 'done' })),
    officerTitle: words.pdf.officerTitle,
    officerLine: fill(words.pdf.officerLine, {
      officer: clearedBy ?? words.pdf.nameNotOnRecord,
      cleared: summary.clearedAt ? formatDate(summary.clearedAt) : issued,
      issuer: summary.issuedBy ?? words.pdf.nameNotOnRecord,
      brokerage: summary.brokerage,
      issued,
    }),
    integrityTitle: words.pdf.integrityTitle,
    integrityBody: words.pdf.integrityBody,
    rootHashLabel: words.pdf.rootHash,
    contentsLabel: words.pdf.contents,
    entries: entries.map((entry) => ({ path: entry.path, detail: fill(words.pdf.entryDetail, { size: formatNumber(entry.size), hash: `${entry.sha256.slice(0, 16)}...` }) })),
    verifyLabel: words.pdf.verifyAt,
    verifyUrl: `${baseUrl}/f/${fileNumber}`,
    footer: words.pdf.footer,
    pageLabel: words.pdf.page,
    metaTitle: fill(words.pdf.metaTitle, { fileNumber }),
    metaSubject: fill(words.pdf.metaSubject, { brokerage: summary.brokerage }),
  })
}

/* Issue ---------------------------------------------------------------------------- */

export const issueBuyerFileInput = z.object({ dealId: z.string().min(1), partyId: z.string().min(1) })
export type IssueBuyerFileInput = z.input<typeof issueBuyerFileInput>

/**
 * "Issue buyer file". The named officer issues it about a buyer the buyer's
 * or the deal's latest decision cleared. Each issue is a new version with its
 * own file number; earlier versions stay as they were.
 */
export async function issueBuyerFile(ctx: Ctx, input: IssueBuyerFileInput) {
  const officer = await requireNamedOfficer(ctx)
  const data = parse(issueBuyerFileInput, input)
  const deal = await dealFor(ctx, data.dealId)
  const view = await agentDealView(ctx, deal)
  const party = view.parties.find((item) => item.partyId === data.partyId)
  if (party === undefined) throw notFound()
  if (party.side !== 'buyer') throw new UseCaseError('invalid_input', 'A buyer file is issued about a buyer', ['partyId'])
  const clearing = clearingDecision(await ctx.store.decisions.list(ctx.orgId), deal.id, party.partyId)
  if (clearing === null) throw new UseCaseError('blocked', 'The buyer is not cleared', ['Record a decision to proceed on the buyer or the deal first.'])
  const org = await ctx.system.publicOrganisation(ctx.orgId)

  const summary: BuyerFileSummary = {
    brokerage: org?.name ?? '',
    community: deal.community,
    unit: deal.unit,
    buyer: party.displayName,
    buyerKind: party.kind,
    /* The buyer is cleared by the decision above. Where the rest of the deal stands (the seller, a hold) is not the developer's to know. */
    status: 'cleared',
    issuedAt: ctx.now.toISOString(),
    issuedBy: demoDisplayName(officer.userId),
    clearedAt: clearing.createdAt,
  }
  const checks: BuyerFileChecks = { steps: party.steps }
  /*
   * The file spine a developer may see (brief 6.7), built by core from the
   * officer's own read of the buyer's and the deal's events: checks done and
   * the clearing decision, never an officer-only event (developerSpineEntries).
   */
  const eventsAbout = async (subjectType: 'party' | 'deal', subjectId: string) => (await ctx.store.events.list(storeCaller(ctx), ctx.orgId, { subjectType, subjectId })) as EventRecord[]
  const spine = developerSpineEntries({
    events: [...(await eventsAbout('party', party.partyId)), ...(await eventsAbout('deal', deal.id))],
    buyerPartyId: party.partyId,
    clearedOn: { subjectType: clearing.subjectType, subjectId: clearing.subjectId },
    asAt: ctx.now.toISOString(),
    nameOf: demoDisplayName,
  })
  const sources = [
    { path: BUYER_FILE_ENTRIES.summary, bytes: encode(summary) },
    { path: BUYER_FILE_ENTRIES.checks, bytes: encode(checks) },
    { path: BUYER_FILE_ENTRIES.spine, bytes: encode(spine) },
  ]
  const manifest = buildManifest(sources)
  const storagePath = `files/${ctx.orgId}/${manifest.rootHash}`
  const { retainUntil } = await retentionOf(ctx, 'party', party.partyId)
  /* The brokerage's logo as it stands at issue (workspaceSettings.ts). A logo that cannot be drawn leaves the file without it rather than stopping the issue. */
  const stored = await brandingLogo(ctx)
  let brokerageLogo: PdfImage | null = null
  try {
    brokerageLogo = stored === null ? null : logoPdfImage(stored.bytes, LOGO_ZLIB)
  } catch {
    brokerageLogo = null
  }
  /* The file, its PDF and the event are one write. The stored bytes go first and are addressed by their hash, so a rolled-back try leaves nothing that names them. */
  const { file, rendition, pdfManifest } = await ctx.system.atomically(async () => {
    for (const source of sources) await ctx.gateways.storage.put({ path: `${storagePath}/${source.path}`, bytes: source.bytes, contentType: 'application/json' })
    const file = await ctx.store.files.append(storeCaller(ctx), ctx.orgId, {
      kind: BUYER_FILE_KIND,
      subjectId: party.partyId,
      manifest,
      rootHash: manifest.rootHash,
      storagePath,
      /* The buyer's retention date at issue, from the pack's rule; null (keep) until an event starts the period. */
      retainUntil,
    })

    const pdf = pdfFor(summary, checks, manifest.entries, manifest.rootHash, ctx.baseUrl, demoDisplayName(clearing.officerUserId), brokerageLogo)
    const pdfManifest = pdfRenditionManifest(pdf)
    const pdfPath = `renditions/${ctx.orgId}/${pdfManifest.rootHash}`
    await ctx.gateways.storage.put({ path: `${pdfPath}/${BUYER_FILE_PDF_ENTRY}`, bytes: pdf, contentType: 'application/pdf' })
    const rendition = await ctx.store.files.append(storeCaller(ctx), ctx.orgId, {
      kind: BUYER_FILE_PDF_KIND,
      subjectId: file.id,
      manifest: pdfManifest,
      rootHash: pdfManifest.rootHash,
      storagePath: pdfPath,
      retainUntil,
    })
    await emit(ctx, {
      subjectType: 'party',
      subjectId: party.partyId,
      kind: 'file.issued',
      summary: 'Buyer file issued',
      payload: { fileId: file.id, rootHash: manifest.rootHash, dealId: deal.id, pdfFileId: rendition.id, pdfRootHash: pdfManifest.rootHash },
    })
    return { file, rendition, pdfManifest }
  })
  return { file, fileNumber: fileNumberFor(manifest.rootHash), pdf: { fileId: rendition.id, rootHash: pdfManifest.rootHash } }
}

/* Share and withdraw ------------------------------------------------------------------ */

async function withdrawnShareIds(ctx: Ctx): Promise<Map<string, string>> {
  const events = (await ctx.store.events.list(storeCaller(ctx), ctx.orgId, { subjectType: 'share', kind: SHARE_WITHDRAWN_EVENT })) as EventRecord[]
  return new Map(events.map((event) => [event.subjectId, event.at]))
}

async function shareConsent(ctx: Ctx, partyId: string): Promise<EventRecord | null> {
  const events = (await ctx.store.events.list(storeCaller(ctx), ctx.orgId, {
    subjectType: 'party',
    subjectId: partyId,
    kind: CONSENT_EVENT_KIND.share_with_developer,
  })) as EventRecord[]
  return events[events.length - 1] ?? null
}

/**
 * Whether the buyer a file is about is still cleared: on at least one deal
 * where they are the buyer, the latest decisions on the buyer and the deal
 * still say proceed. Event payloads are kept only as hashes, so the deal is
 * found from the party's deals, the same rule issueBuyerFile applied.
 */
async function stillCleared(ctx: Ctx, partyId: string): Promise<boolean> {
  const decisions = await ctx.store.decisions.list(ctx.orgId)
  const deals = (await ctx.store.dealParties.list(ctx.orgId, { partyId })).filter((row) => row.side === 'buyer')
  return deals.some((row) => clearingDecision(decisions, row.dealId, partyId) !== null)
}

/**
 * Every reason a share is refused, each with its own words (shares leftovers
 * pass, 11 December 2026): the use case's own checks, and the store's
 * ShareRefusal reasons (core store.ts, the database's share rules), so a
 * refusal the store answers reads as the one the checks above would have
 * given. Before, every store refusal but one read "This developer cannot
 * receive this file". The words name the file, the developer or the buyer's
 * agreement and nothing else: they are shown to the officer who shares.
 */
export type ShareRefusalReason = ShareRefusal | 'no_consent' | 'file_changed' | 'not_cleared' | 'shared_before'

export const SHARE_REFUSAL_REASONS: readonly ShareRefusalReason[] = ['not_a_buyer_file', 'not_a_developer', 'developer_not_confirmed', 'consent_not_found', 'already_shared', 'shared_before', 'no_consent', 'file_changed', 'not_cleared']

/** A share's refusal, naming its reason, so the officer's screen says it in its own words (files.json `panel.refused`; ActionResult `reason`). */
export class ShareRefusedUseCaseError extends UseCaseError {
  readonly reason: ShareRefusalReason
  constructor(reason: ShareRefusalReason, error: UseCaseError) {
    super(error.code, error.message, error.details)
    this.reason = reason
  }
}

export function shareRefused(reason: ShareRefusalReason): ShareRefusedUseCaseError {
  return new ShareRefusedUseCaseError(reason, shareRefusalError(reason))
}

function shareRefusalError(reason: ShareRefusalReason): UseCaseError {
  const words = WORDS.buyerFiles
  switch (reason) {
    case 'not_a_buyer_file':
      return new UseCaseError('not_found', words.notABuyerFile)
    case 'not_a_developer':
      return new UseCaseError('invalid_input', words.notADeveloper, ['toOrgId'])
    case 'developer_not_confirmed':
      /* invalid_input on the developer field, as before this pass: the code a client reads is not changed. */
      return new UseCaseError('invalid_input', words.developerNotReady, ['toOrgId'])
    case 'consent_not_found':
      return new UseCaseError('conflict', words.consentNotOnRecord, [words.consentNotOnRecordDetail])
    case 'already_shared':
      return new UseCaseError('conflict', words.alreadyShared)
    case 'shared_before':
      return new UseCaseError('conflict', words.sharedBefore, [words.sharedBeforeDetail])
    case 'no_consent':
      return new UseCaseError('blocked', words.noConsent, [words.noConsentDetail])
    case 'file_changed':
      return new UseCaseError('blocked', words.fileChanged, [words.fileChangedDetail])
    case 'not_cleared':
      return new UseCaseError('blocked', words.notCleared, [words.notClearedDetail])
  }
}

export const shareBuyerFileInput =z.object({ fileId: z.string().min(1), toOrgId: z.string().min(1) })
export type ShareBuyerFileInput = z.input<typeof shareBuyerFileInput>

/** "Share with developer". Refused unless the buyer themselves consented to it through their link, and refused twice over for a file already shared there. */
export async function shareBuyerFile(ctx: Ctx, input: ShareBuyerFileInput) {
  await requireNamedOfficer(ctx)
  const data = parse(shareBuyerFileInput, input)
  if ((await ctx.system.organisationType(data.toOrgId)) !== 'developer') {
    throw shareRefused('not_a_developer')
  }
  /* Only a developer the platform team made or confirmed, the same list the officer chooses from: a self-made one could carry any name (system.ts). */
  if (!(await ctx.system.developerOrganisations()).some((org) => org.id === data.toOrgId)) {
    throw shareRefused('developer_not_confirmed')
  }
  const file = await ctx.store.files.get(ctx.orgId, data.fileId)
  if (file === null || file.kind !== BUYER_FILE_KIND) throw notFound()
  const consent = await shareConsent(ctx, file.subjectId)
  if (consent === null) throw shareRefused('no_consent')
  if (!(await openBuyerFile(ctx.gateways.storage, file)).ok) throw shareRefused('file_changed')
  /* The file says the buyer was cleared. If a later decision on the buyer or the deal replaced that, it must not go out. */
  if (!(await stillCleared(ctx, file.subjectId))) {
    throw shareRefused('not_cleared')
  }
  /*
   * The share and its event are one write, and "already shared?" is asked
   * inside it, after the organisation's decider lock (the lock the share row
   * takes, app.shares_by_decider), so two requests at once write one share
   * (review of the store pass, 11 December 2026). Before, it was asked before
   * the write: in local mode both wrote a share, and a withdrawal of one left
   * the developer the file through the other; in supabase mode the second
   * met the unique key (file_id, to_org_id) as an unmapped error. Sharing a
   * file again after a withdrawal is refused in both modes since the shares
   * pass (11 December 2026): the local store keeps the database's one share
   * per file and developer (question 352 asks whether it should be allowed).
   */
  const { share } = await ctx.system.atomically(async () => {
    await ctx.system.lockDeciders(ctx.orgId)
    const withdrawn = await withdrawnShareIds(ctx)
    const before = await ctx.store.shares.list(ctx.orgId, { fileId: file.id, toOrgId: data.toOrgId })
    if (before.some((share) => !withdrawn.has(share.id))) throw shareRefused('already_shared')
    if (before.length > 0) throw shareRefused('shared_before')
    const share = await ctx.store.shares
      .append(storeCaller(ctx), ctx.orgId, { fileId: file.id, toOrgId: data.toOrgId, consentEventId: consent.hash })
      .catch((error: unknown) => {
        /* A rule the checks above already answer, met here only by a write that raced them. */
        if (error instanceof ShareRefusedError) throw shareRefused(error.reason)
        throw error
      })
    await emit(ctx, {
      subjectType: 'party',
      subjectId: file.subjectId,
      kind: 'file.shared',
      summary: 'Buyer file shared with the developer',
      payload: { fileId: file.id, shareId: share.id, toOrgId: data.toOrgId, consentEventId: consent.hash },
    })
    return { share }
  })
  return { share }
}

export const withdrawBuyerFileShareInput = z.object({ shareId: z.string().min(1) })
export type WithdrawBuyerFileShareInput = z.input<typeof withdrawBuyerFileShareInput>

/**
 * "Withdraw sharing". The share row stays, because shares are append-only
 * evidence; the withdrawal is an event about it, and from then on the
 * developer cannot list, open or download the file through that share.
 */
export async function withdrawBuyerFileShare(ctx: Ctx, input: WithdrawBuyerFileShareInput) {
  await requireNamedOfficer(ctx)
  const data = parse(withdrawBuyerFileShareInput, input)
  const share = await ctx.store.shares.get(ctx.orgId, data.shareId)
  if (share === null) throw notFound()
  const already = () => new UseCaseError('conflict', WORDS.buyerFiles.alreadyWithdrawn)
  if ((await withdrawnShareIds(ctx)).has(share.id)) throw already()
  /*
   * "Already withdrawn?" is asked again inside the write, after the
   * organisation's decider lock (the lock the deciding event takes,
   * app.lock_deciders), so two withdrawals sent at once write one event
   * (shares pass, 11 December 2026). Before, the only check was the read
   * above, outside any write, and both wrote a file.share_withdrawn event.
   * The stores keep one withdrawal per share too (the database's unique index
   * events_one_share_withdrawal, 20261211224000_one_share_withdrawal.sql, and
   * the local store), refused as ShareWithdrawnError.
   */
  const event = await ctx.system
    .atomically(async () => {
      await ctx.system.lockDeciders(ctx.orgId)
      if ((await withdrawnShareIds(ctx)).has(share.id)) throw already()
      return emit(ctx, {
        subjectType: 'share',
        subjectId: share.id,
        kind: SHARE_WITHDRAWN_EVENT,
        summary: 'Sharing of a buyer file withdrawn',
        payload: { fileId: share.fileId, toOrgId: share.toOrgId },
      })
    })
    .catch((error: unknown) => {
      if (error instanceof ShareWithdrawnError) throw already()
      throw error
    })
  return { shareId: share.id, withdrawnAt: event.at }
}

/* The officer's view, for the console party page ------------------------------------------ */

export interface BuyerFileVersion {
  fileId: string
  fileNumber: string
  rootHash: string
  issuedAt: string
  intact: boolean
  hasPdf: boolean
  shares: Array<{ shareId: string; developerId: string; developer: string; sharedAt: string; withdrawnAt: string | null }>
  access: Array<{ viewer: string | null; organisation: string; at: string }>
}

export interface BuyerFilePanelView {
  partyId: string
  /** The deal the file would be issued on: the buyer's latest deal where they are a buyer, or null when they are on none. */
  dealId: string | null
  isBuyer: boolean
  cleared: boolean
  /** The named officer can issue, share and withdraw. Others (an owner, an assigned managed officer) read. */
  canAct: boolean
  consentAt: string | null
  developers: Array<{ id: string; name: string }>
  /** Newest first. */
  versions: BuyerFileVersion[]
}

export const buyerFilesForPartyInput = z.object({ partyId: z.string().min(1) })
export type BuyerFilesForPartyInput = z.input<typeof buyerFilesForPartyInput>

/** Everything the console needs to issue, share and withdraw a party's buyer file, with each version's access log. */
export async function buyerFilesForParty(ctx: Ctx, input: BuyerFilesForPartyInput): Promise<BuyerFilePanelView> {
  if (!seesOfficerOnly(ctx)) throw notPermitted()
  const data = parse(buyerFilesForPartyInput, input)
  const party = await partyFor(ctx, data.partyId)
  const onDeals = (await ctx.store.dealParties.list(ctx.orgId, { partyId: party.id })).filter((row) => row.side === 'buyer').sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
  const decisions = await ctx.store.decisions.list(ctx.orgId)
  /* The newest deal on which the buyer is cleared, else the newest deal: the same rule shareBuyerFile applies. */
  const clearedOn = onDeals.find((row) => clearingDecision(decisions, row.dealId, party.id) !== null)
  const dealId = clearedOn?.dealId ?? onDeals[0]?.dealId ?? null
  const cleared = clearedOn !== undefined
  let canAct = true
  try {
    await requireNamedOfficer(ctx)
  } catch {
    canAct = false
  }
  const consent = await shareConsent(ctx, party.id)
  const developers = await ctx.system.developerOrganisations()
  const withdrawn = await withdrawnShareIds(ctx)
  const files = (await ctx.store.files.list(ctx.orgId, { kind: BUYER_FILE_KIND, subjectId: party.id })).sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
  const versions: BuyerFileVersion[] = []
  for (const file of files) {
    const opened = await openBuyerFile(ctx.gateways.storage, file)
    const renditions = await ctx.store.files.list(ctx.orgId, { kind: BUYER_FILE_PDF_KIND, subjectId: file.id })
    const shares = await ctx.store.shares.list(ctx.orgId, { fileId: file.id })
    const access = await ctx.store.accessLog.list(ctx.orgId, { fileId: file.id })
    const nameOf = (id: string): string => developers.find((org) => org.id === id)?.name ?? id
    versions.push({
      fileId: file.id,
      fileNumber: fileNumberFor(file.rootHash),
      rootHash: file.rootHash,
      issuedAt: file.createdAt,
      intact: opened.ok,
      hasPdf: renditions.length > 0,
      shares: shares
        .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
        .map((share) => ({ shareId: share.id, developerId: share.toOrgId, developer: nameOf(share.toOrgId), sharedAt: share.createdAt, withdrawnAt: withdrawn.get(share.id) ?? null })),
      access: access.sort((a, b) => (a.at < b.at ? 1 : -1)).map((row) => ({ viewer: demoDisplayName(row.viewerUserId), organisation: nameOf(row.viewerOrgId), at: row.at })),
    })
  }
  return { partyId: party.id, dealId, isBuyer: onDeals.length > 0, cleared, canAct, consentAt: consent?.at ?? null, developers, versions }
}

export const buyerFilePdfInput = z.object({ fileId: z.string().min(1) })
export type BuyerFilePdfInput = z.input<typeof buyerFilePdfInput>

export interface BuyerFilePdf {
  fileName: string
  bytes: Uint8Array
}

/** The PDF of one of the brokerage's own buyer files, for its officers. Refused when the file or its PDF no longer matches its record. */
export async function buyerFilePdfForOfficer(ctx: Ctx, input: BuyerFilePdfInput): Promise<BuyerFilePdf> {
  requireOfficerOrOwner(ctx)
  const data = parse(buyerFilePdfInput, input)
  const file = await ctx.store.files.get(ctx.orgId, data.fileId)
  if (file === null || file.kind !== BUYER_FILE_KIND) throw notFound()
  if (!(await openBuyerFile(ctx.gateways.storage, file)).ok) throw tampered()
  const renditions = await ctx.store.files.list(ctx.orgId, { kind: BUYER_FILE_PDF_KIND, subjectId: file.id })
  const bytes = await openPdf(ctx.gateways.storage, renditions[renditions.length - 1])
  if (bytes === null) throw tampered()
  return { fileName: `${fileNumberFor(file.rootHash)}.pdf`, bytes }
}

function requireOfficerOrOwner(ctx: Ctx): void {
  if (!seesOfficerOnly(ctx)) throw notPermitted()
}

function tampered(): UseCaseError {
  return new UseCaseError('blocked', 'This file no longer matches the record made when it was issued')
}

/* The developer ------------------------------------------------------------------------------ */

function requireDeveloper(ctx: Ctx): UserActor {
  const user = requireUser(ctx)
  if (user.orgType !== 'developer') throw notPermitted()
  return user
}

export interface SharedBuyerFile {
  fileId: string
  fileNumber: string
  fromOrgId: string
  brokerage: string
  sharedAt: string
  /** Null when the stored file no longer matches its manifest. Such a file is listed as refused and never shown. */
  summary: BuyerFileSummary | null
  intact: boolean
}

export const sharedFilesForDeveloperInput = z.object({ query: z.string().trim().max(100).optional() }).optional()
export type SharedFilesForDeveloperInput = z.input<typeof sharedFilesForDeveloperInput>

function matchesQuery(file: SharedBuyerFile, query: string | undefined): boolean {
  if (query === undefined || query === '') return true
  const needle = query.toLowerCase()
  const haystack = [file.fileNumber, file.brokerage, file.summary?.buyer, file.summary?.community, file.summary?.unit].filter((part): part is string => typeof part === 'string')
  return haystack.some((part) => part.toLowerCase().includes(needle))
}

/**
 * The buyer files brokerages have shared with the caller's organisation, and
 * not withdrawn. The list shows what is in each file (the buyer and the
 * status), so showing it is a read: every file returned leaves a row in the
 * sharing brokerage's access log, with the viewer set by the store (brief,
 * section 8). A refused file shows nothing and logs nothing. With a query,
 * only matching files are returned, and only those are logged.
 */
export async function sharedFilesForDeveloper(ctx: Ctx, input?: SharedFilesForDeveloperInput): Promise<SharedBuyerFile[]> {
  const user = requireDeveloper(ctx)
  const data = parse(sharedFilesForDeveloperInput, input)
  const shared = await ctx.system.sharesTo(user.orgId)
  const result: SharedBuyerFile[] = []
  const seen = new Set<string>()
  for (const { share, file, fromOrg } of shared) {
    if (file.kind !== BUYER_FILE_KIND || seen.has(file.id)) continue
    seen.add(file.id)
    const opened = await openBuyerFile(ctx.gateways.storage, file)
    const item: SharedBuyerFile = {
      fileId: file.id,
      fileNumber: fileNumberFor(file.rootHash),
      fromOrgId: fromOrg.id,
      brokerage: fromOrg.name,
      sharedAt: share.createdAt,
      summary: opened.ok ? opened.summary : null,
      intact: opened.ok,
    }
    if (!matchesQuery(item, data?.query)) continue
    if (opened.ok) await logRead(ctx, user, fromOrg.id, file.id)
    result.push(item)
  }
  return result
}

async function logRead(ctx: Ctx, user: UserActor, brokerageId: string, fileId: string): Promise<void> {
  await ctx.store.accessLog.append(brokerageId, { fileId, viewerUserId: user.userId, viewerOrgId: user.orgId, at: ctx.now.toISOString() })
}

/** The share that lets this developer read this file, or not_found: the same answer for a file that does not exist, was never shared, or was withdrawn. */
async function sharedFile(ctx: Ctx, user: UserActor, fileId: string): Promise<{ share: ShareRow; file: IssuedFileRow; fromOrg: { id: string; name: string } }> {
  const found = (await ctx.system.sharesTo(user.orgId)).find((item) => item.file.id === fileId && item.file.kind === BUYER_FILE_KIND)
  if (found === undefined) throw notFound()
  return found
}

export interface SharedBuyerFileView {
  fileId: string
  fileNumber: string
  rootHash: string
  brokerage: string
  sharedAt: string
  intact: boolean
  summary: BuyerFileSummary | null
  checks: BuyerFileChecks['steps'] | null
  /** The file spine kept in the file: checks done and the clearing decision. Null for a file issued before it was kept, or a refused file. */
  spine: DeveloperSpineEntry[] | null
  entries: Array<{ path: string; size: number; sha256: string }>
  hasPdf: boolean
  /** The brokerage's logo as a data: address, or null (workspaceSettings.ts). */
  brokerageLogo: string | null
}

export const sharedFileForDeveloperInput = z.object({ fileId: z.string().min(1) })
export type SharedFileForDeveloperInput = z.input<typeof sharedFileForDeveloperInput>

/** One shared file, checked against its record first. Reading it writes a row to the brokerage's access log; a refused file logs nothing and shows nothing. */
export async function sharedFileForDeveloper(ctx: Ctx, input: SharedFileForDeveloperInput): Promise<SharedBuyerFileView> {
  const user = requireDeveloper(ctx)
  const data = parse(sharedFileForDeveloperInput, input)
  const { share, file, fromOrg } = await sharedFile(ctx, user, data.fileId)
  const opened = await openBuyerFile(ctx.gateways.storage, file)
  const renditions = await ctx.system.findIssuedFiles({ orgId: fromOrg.id, kind: BUYER_FILE_PDF_KIND, subjectId: file.id })
  if (opened.ok) await logRead(ctx, user, fromOrg.id, file.id)
  return {
    fileId: file.id,
    fileNumber: fileNumberFor(file.rootHash),
    rootHash: file.rootHash,
    brokerage: fromOrg.name,
    sharedAt: share.createdAt,
    intact: opened.ok,
    summary: opened.ok ? opened.summary : null,
    checks: opened.ok ? opened.checks.steps : null,
    spine: opened.ok ? opened.spine : null,
    entries: opened.ok ? file.manifest.entries.map((entry) => ({ path: entry.path, size: entry.size, sha256: entry.sha256 })) : [],
    hasPdf: renditions.length > 0,
    brokerageLogo: opened.ok ? ((await brandingLogoOf(ctx, fromOrg.id))?.src ?? null) : null,
  }
}

/** "Download PDF". The file and its PDF are both checked against their records first; a tampered one is refused. Every download is logged. */
export async function buyerFilePdfForDeveloper(ctx: Ctx, input: BuyerFilePdfInput): Promise<BuyerFilePdf> {
  const user = requireDeveloper(ctx)
  const data = parse(buyerFilePdfInput, input)
  const { file, fromOrg } = await sharedFile(ctx, user, data.fileId)
  if (!(await openBuyerFile(ctx.gateways.storage, file)).ok) throw tampered()
  const renditions = await ctx.system.findIssuedFiles({ orgId: fromOrg.id, kind: BUYER_FILE_PDF_KIND, subjectId: file.id })
  const bytes = await openPdf(ctx.gateways.storage, renditions[renditions.length - 1]?.file)
  if (bytes === null) throw tampered()
  await logRead(ctx, user, fromOrg.id, file.id)
  return { fileName: `${fileNumberFor(file.rootHash)}.pdf`, bytes }
}

/* Verifying a file ---------------------------------------------------------------------------- */

export type FileCheckResult =
  | {
      state: 'verified'
      fileNumber: string
      rootHash: string
      brokerage: string
      issuedAt: string
      /** Set when the file is shared with the caller, so they can open it. Null otherwise. */
      sharedFileId: string | null
    }
  /** The PDF names a file we issued, but its bytes are not the ones we issued. */
  | { state: 'changed'; fileNumber: string }
  /** The file we hold no longer matches its own record. */
  | { state: 'record_broken'; fileNumber: string }
  /** Nothing we issued has this hash, or the upload is not a PDF of ours. */
  | { state: 'unknown' }

export const verifyBuyerFileInput = z.union([
  z.object({ rootHash: z.string().min(1).max(200) }),
  z.object({ pdf: z.custom<Uint8Array>((value) => value instanceof Uint8Array, WORDS.shared.bytes) }),
])
export type VerifyBuyerFileInput = z.input<typeof verifyBuyerFileInput>

/**
 * "Verify a file", for a developer: paste a root hash or upload a PDF.
 * Verified, or refused with a plain reason. Says nothing about the buyer
 * unless the file is shared with the caller, and then only points to it.
 */
export async function verifyBuyerFileForDeveloper(ctx: Ctx, input: VerifyBuyerFileInput): Promise<FileCheckResult> {
  const user = requireDeveloper(ctx)
  const data = parse(verifyBuyerFileInput, input)
  const shared = new Set((await ctx.system.sharesTo(user.orgId)).map((item) => item.file.id))
  return checkFile({ system: ctx.system, storage: ctx.gateways.storage }, data, (fileId) => (shared.has(fileId) ? fileId : null))
}

async function checkFile(
  deps: { system: SystemPort; storage: StorageGateway },
  data: { rootHash: string } | { pdf: Uint8Array },
  sharedId: (fileId: string) => string | null,
): Promise<FileCheckResult> {
  if ('rootHash' in data) {
    const rootHash = normaliseRootHash(data.rootHash)
    if (rootHash === null) throw new UseCaseError('invalid_input', 'That is not a root hash', ['rootHash'])
    return checkBuyerFile(deps, rootHash, sharedId)
  }
  const bytes = data.pdf
  if (bytes.byteLength > VERIFY_UPLOAD_MAX_BYTES || !looksLikePdf(bytes)) return { state: 'unknown' }
  const named = rootHashNamedInPdf(bytes)
  const asIssued = await deps.system.findIssuedFiles({ rootHash: pdfRenditionManifest(bytes).rootHash, kind: BUYER_FILE_PDF_KIND })
  const rendition = asIssued[0]
  if (rendition === undefined) {
    if (named === null) return { state: 'unknown' }
    const claimed = await deps.system.findIssuedFiles({ rootHash: named, kind: BUYER_FILE_KIND })
    return claimed.length > 0 ? { state: 'changed', fileNumber: fileNumberFor(named) } : { state: 'unknown' }
  }
  /* The PDF is byte for byte one we issued. Check the stored copy and the buyer file behind it too. */
  const parent = (await deps.system.findIssuedFiles({ orgId: rendition.fromOrg.id, kind: BUYER_FILE_KIND })).find((item) => item.file.id === rendition.file.subjectId)
  if (parent === undefined) return { state: 'unknown' }
  if ((await openPdf(deps.storage, rendition.file)) === null) return { state: 'record_broken', fileNumber: fileNumberFor(parent.file.rootHash) }
  return checkBuyerFile(deps, parent.file.rootHash, sharedId)
}

async function checkBuyerFile(deps: { system: SystemPort; storage: StorageGateway }, rootHash: string, sharedId: (fileId: string) => string | null): Promise<FileCheckResult> {
  const found = (await deps.system.findIssuedFiles({ rootHash, kind: BUYER_FILE_KIND }))[0]
  if (found === undefined) return { state: 'unknown' }
  const fileNumber = fileNumberFor(found.file.rootHash)
  if (!(await openBuyerFile(deps.storage, found.file)).ok) return { state: 'record_broken', fileNumber }
  return { state: 'verified', fileNumber, rootHash: found.file.rootHash, brokerage: found.fromOrg.name, issuedAt: found.file.createdAt, sharedFileId: sharedId(found.file.id) }
}

/* The public check at /f/[fileNumber] ------------------------------------------------------------ */

export const publicFileCheckInput = z.object({ fileNumber: z.string().min(1).max(40), rootHash: z.string().max(200).optional() })
export type PublicFileCheckInput = z.input<typeof publicFileCheckInput>

export type PublicFileCheck =
  | { state: 'unknown' }
  | { state: 'record_broken'; fileNumber: string }
  | {
      state: 'verified'
      fileNumber: string
      brokerage: string
      issuedAt: string
      /** Null when no root hash was given; otherwise whether it is this file's. */
      rootHashMatches: boolean | null
      rootHashInvalid: boolean
    }

/**
 * The public check of a file number, for anyone holding a printed file. It
 * confirms that we issued it, when and through which brokerage, and that it
 * still matches its record; with a root hash, whether that hash is this
 * file's. No personal data: no buyer, no property, no status, no checks.
 * It takes the system port and storage, not a person's context: nobody is
 * signed in. The caller limits how often it can be asked.
 */
export async function publicFileCheck(deps: { system: SystemPort; storage: StorageGateway }, input: PublicFileCheckInput): Promise<PublicFileCheck> {
  const data = parse(publicFileCheckInput, input)
  const fileNumber = normaliseFileNumber(data.fileNumber)
  if (fileNumber === null) return { state: 'unknown' }
  const matches = await deps.system.findIssuedFiles({ fileNumber, kind: BUYER_FILE_KIND })
  /* Two files on one number would make the number ambiguous: the page then sends people to the root hash on the file. */
  const found = matches.length === 1 ? matches[0] : undefined
  if (found === undefined) return { state: 'unknown' }
  if (!(await openBuyerFile(deps.storage, found.file)).ok) return { state: 'record_broken', fileNumber }
  const given = data.rootHash === undefined || data.rootHash.trim() === '' ? null : data.rootHash
  const normalised = given === null ? null : normaliseRootHash(given)
  return {
    state: 'verified',
    fileNumber,
    brokerage: found.fromOrg.name,
    issuedAt: found.file.createdAt,
    rootHashMatches: normalised === null ? null : normalised === found.file.rootHash,
    rootHashInvalid: given !== null && normalised === null,
  }
}
