/**
 * Plans. Prices live here and nowhere else (brief, section 10).
 *
 * Every price is null on purpose: the owner has not set prices, and the build
 * never invents one. A null price is shown as "Price not set" and checkout
 * stays closed until it is filled in. Seats and included verifications are
 * null for the same reason.
 */
import type { BillingPlan } from '../server/gateways/types'

export const PRICE_NOT_SET = null

export const PLANS: readonly BillingPlan[] = [
  {
    id: 'brokerage',
    nameKey: 'brokerage',
    monthlyPriceAed: PRICE_NOT_SET, // Price not set
    seatsIncluded: null,
    verificationsIncluded: null,
    overagePerVerificationAed: PRICE_NOT_SET, // Price not set
    managedService: false,
  },
  {
    id: 'brokerage_managed',
    nameKey: 'brokerageManaged',
    monthlyPriceAed: PRICE_NOT_SET, // Price not set
    seatsIncluded: null,
    verificationsIncluded: null,
    overagePerVerificationAed: PRICE_NOT_SET, // Price not set
    managedService: true,
  },
  {
    id: 'developer',
    nameKey: 'developer',
    monthlyPriceAed: PRICE_NOT_SET, // Price not set
    seatsIncluded: null,
    verificationsIncluded: null,
    overagePerVerificationAed: PRICE_NOT_SET, // Price not set
    managedService: false,
  },
]
