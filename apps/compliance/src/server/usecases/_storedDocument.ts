/**
 * An officer approval document stored with no row naming it is put on the
 * record (shares pass, 11 December 2026).
 *
 * The private store is not part of the database's transaction, and nothing
 * removes a stored file (question 126: files and their checksum ledger are
 * append-only; a purge would need its own recorded path). So an upload whose
 * document was stored and whose rows were then not committed (the rest of the
 * write or its commit failed, a new officer's invitation failed, or the
 * second check under the lock refused) leaves the document behind. Before
 * this pass that happened silently. Now the use-case looks at the record once
 * the write has failed: when no officer approval row of the organisation
 * names the document's path, it appends an officer-only
 * `officer_approval.document_unclaimed` event about the organisation, its
 * payload hash the hash of `{ path, sha256, size }`, so the record says that
 * the object exists and which one it is (the platform team can match the hash
 * against the storage ledger's paths under `uploads/<org>/officer/`). It
 * removes nothing. If even that write fails, the server log is all that is
 * left, as for the clean-ups in ./_undo.ts.
 *
 * A retry with the same bytes stores to the same path (the path is the
 * document's hash) and, once its row commits, names it: the document is then
 * claimed after all, and the earlier event stays as the history of the
 * failure (evidence is append-only).
 */
import { hashCanonical } from '@identlayer/core'
import { emit, type Ctx } from './_ctx'

/** The officer-only event kind recording a stored document no officer approval names. */
export const UNCLAIMED_DOCUMENT_EVENT = 'officer_approval.document_unclaimed'

export interface StoredDocument {
  path: string
  sha256: string
  size: number
}

/** The payload hash of the unclaimed document event for `document`: what the platform team matches against the storage ledger. */
export function unclaimedDocumentHash(document: StoredDocument): string {
  return hashCanonical({ path: document.path, sha256: document.sha256, size: document.size })
}

/**
 * After a failed upload whose document was stored: `claimed` when an officer
 * approval row names its path after all (the write committed though the
 * caller saw a failure), `recorded` when the unclaimed event was written,
 * `logged` when neither the record could be read nor the event written.
 * Never throws: the original failure is what the owner sees.
 */
export async function recordUnclaimedDocument(ctx: Ctx, document: StoredDocument): Promise<'claimed' | 'recorded' | 'logged'> {
  const rows = await ctx.store.officerApprovals.list(ctx.orgId).catch(() => null)
  if (rows !== null && rows.some((row) => row.documentPath === document.path)) return 'claimed'
  try {
    await emit(ctx, {
      subjectType: 'organisation',
      subjectId: ctx.orgId,
      kind: UNCLAIMED_DOCUMENT_EVENT,
      summary: 'Officer approval document stored but no approval names it',
      payload: { path: document.path, sha256: document.sha256, size: document.size },
      officerOnly: true,
    })
    return 'recorded'
  } catch (error) {
    console.error('[stored document] an officer approval document no approval names could not be recorded', {
      orgId: ctx.orgId,
      path: document.path,
      error: error instanceof Error ? error.name : 'error',
    })
    return 'logged'
  }
}
