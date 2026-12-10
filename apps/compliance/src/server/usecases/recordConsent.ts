import { z } from 'zod'
import { emit, notFound, notPermitted, parse, partyFor, type Ctx } from './_ctx'

/**
 * `checks`: the party agrees to the identity, ownership and source of funds
 * checks. `share_with_developer`: the party agrees that their finished file
 * goes to the developer. A file is only ever shared with this second consent.
 */
export const CONSENT_KINDS = ['checks', 'share_with_developer'] as const

export const recordConsentInput = z.object({
  partyId: z.string().min(1),
  kind: z.enum(CONSENT_KINDS),
  /** Which wording the party saw, so the record shows what they agreed to. */
  textVersion: z.string().trim().min(1).max(40),
  locale: z.enum(['en']),
  accepted: z.literal(true),
})
export type RecordConsentInput = z.input<typeof recordConsentInput>

export const CONSENT_EVENT_KIND = { checks: 'consent.checks', share_with_developer: 'consent.share_with_developer' } as const

/** Record a consent given by the party themselves, through their link. Nobody can consent for them. */
export async function recordConsent(ctx: Ctx, input: RecordConsentInput) {
  if (ctx.caller.kind !== 'link') throw notPermitted()
  const data = parse(recordConsentInput, input)
  /* The holder of a company's link can act for the owners beneath it, but a consent is personal: each party gives their own. */
  if (data.partyId !== ctx.caller.partyId) throw notFound()
  const party = await partyFor(ctx, data.partyId)
  const linkId = ctx.caller.linkId
  /* The consent and the party's new status are one write. */
  const { event } = await ctx.system.atomically(async () => {
    const event = await emit(ctx, {
      subjectType: 'party',
      subjectId: party.id,
      kind: CONSENT_EVENT_KIND[data.kind],
      summary: data.kind === 'checks' ? 'Consent to the checks recorded' : 'Consent to share the file with the developer recorded',
      payload: { kind: data.kind, textVersion: data.textVersion, locale: data.locale, linkId },
    })
    if (party.status === 'invited') await ctx.store.parties.update(ctx.orgId, party.id, { status: 'in_progress' })
    return { event }
  })
  return { consentEventId: event.hash }
}
