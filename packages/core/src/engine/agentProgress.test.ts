import { describe, expect, it } from 'vitest'
import { agentDealNext, agentPartyStage, waitingOnForStage, type AgentPartyFacts } from './agentProgress'

const NOW = '2026-12-09T06:00:00.000Z'
const open = { identity: 'open', owners: 'not_needed', sourceOfFunds: 'open', screening: 'open' } as const

function facts(overrides: Partial<AgentPartyFacts> = {}): AgentPartyFacts {
  return { steps: open, handedIn: false, latestLink: { expiresAt: '2026-12-10T06:00:00.000Z', usedAt: null }, now: NOW, ...overrides }
}

describe('agentPartyStage', () => {
  it('asks the agent for a link when none was sent', () => {
    expect(agentPartyStage(facts({ latestLink: null }))).toBe('needs_link')
  })

  it('asks the agent for a new link when the newest one ran out', () => {
    expect(agentPartyStage(facts({ latestLink: { expiresAt: NOW, usedAt: null } }))).toBe('link_expired')
  })

  it('waits on the party while a link is open, and says when identity must be tried again', () => {
    expect(agentPartyStage(facts())).toBe('with_party')
    expect(agentPartyStage(facts({ steps: { ...open, identity: 'try_again' } }))).toBe('try_again')
  })

  it('is with compliance once the party handed in, even with an expired link', () => {
    expect(agentPartyStage(facts({ handedIn: true, latestLink: { expiresAt: '2026-01-01T00:00:00.000Z', usedAt: null } }))).toBe('with_compliance')
  })

  it('maps each stage to who it waits on', () => {
    expect(waitingOnForStage('needs_link')).toBe('you')
    expect(waitingOnForStage('link_expired')).toBe('you')
    expect(waitingOnForStage('try_again')).toBe('party')
    expect(waitingOnForStage('with_party')).toBe('party')
    expect(waitingOnForStage('with_compliance')).toBe('compliance')
  })
})

describe('agentDealNext', () => {
  it('is finished once the deal is cleared or declined', () => {
    expect(agentDealNext({ outcome: 'cleared', parties: [] })).toEqual({ next: 'finished', waitingOn: 'nobody' })
    expect(agentDealNext({ outcome: 'declined', parties: [{ side: 'buyer', stage: 'with_party' }] })).toEqual({ next: 'finished', waitingOn: 'nobody' })
  })

  it('asks for a buyer first', () => {
    expect(agentDealNext({ outcome: 'with_compliance', parties: [{ side: 'seller', stage: 'with_compliance' }] })).toEqual({ next: 'add_buyer', waitingOn: 'you' })
  })

  it('puts the agent before the parties, and the parties before compliance', () => {
    expect(agentDealNext({ outcome: 'with_compliance', parties: [{ side: 'buyer', stage: 'with_party' }, { side: 'seller', stage: 'needs_link' }] }).waitingOn).toBe('you')
    expect(agentDealNext({ outcome: 'with_compliance', parties: [{ side: 'buyer', stage: 'with_compliance' }, { side: 'seller', stage: 'try_again' }] }).waitingOn).toBe('party')
    expect(agentDealNext({ outcome: 'with_compliance', parties: [{ side: 'buyer', stage: 'with_compliance' }] })).toEqual({ next: 'wait_for_compliance', waitingOn: 'compliance' })
  })

  it('takes no input about screening, matches, risk or reports, so it cannot depend on them', () => {
    /* The facts type is the whole input. This pins its keys, so adding one is a visible change. */
    const keys = Object.keys(facts()).sort()
    expect(keys).toEqual(['handedIn', 'latestLink', 'now', 'steps'])
  })
})
