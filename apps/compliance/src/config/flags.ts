/**
 * Feature flags. One place, so the server, the tests and the e2e runs agree.
 *
 * Every flag is off by default. A flag can be switched on only for demo
 * organisations (ids starting `org-demo-`), and only by its environment
 * variable set to `demo`: tests and e2e runs do that. No value turns a flag
 * on for a real customer. Opening a feature to customers is a change here,
 * after its open questions are answered.
 *
 * This is about features, not sectors. Which kinds of business a firm can
 * sign up for is in ./availability.ts.
 */

export const FLAGS = {
  /**
   * M10: a person who passed the identity check for one brokerage may reuse it
   * at another, with consent naming that brokerage. Waits on the provider
   * contract and endpoints for reusable identity sharing, and on legal review
   * of the consent wording (docs/OPEN_QUESTIONS.md).
   */
  reusableIdentity: { env: 'IDENTLAYER_FLAG_REUSABLE_IDENTITY' },
} as const

export type FlagId = keyof typeof FLAGS

const DEMO_ORG_PREFIX = 'org-demo-'

/** True when the flag is on for this organisation. Off unless the variable says `demo` and the organisation is a demo one. */
export function flagOn(flag: FlagId, orgId: string, env: Record<string, string | undefined> = process.env): boolean {
  const value = env[FLAGS[flag].env]
  if (value !== 'demo') return false
  return orgId.startsWith(DEMO_ORG_PREFIX)
}
