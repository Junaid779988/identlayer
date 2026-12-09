import { z } from 'zod'
import { notPermitted, parse, UseCaseError, type Ctx } from './_ctx'
import { linkFlowRole } from './linkFlowView'
import { recordConsent } from './recordConsent'

/**
 * The version of the consent wording in src/messages/en/link.json
 * (`consent.version`). The two are changed together: a test fails when the
 * wording changes and this does not, so the record always shows which words
 * a person agreed to.
 */
export const LINK_CONSENT_VERSION = 'en-2026-12-09'

export const giveLinkConsentInput = z.object({
  /** The version the screen showed. A screen showing older words is refused, so nobody agrees to words we no longer use. */
  textVersion: z.string().trim().min(1).max(40),
  agreed: z.literal(true),
  /** The buyer's own, optional agreement that their finished file may go to the developer. */
  shareWithDeveloper: z.boolean().default(false),
})
export type GiveLinkConsentInput = z.input<typeof giveLinkConsentInput>

/**
 * The link holder agrees to the checks, for themselves and nobody else.
 * A buyer may also agree to their file being shared with the developer.
 * That second consent is never recorded for a seller or an owner.
 */
export async function giveLinkConsent(ctx: Ctx, input: GiveLinkConsentInput) {
  if (ctx.caller.kind !== 'link') throw notPermitted()
  const data = parse(giveLinkConsentInput, input)
  if (data.textVersion !== LINK_CONSENT_VERSION) throw new UseCaseError('conflict', 'The consent wording has changed. Open the link again and read it once more.', ['textVersion'])
  const partyId = ctx.caller.partyId
  const checks = await recordConsent(ctx, { partyId, kind: 'checks', textVersion: data.textVersion, locale: 'en', accepted: true })
  let shared = false
  if (data.shareWithDeveloper && (await linkFlowRole(ctx, partyId, ctx.caller.dealId)) === 'buyer') {
    await recordConsent(ctx, { partyId, kind: 'share_with_developer', textVersion: data.textVersion, locale: 'en', accepted: true })
    shared = true
  }
  return { consentEventId: checks.consentEventId, textVersion: data.textVersion, shareWithDeveloper: shared }
}
