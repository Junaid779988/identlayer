import { sha256Hex } from '@identlayer/core'
import { z } from 'zod'
import { emit, parse, partyFor, requireWriter, UseCaseError, type Ctx } from './_ctx'
import { WORDS } from './_words'

/**
 * The largest document a party may upload. Our own limit, not a rule from any
 * source: large enough for a scanned bank statement, small enough to refuse
 * anything that is not one.
 */
export const UPLOAD_MAX_BYTES = 10 * 1024 * 1024

/** The document types accepted, each with the extension it is stored under and the bytes such a file starts with. */
export const UPLOAD_TYPES = {
  'application/pdf': { extension: 'pdf', magic: [[0x25, 0x50, 0x44, 0x46, 0x2d]] },
  'image/jpeg': { extension: 'jpg', magic: [[0xff, 0xd8, 0xff]] },
  'image/png': { extension: 'png', magic: [[0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]] },
} as const satisfies Record<string, { extension: string; magic: number[][] }>
export type UploadContentType = keyof typeof UPLOAD_TYPES

export const uploadPartyDocumentInput = z.object({
  partyId: z.string().min(1),
  /** The name the file had on the party's device. Kept out of the path and out of the record. */
  fileName: z.string().max(255).optional(),
  contentType: z.enum(Object.keys(UPLOAD_TYPES) as [UploadContentType, ...UploadContentType[]]),
  bytes: z.custom<Uint8Array>((value) => value instanceof Uint8Array, WORDS.shared.bytes),
})
export type UploadPartyDocumentInput = z.input<typeof uploadPartyDocumentInput>

/** Where a party's documents live. Nothing a person typed is part of it. */
export function partyUploadPrefix(orgId: string, partyId: string): string {
  return `uploads/${orgId}/${partyId}/`
}

/** `uploads/<org>/<party>/<sha256>.<ext>`: the name of a stored document is the hash of its content. */
const STORED_NAME = /^([0-9a-f]{64})\.(pdf|jpg|png)$/

/** The hash a stored document's path states, when the path is one this use-case wrote for that party. Otherwise null. */
export function hashFromUploadPath(orgId: string, partyId: string, path: string): string | null {
  const prefix = partyUploadPrefix(orgId, partyId)
  if (!path.startsWith(prefix)) return null
  return STORED_NAME.exec(path.slice(prefix.length))?.[1] ?? null
}

/**
 * Put one document for a party into private storage.
 *
 * - The type must be one of UPLOAD_TYPES and the file must start with the
 *   bytes that type starts with, so a script renamed to `.pdf` is refused.
 * - The size must be between one byte and UPLOAD_MAX_BYTES.
 * - The path is built here from the organisation, the party and the SHA-256
 *   of the content. The file name sent by the browser is never used, so there
 *   is nothing to traverse with, and the path itself records the hash.
 *
 * The answer is what submitSourceOfFunds takes as a document reference.
 * Nothing serves these files to a browser: a page that shows one must read it
 * through a use-case that checks the reader first.
 */
export async function uploadPartyDocument(ctx: Ctx, input: UploadPartyDocumentInput) {
  if (ctx.caller.kind === 'user') requireWriter(ctx)
  const data = parse(uploadPartyDocumentInput, input)
  const party = await partyFor(ctx, data.partyId)
  const { bytes } = data
  if (bytes.byteLength === 0) throw new UseCaseError('invalid_input', 'This file is empty. Choose the document again.', ['bytes'])
  if (bytes.byteLength > UPLOAD_MAX_BYTES) throw new UseCaseError('invalid_input', 'This file is larger than 10 MB. Upload a smaller copy.', ['bytes'])
  const type = UPLOAD_TYPES[data.contentType]
  if (!type.magic.some((magic) => magic.every((byte, index) => bytes[index] === byte))) {
    throw new UseCaseError('invalid_input', 'This file is not what its type says. Upload a PDF, a JPEG or a PNG.', ['contentType'])
  }
  const sha256 = sha256Hex(bytes)
  const path = `${partyUploadPrefix(ctx.orgId, party.id)}${sha256}.${type.extension}`
  const stored = await ctx.gateways.storage.put({ path, bytes, contentType: data.contentType })
  if (stored.sha256 !== sha256) throw new UseCaseError('conflict', 'The stored file does not match what was sent. Upload it again.')
  await emit(ctx, {
    subjectType: 'party',
    subjectId: party.id,
    kind: 'document.uploaded',
    summary: 'Document uploaded',
    payload: { path: stored.path, sha256, size: stored.size, contentType: data.contentType },
  })
  return { path: stored.path, sha256, size: stored.size }
}
