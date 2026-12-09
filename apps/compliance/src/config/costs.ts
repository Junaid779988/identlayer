/**
 * What each provider call costs us, for the platform admin's usage page.
 *
 * Every figure is null on purpose: no contract price has been given, and the
 * build never invents one. A null cost is shown as "not set" and no total is
 * worked out from it. Fill these in from the signed Sumsub order form.
 */
export const PROVIDER_COSTS: {
  /** AED per Sumsub identity verification. */
  sumsubVerificationAed: number | null
  /** AED per Sumsub AML screening. */
  sumsubScreeningAed: number | null
} = {
  sumsubVerificationAed: null, // Not set
  sumsubScreeningAed: null, // Not set
}
