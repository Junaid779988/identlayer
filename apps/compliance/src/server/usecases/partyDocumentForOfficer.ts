import { sha256Hex } from '@identlayer/core'
import { z } from 'zod'
import { requireOfficerView } from './_console'
import { emit, notFound, parse, partyFor, UseCaseError, type Ctx } from './_ctx'
import { hashFromUploadPath, UPLOAD_TYPES, type UploadContentType } from './uploadPartyDocument'

export const partyDocumentForOfficerInput = z.object({
  partyId: z.string().min(1).max(200),
  /** The SHA-256 the stored name states: `uploads/<org>/<party>/<sha256>.<ext>`. */
  sha256: z.string().regex(/^[0-9a-f]{64}$/),
})
export type PartyDocumentForOfficerInput = z.input<typeof partyDocumentForOfficerInput>

export interface PartyDocument {
  /** A name made here from the hash and the type. The name the file had on the party's device is never kept. */
  fileName: string
  contentType: UploadContentType
  bytes: Uint8Array
  sha256: string
}

const BY_EXTENSION = Object.fromEntries(Object.entries(UPLOAD_TYPES).map(([type, spec]) => [spec.extension, type as UploadContentType])) as Record<string, UploadContentType>

/**
 * One document a party uploaded with a source of funds or wealth, for the
 * compliance officers of the organisation in hand (officer, deputy, owner,
 * or a managed officer assigned to it). Nobody else gets bytes or learns
 * whether the document exists.
 *
 * - The document must be one the party's own source of funds names, at the
 *   path uploadPartyDocument wrote for this organisation and this party. A
 *   path of another organisation or another party is not found, the same
 *   answer as a document that never existed.
 * - The bytes are checked against the hash the stored name states. A
 *   changed file is refused (`blocked`) and nothing is returned.
 * - Every read is written before the bytes are returned, as an officer-only
 *   `document.read` event on the party's record, which is append-only and
 *   hash chained. The access log table holds reads of issued files only
 *   (each row names a file), so it cannot hold this one: open question 105.
 */
export async function partyDocumentForOfficer(ctx: Ctx, input: PartyDocumentForOfficerInput): Promise<PartyDocument> {
  await requireOfficerView(ctx)
  const data = parse(partyDocumentForOfficerInput, input)
  const party = await partyFor(ctx, data.partyId)
  const rows = await ctx.store.sourceOfFunds.list(ctx.orgId, { partyId: party.id })
  const path = rows.flatMap((row) => row.documentPaths).find((candidate) => hashFromUploadPath(ctx.orgId, party.id, candidate) === data.sha256)
  if (path === undefined) throw notFound()
  const contentType = BY_EXTENSION[path.slice(path.lastIndexOf('.') + 1)]
  if (contentType === undefined) throw notFound()
  const bytes = await ctx.gateways.storage.get(path)
  if (bytes === null) throw notFound()
  if (sha256Hex(bytes) !== data.sha256) throw new UseCaseError('blocked', 'This document no longer matches the record made when it was uploaded')
  await emit(ctx, {
    subjectType: 'party',
    subjectId: party.id,
    kind: 'document.read',
    summary: 'Uploaded document read by compliance',
    payload: { path, sha256: data.sha256 },
    officerOnly: true,
  })
  return { fileName: `${data.sha256.slice(0, 16)}.${UPLOAD_TYPES[contentType].extension}`, contentType, bytes, sha256: data.sha256 }
}
