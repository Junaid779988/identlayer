/**
 * What the Stripe webhook route and the billing usage job need, built for
 * the data mode. Server only, like ./context.ts, whose system context it uses.
 */
import 'server-only'
import { getSystemContext } from './context'
import { dataMode } from './env'
import { getGateways } from './gateways'
import { cachedPlanAmounts, reportBillingUsage, type BillingUsageOutcome } from './usecases'
import { STRIPE_WEBHOOK_ACTOR, type StripeWebhookDeps } from './webhooks/stripe'

export const BILLING_USAGE_ACTOR = 'job:billing_usage'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
/** Only used to reach the system port; nothing is read or written for it. */
const PLATFORM_PROBE = '00000000-0000-0000-0000-000000000000'

export function getStripeWebhookDeps(): StripeWebhookDeps {
  const gateways = getGateways()
  return {
    billing: gateways.billing,
    records: gateways.billingRecords,
    contextFor: (orgId) => getSystemContext(orgId, STRIPE_WEBHOOK_ACTOR),
    now: () => new Date(),
    /* In supabase mode an id that is not a uuid cannot exist, and asking the database would fail on the cast (and answer 503 for ever). */
    organisationExists: async (orgId) => {
      if (dataMode() === 'supabase' && !UUID.test(orgId)) return false
      return (await (await getSystemContext(orgId, STRIPE_WEBHOOK_ACTOR)).system.organisationType(orgId)) !== null
    },
    platformContext: async () => {
      /* The system port does not depend on the organisation, so any context reaches it. */
      const probe = await getSystemContext(PLATFORM_PROBE, STRIPE_WEBHOOK_ACTOR)
      const platform = (await probe.system.platformOrganisations()).find((org) => org.type === 'platform')
      return platform === undefined ? null : getSystemContext(platform.id, STRIPE_WEBHOOK_ACTOR)
    },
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
    reported += result.late ?? 0
  }
  return { organisations: orgIds.length, reported, failed, outcomes }
}

/**
 * The plans with their amounts for the public pricing page, where nobody is
 * signed in: Stripe's when billing is connected, config otherwise
 * (plansWithAmounts), read from Stripe at most once every five minutes
 * (cachedPlanAmounts) because anyone can load the page. Never an invented amount.
 */
const publicPlanAmounts = cachedPlanAmounts({ ttlMs: 5 * 60_000 })
export async function publicPlans() {
  return publicPlanAmounts(getGateways().billing)
}
