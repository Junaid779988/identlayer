/** The console home's views (brief 7.1), console pass 10 December 2026. Periods come from the real date. */
import { clearedThisWeek, consoleWeek, dueThisWeek, dueToday } from '@identlayer/core'
import { describe, expect, it } from 'vitest'
import { seededHarness } from '../../test/harness'
import { DEMO_ORGS } from '../personas'
import messages from '../../messages/en/console.json'
import { consoleHomeForOfficer } from './index'

const REALTY = DEMO_ORGS.realty.id

describe('consoleHomeForOfficer', () => {
  it('splits the queue into Today and This week by the core definitions, and lists who has a link out', async () => {
    const h = await seededHarness({ clock: new Date() })
    const view = await consoleHomeForOfficer(h.as('officer'))
    expect(view.queue.length).toBeGreaterThan(0)
    expect(view.today).toEqual(view.queue.filter((item) => dueToday(item.deadline, h.now)))
    expect(view.thisWeek).toEqual(view.queue.filter((item) => dueThisWeek(item.deadline, h.now)))
    /* Today is inside This week; neither holds an item without a confirmed date. */
    for (const item of view.today) expect(view.thisWeek).toContain(item)
    for (const item of view.thisWeek) expect(['without_delay', 'due']).toContain(item.deadline.kind)
    /* Waiting on client: exactly the parties with a link out and nothing sent, on open deals. */
    const parties = await h.host.store.parties.list(REALTY)
    const deals = await h.host.store.deals.list(REALTY)
    const links = await h.host.store.dealParties.list(REALTY)
    const expected = links
      .filter((row) => ['invited', 'in_progress'].includes(parties.find((p) => p.id === row.partyId)?.status ?? '') && ['open', 'on_hold'].includes(deals.find((d) => d.id === row.dealId)?.status ?? ''))
      .map((row) => row.partyId)
      .sort()
    expect(view.waitingOnClient.map((item) => item.partyId).sort()).toEqual(expected)
    expect(expected.length).toBeGreaterThan(0)
    /* None of them is a queue item for that same reason: they wait on the person, not the officer. */
    for (const item of view.waitingOnClient) expect(item.linkSentAt === null || item.linkSentAt <= (item.linkExpiresAt ?? '9999')).toBe(true)
  })

  it('counts deals cleared this week from the decisions, and a new proceed decision adds one', async () => {
    const h = await seededHarness({ clock: new Date() })
    const before = await consoleHomeForOfficer(h.as('officer'))
    expect(before.clearedThisWeek).toBe(clearedThisWeek(await h.host.store.decisions.list(REALTY), h.now))
    /* The seed's cleared deal was decided last week. An officer decides it again now (straight on the record, as the queue's deals have blockers). */
    const officer = h.as('officer').caller
    if (officer.kind !== 'user') throw new Error('officer')
    const dealId = h.seed.deals.cleared
    expect(before.clearedThisWeek).toBe(0)
    await h.host.store.decisions.append(officer, REALTY, { subjectType: 'deal', subjectId: dealId, decision: 'proceed', reason: 'Demo reason to proceed again' })
    const latest = (await h.host.store.decisions.list(REALTY)).filter((row) => row.subjectId === dealId).at(-1)
    /* The store stamps it with the real time, which is in this week of the real date. */
    expect(Date.parse(latest?.createdAt ?? '')).toBeGreaterThanOrEqual(consoleWeek(new Date()).start.getTime())
    h.now = new Date()
    expect((await consoleHomeForOfficer(h.as('officer'))).clearedThisWeek).toBe(1)
    /* Held after clearing: it no longer counts. */
    await h.host.store.decisions.append(officer, REALTY, { subjectType: 'deal', subjectId: dealId, decision: 'hold', reason: 'Demo reason to hold' })
    h.now = new Date()
    expect((await consoleHomeForOfficer(h.as('officer'))).clearedThisWeek).toBe(0)
  })

  it('refuses every outsider and an unassigned managed officer, and never reaches another organisation (review, 10 December 2026)', async () => {
    const h = await seededHarness({ clock: new Date() })
    for (const persona of ['agent', 'agent-2', 'viewer', 'developer-owner', 'platform-admin'] as const) {
      await expect(consoleHomeForOfficer(h.as(persona)), persona).rejects.toMatchObject({ code: 'not_permitted' })
    }
    await expect(consoleHomeForOfficer(h.as('managed-officer', REALTY))).rejects.toMatchObject({ code: 'not_found' })
    /* Another brokerage's buyer with a link out, on an open deal, is never in this one's Waiting on client. */
    const view = await consoleHomeForOfficer(h.as('officer'))
    const realtyParties = new Set((await h.host.store.parties.list(REALTY)).map((row) => row.id))
    const realtyDeals = new Set((await h.host.store.deals.list(REALTY)).map((row) => row.id))
    for (const item of view.waitingOnClient) {
      expect(realtyParties.has(item.partyId)).toBe(true)
      expect(realtyDeals.has(item.dealId)).toBe(true)
    }
    for (const item of view.queue) if (item.dealId !== null && item.dealId !== undefined) expect(realtyDeals.has(item.dealId)).toBe(true)
  })

  it('says on the page what Today holds: a dated item whose rule is not confirmed is in it (review, 10 December 2026)', () => {
    /* The definition read "Items without a confirmed date are not here", but a due date that rests on an unconfirmed rule is in Today. */
    const unconfirmed = { kind: 'due' as const, dueOn: '2026-12-10', businessDaysRemaining: 0, confirmed: false }
    expect(dueToday(unconfirmed, new Date('2026-12-10T05:00:00.000Z'))).toBe(true)
    const definition = messages.home.views.today.definition
    expect(definition).not.toMatch(/confirmed date are not here/)
    expect(definition).toMatch(/no date/)
  })

  it('refuses anyone outside compliance', async () => {
    const h = await seededHarness({ clock: new Date() })
    await expect(consoleHomeForOfficer(h.as('agent'))).rejects.toMatchObject({ code: 'not_permitted' })
    expect((await consoleHomeForOfficer(h.as('owner'))).queue.length).toBeGreaterThan(0)
  })
})
