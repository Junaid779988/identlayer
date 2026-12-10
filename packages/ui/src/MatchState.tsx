import type { ReactNode } from 'react'
import { StatusPill } from './StatusPill'
import type { Status } from './sectors'

/** A possible screening match: waiting for the officer's call, or the call in force. */
export const MATCH_STATES = ['waiting', 'false_positive', 'partial', 'confirmed'] as const
export type MatchStateValue = (typeof MATCH_STATES)[number]

/**
 * Each match state as one of the four statuses of brief 6.3, so the icon says
 * what the call did: a match waiting for a call is in progress (loader); "not
 * the same person" clears the match (check-circle, the icon brief 6.3 keeps
 * for Cleared, and only for a call that clears); a partial match puts the
 * party on hold until more is known (pause-circle); a confirmed match is
 * declined (x-circle). The same mapping as the console's match review page.
 * "Decided" on its own is never a state: brief 6.2.4 asks for the reason, not
 * just the result, so the call made is always named.
 */
export const matchStatus: Record<MatchStateValue, Status> = {
  waiting: 'progress',
  false_positive: 'cleared',
  partial: 'hold',
  confirmed: 'declined',
}

export type MatchStateProps = {
  state: MatchStateValue
  /** Always shown next to the icon, and names the call when one is made. */
  label: ReactNode
  size?: 'sm' | 'md'
  className?: string
}

/** A screening match's state: icon plus label on its status tint (stroke 1.75, through StatusPill). */
export function MatchState({ state, label, size = 'sm', className }: MatchStateProps) {
  return (
    <span data-match-state={state} className="inline-flex max-w-full">
      <StatusPill status={matchStatus[state]} label={label} size={size} {...(className ? { className } : {})} />
    </span>
  )
}
