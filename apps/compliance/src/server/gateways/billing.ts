/**
 * Billing. Two gateways behind one interface (./types.ts, BillingGateway):
 *
 *  - not configured (local mode, and any mode without STRIPE_SECRET_KEY):
 *    plans come from config, every amount is "Price not set", checkout and
 *    the portal refuse with NotConfiguredError, there are no invoices and no
 *    webhook is accepted. Local mode always uses this one, so the demo never
 *    touches the network.
 *  - Stripe (./billing-stripe.ts): supabase mode with STRIPE_SECRET_KEY.
 *
 * Plans and the names of their price variables live in src/config/plans.ts.
 */
import { PLANS } from '../../config/plans'
import { createStripeBillingGateway, stripeBillingConfig, type StripeHttpClient } from './billing-stripe'
import { NotConfiguredError, type BillingGateway } from './types'

export function createBillingGateway(): BillingGateway {
  return {
    mode: 'not_configured',
    plans: () => [...PLANS],
    checkoutReady: () => false,
    livemode: null,
    async offers() {
      return PLANS.map((plan) => ({ planId: plan.id, monthlyPriceAed: plan.monthlyPriceAed, overagePerVerificationAed: plan.overagePerVerificationAed, checkoutReady: false }))
    },
    async startCheckout() {
      throw new NotConfiguredError('Billing (prices are not set)')
    },
    async openPortal() {
      throw new NotConfiguredError('Billing (prices are not set)')
    },
    async expireCheckout() {
      throw new NotConfiguredError('Billing (prices are not set)')
    },
    async invoices() {
      return []
    },
    async subscription() {
      throw new NotConfiguredError('Billing')
    },
    readWebhook() {
      throw new NotConfiguredError('Billing webhooks')
    },
    usageReporting: () => false,
    async reportUsage() {
      throw new NotConfiguredError('Billing usage')
    },
  }
}

/**
 * The gateway for production: Stripe when STRIPE_SECRET_KEY is set,
 * otherwise the closed one above. `httpClient` is for tests only (a fake at
 * the HTTP boundary, passed to the Stripe SDK).
 */
export function createProductionBillingGateway(env: NodeJS.ProcessEnv = process.env, httpClient?: StripeHttpClient): BillingGateway {
  const config = stripeBillingConfig(env)
  return config === null ? createBillingGateway() : createStripeBillingGateway(config, httpClient)
}
