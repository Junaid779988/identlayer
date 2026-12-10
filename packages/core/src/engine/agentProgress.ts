/**
 * What an agent is told about where a party and a deal stand, and who the
 * next step waits on.
 *
 * No tipping off (brief, section 2 rule 3): the inputs are only things an
 * agent may already know. Whether a link was sent and is still open, which of
 * the party's own steps are done, whether the party has handed their checks
 * in, and whether an officer has finished with the deal. Screening results,
 * matches, risk ratings, holds and reports are not inputs, so nothing about
 * them can change the answer. A deal with a report draft and a deal without
 * one read the same way.
 */

export type AgentStepValue = 'done' | 'open' | 'try_again' | 'not_needed'

export interface AgentPartyFacts {
  steps: { identity: AgentStepValue; owners: AgentStepValue; sourceOfFunds: AgentStepValue; screening: AgentStepValue }
  /** True once the party has handed their checks in through their link. Read from the party's own act, never from a status an officer can set. */
  handedIn: boolean
  /** The newest link for this party, or null when none was ever sent. */
  latestLink: { expiresAt: string; usedAt: string | null } | null
  /** ISO time of the request. */
  now: string
}

/**
 * Where one party stands, as the agent sees it.
 *
 *  - `needs_link`: no link yet. Waits on the agent.
 *  - `link_expired`: the newest link ran out before the party finished. Waits on the agent.
 *  - `try_again`: the identity check did not confirm who the party is: the provider asked them to
 *    try again (RETRY) or gave a final answer (FINAL). The agent is told neither which nor why
 *    (workspace.json "Identity not confirmed"); the party's link shows them what to do next. Waits on the party.
 *  - `with_party`: a link is open and the party has steps left. Waits on the party.
 *  - `with_compliance`: the party handed in. Waits on compliance, whatever compliance found.
 */
export type AgentPartyStage = 'needs_link' | 'link_expired' | 'try_again' | 'with_party' | 'with_compliance'

export type AgentWaitingOn = 'you' | 'party' | 'compliance' | 'nobody'

export function agentPartyStage(facts: AgentPartyFacts): AgentPartyStage {
  if (facts.handedIn) return 'with_compliance'
  if (facts.latestLink === null) return 'needs_link'
  const expired = Date.parse(facts.latestLink.expiresAt) <= Date.parse(facts.now)
  if (expired) return 'link_expired'
  if (facts.steps.identity === 'try_again') return 'try_again'
  return 'with_party'
}

export function waitingOnForStage(stage: AgentPartyStage): Exclude<AgentWaitingOn, 'nobody'> {
  if (stage === 'needs_link' || stage === 'link_expired') return 'you'
  if (stage === 'with_compliance') return 'compliance'
  return 'party'
}

/** The deal's next step, from the agent's side. */
export type AgentDealNext = 'add_buyer' | 'send_links' | 'wait_for_parties' | 'wait_for_compliance' | 'finished'

export interface AgentDealFacts {
  /** The only three outcomes an agent is told. Comes from the latest recorded decision on the deal. */
  outcome: 'with_compliance' | 'cleared' | 'declined'
  parties: ReadonlyArray<{ side: 'buyer' | 'seller'; stage: AgentPartyStage }>
}

/**
 * Who the deal waits on and what comes next. The agent's own work comes first
 * (a buyer to add, a link to send), then the parties, then compliance.
 */
export function agentDealNext(facts: AgentDealFacts): { next: AgentDealNext; waitingOn: AgentWaitingOn } {
  if (facts.outcome !== 'with_compliance') return { next: 'finished', waitingOn: 'nobody' }
  if (!facts.parties.some((party) => party.side === 'buyer')) return { next: 'add_buyer', waitingOn: 'you' }
  const waiting = facts.parties.map((party) => waitingOnForStage(party.stage))
  if (waiting.includes('you')) return { next: 'send_links', waitingOn: 'you' }
  if (waiting.includes('party')) return { next: 'wait_for_parties', waitingOn: 'party' }
  return { next: 'wait_for_compliance', waitingOn: 'compliance' }
}
