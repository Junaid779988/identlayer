import { latestVerification, linkIdentityState } from '@identlayer/core'
import { z } from 'zod'
import { SIMULATED_IDENTITY_OUTCOMES } from '../gateways/types'
import { notPermitted, parse, UseCaseError, type Ctx } from './_ctx'
import { applyVerificationResult } from './applyVerificationResult'
import { linkFlowView, requireLinkConsent } from './linkFlowView'
import { startVerification } from './startVerification'

export { SIMULATED_IDENTITY_OUTCOMES, type SimulatedIdentityOutcome } from '../gateways/types'

export const runIdentityCheckInput = z.object({
  /** Local demo only: how the simulated check should end. Refused when a real provider is connected. */
  simulatedOutcome: z.enum(SIMULATED_IDENTITY_OUTCOMES).optional(),
  /** The holder's own link, for the provider to send them back to. Set by the link page's action from its token. */
  returnUrl: z.string().max(1024).optional(),
})
export type RunIdentityCheckInput = z.input<typeof runIdentityCheckInput>

/**
 * The link holder starts their own identity check.
 *
 * With a real provider this starts the check and returns where the person
 * completes it (`hostedUrl`). The result arrives later, through the webhook
 * or checkIdentityResult. With the simulator there is nowhere to go, so the
 * result is fetched at once, and the person may choose how the demo check
 * ends. That choice is only ever passed to the simulator: a real provider's
 * answer cannot be set from here.
 *
 * This records the result of a check. It decides nothing about the party.
 */
export async function runIdentityCheck(ctx: Ctx, input: RunIdentityCheckInput = {}) {
  if (ctx.caller.kind !== 'link') throw notPermitted()
  const data = parse(runIdentityCheckInput, input)
  requireLinkConsent(await linkFlowView(ctx))
  const partyId = ctx.caller.partyId
  const identity = ctx.gateways.identity
  const before = linkIdentityState(await ctx.store.verifications.list(ctx.orgId, { partyId }))
  if (before === 'passed') return { state: before, hostedUrl: null, simulated: identity.simulated }
  if (data.simulatedOutcome !== undefined) {
    if (!identity.simulated || identity.simulateIdentity === undefined) throw new UseCaseError('invalid_input', 'A real identity check cannot be given an outcome', ['simulatedOutcome'])
    identity.simulateIdentity({ partyId, outcome: data.simulatedOutcome })
  }
  const started = await startVerification(ctx, { partyId, ...(data.returnUrl !== undefined ? { returnUrl: data.returnUrl } : {}) })
  if (identity.simulated) await applyVerificationResult(ctx, { verificationId: started.verificationId })
  const state = linkIdentityState(await ctx.store.verifications.list(ctx.orgId, { partyId }))
  return { state, hostedUrl: started.hostedUrl, simulated: identity.simulated }
}

/**
 * Ask the provider where the link holder's latest check stands, after they
 * say they have finished it. Safe to call again and again: an unchanged
 * answer writes nothing.
 */
export async function checkIdentityResult(ctx: Ctx) {
  if (ctx.caller.kind !== 'link') throw notPermitted()
  const partyId = ctx.caller.partyId
  const rows = await ctx.store.verifications.list(ctx.orgId, { partyId })
  const latest = latestVerification(rows)
  if (latest !== undefined && latest.status !== 'completed' && latest.providerReference !== null) {
    await applyVerificationResult(ctx, { verificationId: latest.id })
  }
  return { state: linkIdentityState(await ctx.store.verifications.list(ctx.orgId, { partyId })) }
}
