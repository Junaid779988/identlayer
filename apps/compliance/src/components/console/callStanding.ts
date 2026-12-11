/**
 * How every surface that shows a screening match call shows its standing
 * (calls pass, 11 December 2026). One reading for the console's match list,
 * party page and review (the desk and provider consoles draw the same
 * screens) and the dealer customer and supplier files:
 *
 *  - no call: "Waiting for a call";
 *  - a call whose list entry has not changed since: the call itself;
 *  - a call whose list entry changed since (core matchCallStanding,
 *    `needs_new_call`): "Needs a new call", with the earlier call kept
 *    visible beside it as "Earlier call: ...". The earlier call is never
 *    changed (append-only); a new call is a new row.
 *
 * The standing comes from callStandingOf (server/usecases/_facts.ts), which
 * only officer reads return. src/test/match-call-surfaces.test.ts lists every
 * file that renders a call and holds each to this helper.
 *
 * What a call on a changed entry counts for in the engine (canProceed, the
 * sanctions reports) until a new call is made is open question 270: the
 * engine still reads the earlier call.
 */
import type { MatchCallStanding } from '@identlayer/core'
import type { MatchStateValue } from '@identlayer/ui'

export type ShownCall = 'false_positive' | 'partial' | 'confirmed'

export interface CallStandingView {
  /** The state drawn: icon plus label (MatchState or StatusPill through matchStatus). */
  state: MatchStateValue
  /** The console message key of the label. */
  label: 'review.needsNewCall' | 'review.waiting' | `matches.call.${ShownCall}`
  /** The earlier call, shown beside "Needs a new call"; null otherwise. */
  earlierCall: ShownCall | null
  /** True while an officer has a call to make. */
  waiting: boolean
}

export function callStandingView(standing: Pick<MatchCallStanding, 'state'>, decision: ShownCall | null): CallStandingView {
  if (standing.state === 'needs_new_call' && decision !== null) return { state: 'waiting', label: 'review.needsNewCall', earlierCall: decision, waiting: true }
  if (decision === null) return { state: 'waiting', label: 'review.waiting', earlierCall: null, waiting: true }
  return { state: decision, label: `matches.call.${decision}`, earlierCall: null, waiting: false }
}
