import {
  buildReuseReceipt,
  linkIdentityState,
  REUSED_VERIFICATION_LEVEL,
  reuseConsentProblem,
  reuseOffer,
  sha256Hex,
  shareablePackage,
} from '@identlayer/core'
import { z } from 'zod'
import { ReuseWithdrawnError } from '../gateways/identity-reuse'
import { emit, notPermitted, parse, UseCaseError, type Ctx } from './_ctx'
import {
  IDENTITY_REUSED_EVENT,
  quietly,
  REUSE_CONSENT_EVENT,
  REUSE_CONSENT_VERSION,
  reuseDocumentPath,
  reuseOpenOnLink,
  reuseReceiptPath,
} from './_reuse'

export const shareReusedIdentityInput = z.object({
  /** The version of the wording the screen showed. Older wording is refused. */
  textVersion: z.string().trim().min(1).max(40),
  agreed: z.literal(true),
})
export type ShareReusedIdentityInput = z.input<typeof shareReusedIdentityInput>

/**
 * The person on a link shares the identity they verified for another
 * identlayer brokerage with the brokerage on this link.
 *
 * In order: the consent, naming this brokerage, is recorded on its chain;
 * the provider shares the identity; this brokerage keeps its own copy of the
 * documents and a receipt; a verification marked `reused` is written with
 * the receipt's hash; and an event says the identity was reused.
 *
 * It records a result, nothing more. The party is not cleared, no screening
 * or rating comes across, and the officer here still screens, assesses and
 * decides. Only the link holder, for their own party, can do this.
 */
export async function shareReusedIdentity(ctx: Ctx, input: ShareReusedIdentityInput) {
  if (ctx.caller.kind !== 'link') throw notPermitted()
  const data = parse(shareReusedIdentityInput, input)
  if (!(await reuseOpenOnLink(ctx))) throw notPermitted()
  if (reuseConsentProblem({ agreed: data.agreed, textVersion: data.textVersion, currentVersion: REUSE_CONSENT_VERSION }) !== null) {
    throw new UseCaseError('conflict', 'The wording has changed. Open the link again and read it once more.', ['textVersion'])
  }
  const linkId = ctx.caller.linkId
  const party = await ctx.store.parties.get(ctx.orgId, ctx.caller.partyId)
  if (party === null) throw notPermitted()
  const gateway = ctx.gateways.reuse
  const verifications = await ctx.store.verifications.list(ctx.orgId, { partyId: party.id })
  const record = await quietly(() => gateway.find({ orgId: ctx.orgId, partyId: party.id }), null)
  const offer = reuseOffer({ flagOn: true, partyKind: party.kind, receivingOrgId: ctx.orgId, receivingIdentity: linkIdentityState(verifications), record })
  if (!offer.offer || record === null) throw new UseCaseError('conflict', 'There is no verified identity to share here', ['reuse'])

  const org = await ctx.system.publicOrganisation(ctx.orgId)
  const organisationName = org?.name ?? ''
  const consent = await emit(ctx, {
    subjectType: 'party',
    subjectId: party.id,
    kind: REUSE_CONSENT_EVENT,
    summary: 'Consent to reuse a verified identity recorded',
    payload: { kind: 'reuse_identity', textVersion: data.textVersion, locale: 'en', receivingOrgId: ctx.orgId, receivingOrgName: organisationName, linkId, recordReference: record.reference },
  })

  let shared
  try {
    shared = await gateway.share({ reference: record.reference, toOrgId: ctx.orgId, toPartyId: party.id, consentReference: consent.hash, at: ctx.now.toISOString() })
  } catch (error) {
    if (error instanceof ReuseWithdrawnError) throw new UseCaseError('conflict', 'Sharing has been stopped for this identity', ['reuse'])
    throw error
  }
  const pkg = shareablePackage(shared.record)

  /* Keep our own copy of each document, checked against the hash the provider gave for it. */
  const documentPaths: Record<string, string> = {}
  for (const document of shared.documents) {
    const sha256 = sha256Hex(document.bytes)
    if (!pkg.documents.some((item) => item.sha256 === sha256)) throw new UseCaseError('conflict', 'A shared document does not match what the provider described', ['documents'])
    const stored = await ctx.gateways.storage.put({ path: reuseDocumentPath(ctx.orgId, party.id, sha256, document.contentType), bytes: document.bytes, contentType: document.contentType })
    documentPaths[sha256] = stored.path
  }

  const { receipt, hash } = buildReuseReceipt({
    shareReference: shared.shareReference,
    provider: gateway.provider,
    simulated: gateway.simulated,
    receivedAt: ctx.now.toISOString(),
    pkg,
    consent: { textVersion: data.textVersion, receivingOrgId: ctx.orgId, receivingOrgName: organisationName, eventHash: consent.hash },
    documentPaths,
  })
  await ctx.gateways.storage.put({ path: reuseReceiptPath(ctx.orgId, party.id, hash), bytes: new TextEncoder().encode(JSON.stringify(receipt)), contentType: 'application/json' })

  /* The check, its event and the party's new status are one write. The consent is recorded before the provider is asked, on its own. */
  await ctx.system.atomically(async () => {
    const verification = await ctx.store.verifications.insert(ctx.orgId, {
      partyId: party.id,
      provider: gateway.provider,
      providerReference: shared.shareReference,
      level: REUSED_VERIFICATION_LEVEL,
      status: 'completed',
      reviewAnswer: 'GREEN',
      resultHash: hash,
      rejectType: null,
    })
    await emit(ctx, {
      subjectType: 'party',
      subjectId: party.id,
      kind: IDENTITY_REUSED_EVENT,
      summary: gateway.simulated ? 'Verified identity received through a share (simulated check)' : 'Verified identity received through a share',
      payload: { verificationId: verification.id, shareReference: shared.shareReference, sourceVerifiedAt: pkg.verifiedAt, receiptHash: hash, documents: pkg.documents.length },
    })
    if (party.status === 'invited') await ctx.store.parties.update(ctx.orgId, party.id, { status: 'in_progress' })
  })
  return { state: 'shared' as const, verifiedAt: pkg.verifiedAt, documents: pkg.documents.length }
}
