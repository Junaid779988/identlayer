/**
 * Billing. Plans come from config and every price is "Price not set", so the
 * gateway is `not_configured`: checkout and the portal refuse with
 * NotConfiguredError and there are no invoices. The Stripe client goes here
 * once prices are set in src/config/plans.ts and STRIPE_SECRET_KEY is given.
 */
import { PLANS } from '../../config/plans'
import { NotConfiguredError, type BillingGateway } from './types'

export function createBillingGateway(): BillingGateway {
  return {
    mode: 'not_configured',
    plans: () => [...PLANS],
    /* Seam: Stripe Checkout opens once prices are set in src/config/plans.ts and STRIPE_SECRET_KEY is given. */
    async startCheckout() {
      throw new NotConfiguredError('Billing (prices are not set)')
    },
    /* Seam: the Stripe customer portal, same condition. */
    async openPortal() {
      throw new NotConfiguredError('Billing (prices are not set)')
    },
    async invoices() {
      return []
    },
  }
}
