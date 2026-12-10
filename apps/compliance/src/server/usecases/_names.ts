/**
 * Names the email check takes out whole (core assertNoTippingOff's `names`):
 * an organisation's name (a brokerage, a developer, a managed service) and a
 * deal's community and unit (a dealer's goods and an engagement's title are
 * kept as the community). They are repeated to a reader in emails sent in
 * the brokerage's name, unread, so they are held to core nameRefusal where
 * they are saved (hardening pass, 10 December 2026): no address, and no
 * refused word other than the few that are ordinary in names ("Holding",
 * "Flag", "Match"). The list is core's, one list for every sector pack: no
 * pack has a tipping-off list of its own (CLAUDE.md rule 3 applies to all).
 */
import { nameRefusal } from '@identlayer/core'
import { z } from 'zod'
import { FIELD_REFUSALS, NAME_REFUSALS, type RefusedField } from '../../config/name-refusals'

/*
 * Plain words for the refusal, which name no refused word: the API passes
 * them to its client as they are, and agents and sales staff type these
 * names (words pass). The screens show their own words for a refused name.
 */
export { FIELD_REFUSALS, NAME_REFUSALS }

/**
 * A trimmed name of `min` to `max` characters that nameRefusal accepts. A
 * refusal is worded for `field` (FIELD_REFUSALS): a goods description, a
 * title, a community or a unit is not called a name (gaps pass).
 */
export function savedName(min: number, max: number, field: RefusedField = 'name') {
  return z
    .string()
    .trim()
    .min(min)
    .max(max)
    .superRefine((value, issue) => {
      const refusal = nameRefusal(value)
      if (refusal !== null) issue.addIssue({ code: 'custom', message: FIELD_REFUSALS[field][refusal] })
    })
}
