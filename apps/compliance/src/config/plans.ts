/**
 * Plans. Prices live here and nowhere else (brief, section 10).
 *
 * Every price is null on purpose: the owner has not set prices, and the build
 * never invents one. A null price is shown as "Price not set" and checkout
 * stays closed until it is filled in. Seats and included verifications are
 * null for the same reason.
 *
 * Stripe prices are configuration too, by environment, because a price id
 * belongs to one Stripe account (test or live): each plan names the variable
 * that holds its base price id (licensed, per seat) and its overage price id
 * (metered, attached to the meter named by STRIPE_METER_EVENT_NAME). While a
 * plan's base price id is not set, checkout for it stays closed. The amount
 * shown is read from Stripe for that price, never written here.
 */
import type { BillingPlan } from '../server/gateways/types'

export const PRICE_NOT_SET = null

export const PLANS: readonly BillingPlan[] = [
  {
    id: 'brokerage',
    stripePriceEnv: 'STRIPE_PRICE_BROKERAGE',
    stripeOveragePriceEnv: 'STRIPE_PRICE_BROKERAGE_OVERAGE',
    nameKey: 'brokerage',
    monthlyPriceAed: PRICE_NOT_SET, // Price not set
    seatsIncluded: null,
    verificationsIncluded: null,
    overagePerVerificationAed: PRICE_NOT_SET, // Price not set
    managedService: false,
  },
  {
    id: 'brokerage_managed',
    stripePriceEnv: 'STRIPE_PRICE_BROKERAGE_MANAGED',
    stripeOveragePriceEnv: 'STRIPE_PRICE_BROKERAGE_MANAGED_OVERAGE',
    nameKey: 'brokerageManaged',
    monthlyPriceAed: PRICE_NOT_SET, // Price not set
    seatsIncluded: null,
    verificationsIncluded: null,
    overagePerVerificationAed: PRICE_NOT_SET, // Price not set
    managedService: true,
  },
  {
    id: 'developer',
    stripePriceEnv: 'STRIPE_PRICE_DEVELOPER',
    stripeOveragePriceEnv: 'STRIPE_PRICE_DEVELOPER_OVERAGE',
    nameKey: 'developer',
    monthlyPriceAed: PRICE_NOT_SET, // Price not set
    seatsIncluded: null,
    verificationsIncluded: null,
    overagePerVerificationAed: PRICE_NOT_SET, // Price not set
    managedService: false,
  },
]
