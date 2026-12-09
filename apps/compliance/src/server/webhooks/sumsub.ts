/**
 * What the Sumsub webhook route does, without Next, so it can be tested.
 *
 * A webhook is only a prompt. The signature proves the sender, the body names
 * the applicant, and the result is then fetched from the provider's API by
 * applyVerificationResult. Nothing in the body is stored or trusted beyond
 * the applicant id.
 *
 * Status codes follow the "Timing" section of
 * https://docs.sumsub.com/docs/webhook-manager as quoted in core's sumsub.ts:
 * 401, 403 and 404 are treated as permanent and not retried, every other
 * non-2xx is retried. So a failure of our own is always 503, and only a
 * request that is not from Sumsub gets 401.
 */
import { receiveSumsubWebhook, type WebhookHeaders, type WebhookSeenStore } from '@identlayer/core'
import type { SystemPort } from '../system'
import { applyVerificationResult, type Ctx } from '../usecases'

export const SUMSUB_WEBHOOK_ACTOR = 'webhook:sumsub'

export interface SumsubWebhookDeps {
  /** The secret set on the webhook in the Sumsub dashboard. Undefined or empty means not configured. */
  secretKey: string | undefined
  seenStore: WebhookSeenStore
  system: Pick<SystemPort, 'findVerification'>
  /** A system context inside one organisation. */
  contextFor(orgId: string): Promise<Ctx>
  /** True in production, where test and sandbox webhooks must not change records. */
  refuseTestEvents: boolean
}

export type SumsubWebhookAnswer = { status: 200 | 400 | 401 | 503; body: { received: boolean; outcome: string } }

export async function handleSumsubWebhook(input: { rawBody: string; headers: WebhookHeaders }, deps: SumsubWebhookDeps): Promise<SumsubWebhookAnswer> {
  if (deps.secretKey === undefined || deps.secretKey.length === 0) return { status: 503, body: { received: false, outcome: 'not_configured' } }
  const outcome = await receiveSumsubWebhook({ rawBody: input.rawBody, headers: input.headers, secretKey: deps.secretKey, seenStore: deps.seenStore })
  if (outcome.status === 'rejected') {
    return { status: outcome.reason === 'invalid_payload' ? 400 : 401, body: { received: false, outcome: 'rejected' } }
  }
  if (outcome.status === 'duplicate') return { status: 200, body: { received: true, outcome: 'duplicate' } }

  const { payload, dedupeKey } = outcome
  try {
    if (deps.refuseTestEvents && (payload.testMode === true || payload.sandboxMode === true)) {
      return { status: 200, body: { received: true, outcome: 'ignored_test_event' } }
    }
    if (payload.applicantId === undefined) return { status: 200, body: { received: true, outcome: 'ignored_no_applicant' } }
    const found = await deps.system.findVerification(payload.applicantId)
    /* Not one of ours, or not stored yet. Give the key back and ask for a retry: the next delivery may find it. */
    if (found === null) {
      await deps.seenStore.forget?.(dedupeKey)
      return { status: 503, body: { received: false, outcome: 'unknown_applicant' } }
    }
    await applyVerificationResult(await deps.contextFor(found.orgId), { verificationId: found.verification.id })
    return { status: 200, body: { received: true, outcome: 'applied' } }
  } catch {
    /* Our own failure: forget the delivery so the retry is handled, and never answer 401, 403 or 404. */
    await deps.seenStore.forget?.(dedupeKey)
    return { status: 503, body: { received: false, outcome: 'failed' } }
  }
}
