/**
 * Service level targets for managed clients, by client organisation id.
 *
 * A target is our own service promise to a client on the managed plan: every
 * open item in the client's queue is handled within this many business days
 * of arriving. It is a commercial number the owner sets, not a regulatory
 * rule, so it cites no source. Until the owner sets one, a client has none and
 * the desk shows "Not set" (docs/OPEN_QUESTIONS.md, question 73).
 *
 *   'org-id': { openItemBusinessDays: 3 }
 */
import { checkDeskServiceTarget, type DeskServiceTarget } from '@identlayer/core'

export const DESK_SERVICE_TARGETS: Readonly<Record<string, DeskServiceTarget | null>> = {}

/** The target for one client, or null when the owner has not set one. */
export function deskServiceTargetFor(orgId: string, targets: Readonly<Record<string, DeskServiceTarget | null>> = DESK_SERVICE_TARGETS): DeskServiceTarget | null {
  const target = Object.hasOwn(targets, orgId) ? targets[orgId] : undefined
  return target === undefined || target === null ? null : checkDeskServiceTarget(target)
}
