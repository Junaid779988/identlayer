import { z } from 'zod'
import { notPermitted, parse, UseCaseError, type Ctx } from './_ctx'
import { linkFlowView, requireLinkConsent } from './linkFlowView'
import { UPLOAD_TYPES, uploadPartyDocument, type UploadContentType } from './uploadPartyDocument'
import { WORDS } from './_words'

export const uploadLinkDocumentInput = z.object({
  contentType: z.enum(Object.keys(UPLOAD_TYPES) as [UploadContentType, ...UploadContentType[]]),
  bytes: z.custom<Uint8Array>((value) => value instanceof Uint8Array, WORDS.shared.bytes),
})
export type UploadLinkDocumentInput = z.input<typeof uploadLinkDocumentInput>

/**
 * The link holder sends one document for their own source of funds. The
 * party comes from the link, never from the request. Refused before the
 * person has agreed to the checks, and on a link whose flow does not ask
 * about money (someone named as an owner). The checks on the file itself
 * are uploadPartyDocument's.
 */
export async function uploadLinkDocument(ctx: Ctx, input: UploadLinkDocumentInput) {
  if (ctx.caller.kind !== 'link') throw notPermitted()
  const data = parse(uploadLinkDocumentInput, input)
  const view = await linkFlowView(ctx)
  requireLinkConsent(view)
  if (view.funds === null) throw new UseCaseError('blocked', 'This link does not ask where the money comes from')
  return uploadPartyDocument(ctx, { partyId: ctx.caller.partyId, contentType: data.contentType, bytes: data.bytes })
}
