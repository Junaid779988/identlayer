import { MatchState } from '@identlayer/ui'
import type { ConsoleT } from './parts'
import type { CallStandingView } from './callStanding'

/**
 * A match call's standing as a row shows it (calls pass): the state, icon plus
 * label, and under "Needs a new call" the earlier call, which stays on record.
 * Used by the console party page and the dealer customer and supplier files;
 * the match list and the review draw the same view in their own layout.
 */
export function CallStandingState({ t, view, size }: { t: ConsoleT; view: CallStandingView; size?: 'sm' | 'md' }) {
  const state = <MatchState state={view.state} label={t(view.label)} {...(size ? { size } : {})} />
  if (view.earlierCall === null) return state
  return (
    <span className="flex flex-col items-start gap-1" data-testid="call-needs-new" data-earlier-call={view.earlierCall}>
      {state}
      <span className="text-caption font-normal text-ink-2">{t('review.earlierCall', { call: t(`matches.call.${view.earlierCall}`) })}</span>
    </span>
  )
}
