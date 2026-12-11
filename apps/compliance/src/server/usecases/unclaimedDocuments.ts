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
 * 369: what to do with them is the owner's call). Platform owners and admins
 * only, as every /admin view; it shows the organisation's name, the file's
 * name (the hash of its bytes), its size and age, never its contents. The
 * officer-only event is not read: the platform reads no officer-only event
 * (platformAdmin.ts).
 */
import { requirePlatformStaff } from './platformAdmin'
import { officerDocumentPrefix } from './onboarding'
import type { Ctx } from './_ctx'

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
