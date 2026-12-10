/** The console home's views (brief 7.1), console pass 10 December 2026. Periods are built from the real date of each case. */
import { describe, expect, it } from 'vitest'
import { clearedThisWeek, consoleGreeting, consoleWeek, dubaiDateOf, dueThisWeek, dueToday, reportsReady, waitingOnClient } from './console-views'

/* Thursday 10 December 2026, 09:00 in Dubai. */
const THURSDAY = new Date('2026-12-10T05:00:00.000Z')

describe('console views', () => {
  it('the week runs Monday to Sunday in Dubai time', () => {
    expect(consoleWeek(THURSDAY)).toMatchObject({ monday: '2026-12-07', sunday: '2026-12-13' })
    expect(consoleWeek(THURSDAY).start.toISOString()).toBe('2026-12-06T20:00:00.000Z')
    /* Sunday 23:30 in Dubai is still this week; Monday 00:30 in Dubai (Sunday 20:30 UTC) is the next. */
    expect(consoleWeek(new Date('2026-12-13T19:30:00.000Z')).monday).toBe('2026-12-07')
    expect(consoleWeek(new Date('2026-12-13T20:30:00.000Z')).monday).toBe('2026-12-14')
    expect(dubaiDateOf(new Date('2026-12-13T20:30:00.000Z'))).toBe('2026-12-14')
    /* A Monday is its own week's first day. */
    expect(consoleWeek(new Date('2026-12-14T06:00:00.000Z')).monday).toBe('2026-12-14')
  })

  it('Today: without delay, or due today or past; never an item with no confirmed date', () => {
    expect(dueToday({ kind: 'without_delay' }, THURSDAY)).toBe(true)
    expect(dueToday({ kind: 'due', dueOn: '2026-12-10', businessDaysRemaining: 0 }, THURSDAY)).toBe(true)
    expect(dueToday({ kind: 'due', dueOn: '2026-12-08', businessDaysRemaining: -2 }, THURSDAY)).toBe(true)
    expect(dueToday({ kind: 'due', dueOn: '2026-12-11', businessDaysRemaining: 1 }, THURSDAY)).toBe(false)
    expect(dueToday({ kind: 'not_confirmed' }, THURSDAY)).toBe(false)
    expect(dueToday({ kind: 'none' }, THURSDAY)).toBe(false)
  })

  it('Today follows the date in Dubai, not the server clock date (review, 10 December 2026)', () => {
    /* Monday 14 December 02:00 in Dubai is still Sunday 13 December in UTC, so a deadline view built from the UTC date says one business day is left. */
    const mondayEarly = new Date('2026-12-13T22:00:00.000Z')
    expect(dueToday({ kind: 'due', dueOn: '2026-12-14', businessDaysRemaining: 1 }, mondayEarly)).toBe(true)
    expect(dueToday({ kind: 'due', dueOn: '2026-12-15', businessDaysRemaining: 2 }, mondayEarly)).toBe(false)
    expect(dueThisWeek({ kind: 'due', dueOn: '2026-12-14', businessDaysRemaining: 1 }, mondayEarly)).toBe(true)
  })

  it('This week: Today, and anything due by the Sunday that ends the week', () => {
    expect(dueThisWeek({ kind: 'without_delay' }, THURSDAY)).toBe(true)
    expect(dueThisWeek({ kind: 'due', dueOn: '2026-12-11', businessDaysRemaining: 1 }, THURSDAY)).toBe(true)
    expect(dueThisWeek({ kind: 'due', dueOn: '2026-12-13', businessDaysRemaining: 1 }, THURSDAY)).toBe(true)
    expect(dueThisWeek({ kind: 'due', dueOn: '2026-12-14', businessDaysRemaining: 2 }, THURSDAY)).toBe(false)
    expect(dueThisWeek({ kind: 'not_confirmed' }, THURSDAY)).toBe(false)
    expect(dueThisWeek({ kind: 'none' }, THURSDAY)).toBe(false)
  })

  it('Waiting on client: link sent and steps not sent, on an open deal', () => {
    expect(waitingOnClient('invited', 'open')).toBe(true)
    expect(waitingOnClient('in_progress', 'on_hold')).toBe(true)
    expect(waitingOnClient('draft', 'open')).toBe(false)
    expect(waitingOnClient('submitted', 'open')).toBe(false)
    expect(waitingOnClient('invited', 'cleared')).toBe(false)
    expect(waitingOnClient('invited', 'declined')).toBe(false)
  })

  it('Cleared this week: deals whose latest decision is to proceed, recorded since Monday', () => {
    const at = (iso: string) => iso
    const rows = [
      { subjectType: 'deal', subjectId: 'a', decision: 'proceed', createdAt: at('2026-12-08T08:00:00.000Z') },
      { subjectType: 'deal', subjectId: 'b', decision: 'proceed_after_enhanced_checks', createdAt: at('2026-12-06T20:00:00.000Z') },
      /* Before Monday 00:00 in Dubai: last week. */
      { subjectType: 'deal', subjectId: 'c', decision: 'proceed', createdAt: at('2026-12-06T19:59:59.000Z') },
      /* Cleared, then held: not counted. */
      { subjectType: 'deal', subjectId: 'd', decision: 'proceed', createdAt: at('2026-12-08T08:00:00.000Z') },
      { subjectType: 'deal', subjectId: 'd', decision: 'hold', createdAt: at('2026-12-09T08:00:00.000Z') },
      /* Decided twice: counts once. */
      { subjectType: 'deal', subjectId: 'e', decision: 'proceed', createdAt: at('2026-12-08T08:00:00.000Z') },
      { subjectType: 'deal', subjectId: 'e', decision: 'proceed', createdAt: at('2026-12-09T08:00:00.000Z') },
      /* Declined, a party, and one recorded after now: not counted. */
      { subjectType: 'deal', subjectId: 'f', decision: 'decline', createdAt: at('2026-12-08T08:00:00.000Z') },
      { subjectType: 'party', subjectId: 'g', decision: 'proceed', createdAt: at('2026-12-08T08:00:00.000Z') },
      { subjectType: 'deal', subjectId: 'h', decision: 'proceed', createdAt: at('2026-12-10T06:00:00.000Z') },
    ]
    expect(clearedThisWeek(rows, THURSDAY)).toBe(3)
    expect(clearedThisWeek([], THURSDAY)).toBe(0)
  })

  it('the greeting follows the Dubai clock and leaves out a blank name', () => {
    /* 09:00 in Dubai on Thursday 10 December 2026. */
    expect(consoleGreeting(THURSDAY, 'Sara Demo')).toEqual({ part: 'morning', name: 'Sara Demo' })
    /* 12:00 and 17:00 in Dubai, whatever the server's own time zone. */
    expect(consoleGreeting(new Date('2026-12-10T08:00:00.000Z'), ' Sara Demo ')).toEqual({ part: 'afternoon', name: 'Sara Demo' })
    expect(consoleGreeting(new Date('2026-12-10T13:00:00.000Z'), 'Sara Demo')).toEqual({ part: 'evening', name: 'Sara Demo' })
    /* 23:30 UTC on Wednesday is 03:30 on Thursday in Dubai: still evening. */
    expect(consoleGreeting(new Date('2026-12-09T23:30:00.000Z'), 'Sara Demo').part).toBe('evening')
    expect(consoleGreeting(THURSDAY, '   ')).toEqual({ part: 'morning', name: null })
    expect(consoleGreeting(THURSDAY, null)).toEqual({ part: 'morning', name: null })
  })

  it('Reports ready counts ready reports; drafts are counted apart', () => {
    const queue = [
      { kind: 'report', reportStatus: 'ready' },
      { kind: 'report', reportStatus: 'draft' },
      { kind: 'report', reportStatus: 'draft' },
      { kind: 'report', reportStatus: 'ready' },
      { kind: 'match_review' },
      { kind: 'decision_needed' },
      { kind: 'identity_failed' },
      /* Anything else is neither: a filed report is not a queue item, and an unknown state is not counted. */
      { kind: 'report', reportStatus: 'filed' },
      { kind: 'report', reportStatus: null },
    ]
    expect(reportsReady(queue)).toEqual({ ready: 2, drafts: 2 })
    expect(reportsReady([])).toEqual({ ready: 0, drafts: 0 })
    expect(reportsReady([{ kind: 'report', reportStatus: 'draft' }])).toEqual({ ready: 0, drafts: 1 })
  })
})
