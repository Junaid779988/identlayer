/**
 * Where a back link may lead when the address says where the person came from
 * (dealer pass, 10 December 2026). The match review page is opened from the
 * console's match list and from a dealer officer's customer or supplier file;
 * its back link returns to the file only when `from` is one of these paths,
 * matched whole. Nothing else is followed: no scheme, no host, no `//`, no
 * backslash, no query, no fragment, no dot segment, no percent escape. The
 * same allowlist approach as core EMAIL_LINK_PATHS, with the same record id
 * segment (letters, digits, `_` and `-`, up to 128). Anything outside the list
 * is ignored and the back link goes to the list as before, so the parameter
 * can never send a person to another site or another surface.
 */

export type MatchReturnKind = 'dealerCustomer' | 'dealerSupplier'

const MATCH_RETURN_PATHS: readonly { kind: MatchReturnKind; path: RegExp }[] = [
  /* The dealer officer's customer file (components/dealer/parts.tsx officerCustomerHref). */
  { kind: 'dealerCustomer', path: /^\/dealer\/officer\/customers\/[A-Za-z0-9_-]{1,128}$/ },
  /* The dealer officer's supplier file (supplierHref). */
  { kind: 'dealerSupplier', path: /^\/dealer\/officer\/suppliers\/[A-Za-z0-9_-]{1,128}$/ },
]

/** The file a match review returns to, or null when `from` is missing, repeated or not on the list. */
export function matchReturnOf(from: string | readonly string[] | undefined | null): { kind: MatchReturnKind; href: string } | null {
  if (typeof from !== 'string' || from.length > 200) return null
  const hit = MATCH_RETURN_PATHS.find((entry) => entry.path.test(from))
  return hit === undefined ? null : { kind: hit.kind, href: from }
}

/** A match review's address with the file it was opened from, for the back link. `returnPath` must be on the list; anything else is left off. */
export function withMatchReturn(reviewHref: string, returnPath: string): string {
  return matchReturnOf(returnPath) === null ? reviewHref : `${reviewHref}?from=${encodeURIComponent(returnPath)}`
}
