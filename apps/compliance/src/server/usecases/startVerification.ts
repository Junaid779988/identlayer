import { z } from 'zod'
import { emit, parse, partyFor, requireWriter, type Ctx } from './_ctx'
import { linkProviderOwners } from './_providerOwners'

export const startVerificationInput = z.object({
  partyId: z.string().min(1),
  lang: z.enum(['en']).default('en'),
  /**
   * The party's own link, where the provider's hosted check sends the person
   * back (`redirect.successUrl`). Set by the link page's action from the
   * token it was opened with, never by the person (startCheck, open question 146).
   */
  returnUrl: z.string().max(1024).optional(),
})
export type StartVerificationInput = z.input<typeof startVerificationInput>

/**
 * Start the identity check for a party with the identity gateway. The level
 * depends on the party type and on whether the party is rated high. The
 * outcome is never set here: applyVerificationResult fetches it.
 */
export async function startVerification(ctx: Ctx, input: StartVerificationInput) {
  if (ctx.caller.kind === 'user') requireWriter(ctx)
  const data = parse(startVerificationInput, input)
  const party = await partyFor(ctx, data.partyId)
  /* Only an address on our own link pages is ever sent to the provider. */
  const returnUrl = data.returnUrl !== undefined && data.returnUrl.startsWith(`${ctx.baseUrl}/l/`) ? data.returnUrl : null
  const started = await ctx.gateways.identity.startCheck({
    partyId: party.id,
    partyKind: party.kind,
    riskTier: party.riskRating === 'high' ? 'enhanced' : 'standard',
    lang: data.lang,
    existingReference: party.sumsubApplicantId,
    returnUrl,
  })
  /*
   * The check row and the provider's reference are the server's to write (SystemPort.recordVerificationStart).
   * They and their event are one write: no check row stands that the party's record does not show.
   */
  const verification = await ctx.system.atomically(async () => {
    const written = await ctx.system.recordVerificationStart(ctx.orgId, {
      partyId: party.id,
      provider: started.provider,
      providerReference: started.providerReference,
      level: started.level,
    })
    await emit(ctx, {
      subjectType: 'party',
      subjectId: party.id,
      kind: 'verification.started',
      summary: started.label !== null ? `Identity check started (${started.label})` : 'Identity check started',
      payload: { verificationId: written.id, provider: started.provider, level: started.level },
    })
    return written
  })
  /* A new applicant at the provider: link it to its company, or its owners to it (company with owners, M3). */
  if (party.sumsubApplicantId === null) await linkProviderOwners(ctx, party, started.providerReference)
  return { verificationId: verification.id, hostedUrl: started.hostedUrl, label: started.label }
}
