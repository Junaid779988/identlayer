/** Billing. Interface only for now: plans come from config and every price is "Price not set". */
import { PLANS } from '../../config/plans'
import { NotConfiguredError, type BillingGateway } from './types'

export function createBillingGateway(): BillingGateway {
  return {
    plans: () => [...PLANS],
    /* Seam: Stripe checkout opens once prices are set in src/config/plans.ts and STRIPE_SECRET_KEY is given. */
    async startCheckout() {
      throw new NotConfiguredError('Billing (prices are not set)')
    },
  }
}
