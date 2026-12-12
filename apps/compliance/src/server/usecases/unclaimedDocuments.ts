/**
 * The platform's list of stored officer approval documents that no officer
 * approval names (shares leftovers pass, 11 December 2026; question 369).
 *
 * An upload writes its rows, then stores the supervisor's letter, inside one
 * transaction (onboarding.ts, deskOfficerApproval.ts; review of the shares
 * leftovers pass corrected this sentence), and
 * the private store is not part of the database's transaction, so a failed
 * upload can leave a document behind with no row naming it. The shares pass
 * records an officer-only `officer_approval.document_unclaimed` event when it
 * sees one (./_storedDocument.ts), but no screen listed them, and a crash
 * between the store and that event left one with no record at all. This view
 * reads what is actually stored (the storage ledger in supabase mode, the
 * files on disk in local mode) under each organisation's officer document
 * prefix (`uploads/<org>/officer/`, onboarding.ts) and leaves out every path
 * an officer approval row names. So it lists the event's documents and the
 * unrecorded ones alike, with their age.
 *
 * Read-only: it writes nothing, opens no document and removes nothing (126,
 * 369: what to do with them is the owner's call). Since the leftovers pass
 * (11 December 2026) `openUnclaimedOfficerDocument` below lets the platform team
 * open one, read only, with a link that works for five minutes, each opening
 * logged in the organisation's access log; keeping and removing one stay with
 * question 369. Platform owners and admins
 * only, as every /admin view; it shows the organisation's name, the file's
 * name (the hash of its bytes), its size and age, never its contents. The
 * officer-only event is not read: the platform reads no officer-only event
 * (platformAdmin.ts).
 */
import { sha256Hex } from '@identlayer/core'
import { z } from 'zod'
import { SIGNED_URL_MAX_TTL_SECONDS, StorageIntegrityError } from '../gateways/storage'
import { requirePlatformStaff } from './platformAdmin'
import { officerDocumentPrefix } from './onboarding'
import { notFound, parse, UseCaseError, type Ctx } from './_ctx'
import { WORDS } from './_words'

/** The names onboarding and the desk give an officer approval document: the SHA-256 of its bytes and its type. */
const DOCUMENT_NAME = /^[0-9a-f]{64}\.(pdf|jpg|png)$/

const DAY_MS = 24 * 60 * 60 * 1000

export interface UnclaimedDocument {
  orgId: string
  organisation: string
  path: string
  /** The file's name in the store: the hash of its bytes and its type. */
  fileName: string
  size: number
  /** When it was stored, or null where the store keeps no time. */
  storedAt: string | null
  /** Whole days since it was stored, or null with no time. */
  ageDays: number | null
  /** False where the store holds the file with no checksum in its ledger (supabase mode, leftovers pass). */
  recorded: boolean
}

export interface UnclaimedDocumentsView {
  /** False where the store cannot list what it holds: nothing can be said either way. */
  listable: boolean
  /** Oldest first; those with no time last. */
  documents: UnclaimedDocument[]
  /** Organisations whose store or approvals could not be read: their documents are not in the list. */
  unread: string[]
}

export async function unclaimedOfficerDocumentsForPlatform(ctx: Ctx): Promise<UnclaimedDocumentsView> {
  requirePlatformStaff(ctx)
  const storage = ctx.gateways.storage
  if (storage.list === undefined) return { listable: false, documents: [], unread: [] }
  const list = storage.list.bind(storage)
  const documents: UnclaimedDocument[] = []
  const unread: string[] = []
  for (const org of await ctx.system.platformOrganisations()) {
    const prefix = officerDocumentPrefix(org.id)
    try {
      const stored = await list(prefix)
      if (stored.length === 0) continue
      const named = new Set(await ctx.system.officerDocumentPaths(org.id))
      for (const item of stored) {
        const fileName = item.path.slice(prefix.length)
        if (!item.path.startsWith(prefix) || !DOCUMENT_NAME.test(fileName) || named.has(item.path)) continue
        const at = item.storedAt === null ? Number.NaN : Date.parse(item.storedAt)
        documents.push({
          orgId: org.id,
          organisation: org.name,
          path: item.path,
          fileName,
          size: item.size,
          storedAt: Number.isNaN(at) ? null : new Date(at).toISOString(),
          ageDays: Number.isNaN(at) ? null : Math.max(0, Math.floor((ctx.now.getTime() - at) / DAY_MS)),
          recorded: item.recorded !== false,
        })
      }
    } catch {
      unread.push(org.name)
    }
  }
  documents.sort((a, b) => {
    if (a.storedAt === b.storedAt) return a.path < b.path ? -1 : 1
    if (a.storedAt === null) return 1
    if (b.storedAt === null) return -1
    return a.storedAt < b.storedAt ? -1 : 1
  })
  return { listable: true, documents, unread }
}

/* Opening one (leftovers pass, 11 December 2026) ------------------------------ */

/**
 * How long a link to an unclaimed document works: the store's own limit for a
 * signed link (SIGNED_URL_MAX_TTL_SECONDS, five minutes; brief, section 10:
 * signed links expire in minutes), as every other signed link of the app.
 */
export const UNCLAIMED_LINK_SECONDS = SIGNED_URL_MAX_TTL_SECONDS

