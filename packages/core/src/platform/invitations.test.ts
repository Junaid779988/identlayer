import { describe, expect, it } from 'vitest'
import {
  acceptanceRefusal,
  holdsSeat,
  invitationEmailHash,
  invitationExpiry,
  invitationState,
  invitationTokenHash,
  INVITATION_LIFETIME_DAYS,
  localInvitations,
  seatsTaken,
  type NewInvitation,
} from './invitations'
import { createLocalStore, localStoreAtomically } from './local-store'

const now = new Date('2026-12-10T08:00:00.000Z')
const pending = { status: 'pending' as const, expiresAt: invitationExpiry(now), emailHash: invitationEmailHash('demo.agent@demo.invalid') }

describe('invitation rules', () => {
  it('compares addresses trimmed and in any case, and never stores the token', () => {
    expect(invitationEmailHash('  Demo.Agent@Demo.Invalid ')).toBe(invitationEmailHash('demo.agent@demo.invalid'))
    expect(invitationTokenHash('a')).toMatch(/^[0-9a-f]{64}$/)
    expect(invitationTokenHash('a')).not.toBe(invitationTokenHash('b'))
    expect(INVITATION_LIFETIME_DAYS).toBe(14)
    expect(invitationExpiry(now)).toBe('2026-12-24T08:00:00.000Z')
  })

  it('reads a pending invitation as expired once its time is up, and only then', () => {
    expect(invitationState(pending, new Date('2026-12-24T07:59:59.999Z'))).toBe('pending')
    expect(invitationState(pending, new Date('2026-12-24T08:00:00.000Z'))).toBe('expired')
    expect(invitationState({ ...pending, status: 'accepted' }, new Date('2027-01-01T00:00:00.000Z'))).toBe('accepted')
  })

  it('holds a seat only while it can be accepted', () => {
    expect(holdsSeat(pending, now)).toBe(true)
    for (const status of ['accepted', 'withdrawn', 'expired'] as const) expect(holdsSeat({ ...pending, status }, now)).toBe(false)
    expect(holdsSeat(pending, new Date('2026-12-25T00:00:00.000Z'))).toBe(false)
    expect(seatsTaken(3, [pending, { ...pending, status: 'withdrawn' }, { ...pending, expiresAt: now.toISOString() }], now)).toBe(4)
  })

  it('refuses the wrong address, and used, withdrawn or expired invitations whoever asks', () => {
    const right = pending.emailHash
    const wrong = invitationEmailHash('someone.else@demo.invalid')
    expect(acceptanceRefusal(pending, { emailHash: right, now })).toBeNull()
    expect(acceptanceRefusal(pending, { emailHash: wrong, now })).toBe('wrong_email')
    expect(acceptanceRefusal({ ...pending, status: 'accepted' }, { emailHash: right, now })).toBe('used')
    expect(acceptanceRefusal({ ...pending, status: 'withdrawn' }, { emailHash: wrong, now })).toBe('withdrawn')
    expect(acceptanceRefusal(pending, { emailHash: right, now: new Date('2026-12-30T00:00:00.000Z') })).toBe('expired')
  })
})

describe('invitations in the local store', () => {
  const input = (n: number, over: Partial<NewInvitation> = {}): NewInvitation => ({
    orgId: 'org-demo-a',
    emailHash: invitationEmailHash(`demo.person${String(n)}@demo.invalid`),
    role: 'agent',
    tokenHash: invitationTokenHash(`token-${String(n)}`),
    invitedBy: 'user-demo-owner',
    seatLimit: null,
    expiresAt: invitationExpiry(now),
    ...over,
  })

  async function setUp(members: number) {
    const store = await createLocalStore({ now: () => now })
    await store.organisations.insert({ id: 'org-demo-a', type: 'brokerage', name: 'Demo Realty', slug: 'demo-realty', tradeLicenceNumber: null, licensingAuthority: null, jurisdictionKind: null, goamlOrgReference: null, branding: {}, sectorPackIds: [], plan: null })
    for (let n = 0; n < members; n += 1) await store.memberships.insert('org-demo-a', { userId: n === 0 ? 'user-demo-owner' : `user-demo-${String(n)}`, role: n === 0 ? 'owner' : 'agent', mfaRequired: false })
    const port = localInvitations(store)
    if (port === null) throw new Error('no local invitations')
    return { store, port }
  }

  it('never lets two invitations at once take the last seat', async () => {
    const { port } = await setUp(2)
    const results = await Promise.all([1, 2, 3, 4].map((n) => port.create(input(n, { seatLimit: 3 }), now)))
    expect(results.filter((item) => item.result === 'created')).toHaveLength(1)
    expect(results.filter((item) => item.result === 'seats_full')).toHaveLength(3)
    expect(await port.list('org-demo-a')).toHaveLength(1)
  })

  it('frees the seat when an invitation is withdrawn, accepted or runs out', async () => {
    const { port } = await setUp(1)
    const first = await port.create(input(1, { seatLimit: 2 }), now)
    expect(first.result).toBe('created')
    expect((await port.create(input(2, { seatLimit: 2 }), now)).result).toBe('seats_full')
    if (first.result !== 'created') throw new Error('not created')
    expect(await port.close('org-demo-a', first.invitation.id, { status: 'withdrawn', by: 'user-demo-0', at: now })).toBe('closed')
    expect(await port.close('org-demo-a', first.invitation.id, { status: 'accepted', by: 'user-demo-9', at: now })).toBe('not_pending')
    const second = await port.create(input(2, { seatLimit: 2, expiresAt: new Date(now.getTime() + 1000).toISOString() }), now)
    expect(second.result).toBe('created')
    /* After its time the same address may be invited again, and the old one reads expired. */
    const later = new Date(now.getTime() + 2000)
    expect((await port.create(input(2, { seatLimit: 2, tokenHash: invitationTokenHash('token-2b') }), later)).result).toBe('created')
    expect((await port.list('org-demo-a')).map((row) => row.status).sort()).toEqual(['expired', 'pending', 'withdrawn'])
  })

  it('keeps one pending invitation per address, and closes one acceptance of two at once', async () => {
    const { port } = await setUp(1)
    const made = await port.create(input(1), now)
    expect((await port.create(input(1, { tokenHash: invitationTokenHash('other') }), now)).result).toBe('already_invited')
    if (made.result !== 'created') throw new Error('not created')
    const closes = await Promise.all([1, 2].map(() => port.close('org-demo-a', made.invitation.id, { status: 'accepted', by: 'user-demo-5', at: now })))
    expect(closes.sort()).toEqual(['closed', 'not_pending'])
    expect((await port.byTokenHash(invitationTokenHash('token-1')))?.status).toBe('accepted')
  })

  it('takes back an invitation written inside a transaction that fails', async () => {
    const { store, port } = await setUp(1)
    const atomically = localStoreAtomically(store)
    if (atomically === null) throw new Error('no transaction')
    await expect(
      atomically(async () => {
        await port.create(input(1), now)
        throw new Error('later step failed')
      }),
    ).rejects.toThrow('later step failed')
    expect(await port.list('org-demo-a')).toHaveLength(0)
  })
})
