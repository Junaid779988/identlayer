import { describe, expect, it } from 'vitest'
import { isLinkStatusView, linkStatusView, ownerLinkProgress } from './linkStatus'

const base = {
  organisation: 'Demo Realty',
  name: 'Demo Holdings Ltd',
  sentAt: '2026-12-09T06:00:00.000Z',
  steps: ['consent', 'identity', 'owners', 'funds', 'review'] as const,
}

describe('the buyer status page', () => {
  it('reads an owner from what they did themselves', () => {
    expect(ownerLinkProgress({ sent: false, consentGiven: false, identityStarted: false })).toBe('waiting')
    expect(ownerLinkProgress({ sent: false, consentGiven: true, identityStarted: false })).toBe('started')
    expect(ownerLinkProgress({ sent: false, consentGiven: false, identityStarted: true })).toBe('started')
    expect(ownerLinkProgress({ sent: true, consentGiven: false, identityStarted: false })).toBe('sent')
  })

  it('lists the steps sent without the review, and counts the owners still to finish', () => {
    const view = linkStatusView({
      ...base,
      owners: [
        { displayName: 'Demo Owner One', forEntity: null, facts: { sent: true, consentGiven: true, identityStarted: true } },
        { displayName: 'Demo Owner Two', forEntity: 'Demo Parent Ltd', facts: { sent: false, consentGiven: true, identityStarted: false } },
        { displayName: 'Demo Owner Three', forEntity: null, facts: { sent: false, consentGiven: false, identityStarted: false } },
      ],
    })
    expect(view.stepsSent).toEqual(['consent', 'identity', 'owners', 'funds'])
    expect(view.owners.map((owner) => owner.progress)).toEqual(['sent', 'started', 'waiting'])
    expect(view.owners.map((owner) => owner.key)).toEqual(['owner-1', 'owner-2', 'owner-3'])
    expect(view.ownersToFinish).toBe(2)
    expect(isLinkStatusView(view)).toBe(true)
  })

  it('drops anything passed in beyond its own fields', () => {
    const view = linkStatusView({
      ...base,
      owners: [{ displayName: 'Demo Owner', forEntity: null, facts: { sent: false, consentGiven: false, identityStarted: false, status: 'declined', onHold: true } as never }],
      status: 'declined',
      riskRating: 'high',
    } as never)
    const text = JSON.stringify(view)
    expect(text).not.toMatch(/declined|onHold|riskRating|high/)
    expect(isLinkStatusView(view)).toBe(true)
  })

  it('refuses any value with a field the view does not have', () => {
    const view = linkStatusView({ ...base, owners: [] })
    expect(isLinkStatusView({ ...view, status: 'cleared' })).toBe(false)
    expect(isLinkStatusView({ ...view, owners: [{ key: 'owner-1', displayName: 'Demo', forEntity: null, progress: 'cleared' }] })).toBe(false)
    expect(isLinkStatusView({ ...view, owners: [{ key: 'owner-1', displayName: 'Demo', forEntity: null, progress: 'sent', status: 'on_hold' }] })).toBe(false)
    expect(isLinkStatusView({ ...view, stepsSent: ['review'] })).toBe(false)
    expect(isLinkStatusView(null)).toBe(false)
  })
})