const DOCUMENT_TYPES = { pdf: 'application/pdf', jpg: 'image/jpeg', png: 'image/png' } as const

export const openUnclaimedDocumentInput = z.object({ orgId: z.string().min(1).max(120), fileName: z.string().regex(DOCUMENT_NAME) })
export type OpenUnclaimedDocumentInput = z.input<typeof openUnclaimedDocumentInput>

/** The document at `path` while it is still stored and still named by no approval, or not_found. */
async function stillUnclaimed(ctx: Ctx, orgId: string, path: string): Promise<void> {
  const storage = ctx.gateways.storage
  if (storage.list === undefined) throw notFound()
  if ((await ctx.system.officerDocumentPaths(orgId)).includes(path)) throw notFound()
  if (!(await storage.list(officerDocumentPrefix(orgId))).some((item) => item.path === path)) throw notFound()
}

/**
 * "Open, read only": a platform owner or admin opens one unclaimed officer
 * approval document. The document must still be stored under the
 * organisation's officer folder and named by no approval; anything else is
 * not_found. The opening is written first, in the organisation's access log
 * (`SystemPort.logUnclaimedDocumentRead`: the reader, their platform
 * organisation, the path, the time), and then a link is made that works for
 * UNCLAIMED_LINK_SECONDS:
 *  - supabase mode: the storage's signed link (createSignedUrl), signed only for
 *    bytes that still hash to the document's name, recorded in the ledger or
 *    not (`signedUrl` with `sha256`);
 *  - local mode, whose store has no address: the app's own route,
 *    `/admin/unclaimed-documents/<org>/<read id>`, which serves the bytes to
 *    the same person only, until the logged read is five minutes old
 *    (`unclaimedDocumentForPlatform`).
 * Nothing is kept, moved or removed (question 369), and no event is written:
 * the platform reads no officer-only chain, and the access log is the record.
 */
export async function openUnclaimedOfficerDocument(ctx: Ctx, input: OpenUnclaimedDocumentInput): Promise<{ url: string; expiresAt: string }> {
  const user = requirePlatformStaff(ctx)
  const data = parse(openUnclaimedDocumentInput, input)
  const path = `${officerDocumentPrefix(data.orgId)}${data.fileName}`
  await stillUnclaimed(ctx, data.orgId, path)
  const read = await ctx.system.logUnclaimedDocumentRead({ orgId: data.orgId, path, viewerUserId: user.userId, viewerOrgId: user.orgId, at: ctx.now })
  const expiresAt = new Date(ctx.now.getTime() + UNCLAIMED_LINK_SECONDS * 1000).toISOString()
  let signed: string | null
  try {
    signed = await ctx.gateways.storage.signedUrl(path, UNCLAIMED_LINK_SECONDS, { sha256: data.fileName.slice(0, 64) })
  } catch (error) {
    if (error instanceof StorageIntegrityError) throw new UseCaseError('conflict', WORDS.unclaimedDocuments.hashMismatch)
    throw error
  }
  return { url: signed ?? `/admin/unclaimed-documents/${encodeURIComponent(data.orgId)}/${encodeURIComponent(read.readId)}`, expiresAt }
}

export const unclaimedDocumentReadInput = z.object({ orgId: z.string().min(1).max(120), readId: z.string().min(1).max(120) })

/**
 * What the app's own link serves in local mode: the bytes of the document a
 * logged read names, to the person the read names, while the read is at most
 * UNCLAIMED_LINK_SECONDS old and the document is still unclaimed, and only
 * when the bytes still hash to the document's name. Anything else is
 * not_found, a changed file a conflict. Opening it again after five minutes
 * takes a new "Open, read only", and so a new access log row.
 */
export async function unclaimedDocumentForPlatform(ctx: Ctx, input: z.input<typeof unclaimedDocumentReadInput>): Promise<{ bytes: Uint8Array; contentType: string }> {
  const user = requirePlatformStaff(ctx)
  const data = parse(unclaimedDocumentReadInput, input)
  const read = await ctx.system.unclaimedDocumentRead(data.orgId, data.readId).catch(() => null)
  if (read === null || read.viewerUserId !== user.userId) throw notFound()
  const age = ctx.now.getTime() - Date.parse(read.at)
  if (!(age >= 0 && age <= UNCLAIMED_LINK_SECONDS * 1000)) throw notFound()
  const prefix = officerDocumentPrefix(data.orgId)
  const match = DOCUMENT_NAME.exec(read.path.startsWith(prefix) ? read.path.slice(prefix.length) : '')
  if (match === null) throw notFound()
  await stillUnclaimed(ctx, data.orgId, read.path)
  let bytes: Uint8Array | null
  try {
    bytes = await ctx.gateways.storage.get(read.path)
  } catch (error) {
    if (error instanceof StorageIntegrityError) throw new UseCaseError('conflict', WORDS.unclaimedDocuments.hashMismatch)
    throw error
  }
  if (bytes === null) throw notFound()
  if (sha256Hex(bytes) !== read.path.slice(prefix.length, prefix.length + 64)) throw new UseCaseError('conflict', WORDS.unclaimedDocuments.hashMismatch)
  return { bytes, contentType: DOCUMENT_TYPES[match[1] as keyof typeof DOCUMENT_TYPES] }
}
