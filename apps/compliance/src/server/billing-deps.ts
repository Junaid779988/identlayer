/**
 * What the Stripe webhook route and the billing usage job need, built for
 * the data mode. Server only, like ./context.ts, whose system context it uses.
 */
import 'server-only'
import { getSystemContext } from './context'
import { getGateways } from './gateways'
import { reportBillingUsage, type BillingUsageOutcome } from './usecases'
import { STRIPE_WEBHOOK_ACTOR, type StripeWebhookDeps } from './webhooks/stripe'

export const BILLING_USAGE_ACTOR = 'job:billing_usage'

export function getStripeWebhookDeps(): StripeWebhookDeps {
  const gateways = getGateways()
  return {
    billing: gateways.billing,
    records: gateways.billingRecords,
    contextFor: (orgId) => getSystemContext(orgId, STRIPE_WEBHOOK_ACTOR),
    now: () => new Date(),
    organisationExists: async (orgId) => (await (await getSystemContext(orgId, STRIPE_WEBHOOK_ACTOR)).system.organisationType(orgId)) !== null,
  }
}

/**
 * Report overage for every organisation with a subscription on record. Run by
 * a scheduler through /api/jobs/billing-usage; nothing calls it on a
 * schedule yet (open question 131). One organisation's failure does not stop
 * the others.
 */
export async function runBillingUsageJob(): Promise<{ organisations: number; reported: number; failed: number; outcomes: Record<string, number> }> {
  const gateways = getGateways()
  const outcomes: Record<string, number> = {}
  let reported = 0
  let failed = 0
  const orgIds = await gateways.billingRecords.orgIds()
  for (const orgId of orgIds) {
    let result: BillingUsageOutcome
    try {
      result = await reportBillingUsage(await getSystemContext(orgId, BILLING_USAGE_ACTOR))
    } catch (error) {
      failed += 1
      console.error('[billing] usage report failed for one organisation:', error instanceof Error ? error.name : 'unknown')
      continue
    }
    outcomes[result.outcome] = (outcomes[result.outcome] ?? 0) + 1
    if (result.outcome === 'reported') reported += result.value
  }
  return { organisations: orgIds.length, reported, failed, outcomes }
}
