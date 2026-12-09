import { z } from 'zod'
import { emit, notFound, parse, partyFor, type Ctx } from './_ctx'

export const applyVerificationResultInput = z.object({ verificationId: z.string().min(1) })
export type ApplyVerificationResultInput = z.input<typeof applyVerificationResultInput>

/**
 * Fetch the current result from the provider and store it. A webhook is only
 * a prompt to call this: the answer always comes from the provider's API.
 * Calling it again with an unchanged result writes nothing, so webhook
 * retries are harmless. It records the result of a check. It decides nothing
 * about the party.
 */
export async function applyVerificationResult(ctx: Ctx, input: ApplyVerificationResultInput) {
  const data = parse(applyVerificationResultInput, input)
  const verification = await ctx.store.verifications.get(ctx.orgId, data.verificationId)
  if (verification === null || verification.providerReference === null) throw notFound()
  await partyFor(ctx, verification.partyId)
  const result = await ctx.gateways.identity.fetchResult({
    partyId: verification.partyId,
    providerReference: verification.providerReference,
  })
  if (verification.resultHash === result.resultHash && verification.status === result.status) {
    return { status: result.status, reviewAnswer: result.reviewAnswer, changed: false, label: result.label }
  }
  await ctx.store.verifications.update(ctx.orgId, verification.id, {
    status: result.status,
    reviewAnswer: result.reviewAnswer,
    resultHash: result.resultHash,
    rejectType: result.rejectType ?? null,
  })
  if (result.status === 'completed') {
    const outcome = result.reviewAnswer === 'GREEN' ? 'Identity check passed' : 'Identity check did not pass'
    await emit(ctx, {
      subjectType: 'party',
      subjectId: verification.partyId,
      kind: result.reviewAnswer === 'GREEN' ? 'verification.passed' : 'verification.failed',
      summary: result.label !== null ? `${outcome} (${result.label})` : outcome,
      payload: { verificationId: verification.id, resultHash: result.resultHash, rejectLabels: result.rejectLabels },
    })
  } else {
    await emit(ctx, {
      subjectType: 'party',
      subjectId: verification.partyId,
      kind: 'verification.updated',
      summary: 'Identity check is still with the provider',
      payload: { verificationId: verification.id, resultHash: result.resultHash, status: result.status },
    })
  }
  return { status: result.status, reviewAnswer: result.reviewAnswer, changed: true, label: result.label }
}
