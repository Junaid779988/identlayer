import { z } from 'zod'
import { emit, parse, partyFor, requireWriter, type Ctx } from './_ctx'

export const startVerificationInput = z.object({
  partyId: z.string().min(1),
  lang: z.enum(['en', 'ar']).default('en'),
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
  const started = await ctx.gateways.identity.startCheck({
    partyId: party.id,
    partyKind: party.kind,
    riskTier: party.riskRating === 'high' ? 'enhanced' : 'standard',
    lang: data.lang,
    existingReference: party.sumsubApplicantId,
  })
  const verification = await ctx.store.verifications.insert(ctx.orgId, {
    partyId: party.id,
    provider: started.provider,
    providerReference: started.providerReference,
    level: started.level,
    status: 'pending',
    reviewAnswer: null,
    resultHash: null,
  })
  if (party.sumsubApplicantId !== started.providerReference) {
    await ctx.store.parties.update(ctx.orgId, party.id, { sumsubApplicantId: started.providerReference })
  }
  await emit(ctx, {
    subjectType: 'party',
    subjectId: party.id,
    kind: 'verification.started',
    summary: started.label !== null ? `Identity check started (${started.label})` : 'Identity check started',
    payload: { verificationId: verification.id, provider: started.provider, level: started.level },
  })
  return { verificationId: verification.id, hostedUrl: started.hostedUrl, label: started.label }
}
