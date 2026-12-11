import { describe, expect, it } from 'vitest'
import { checkDeskServiceTarget, compareDeskItems, deskServiceSummary, isDeskItemOverdue, isDeskItemUrgent, orderDeskItems, safeDeskConsolePath, type DeskOrderable } from './desk'

const item = (key: string, deadline: DeskOrderable['deadline'], since = '2026-12-01T08:00:00.000Z'): DeskOrderable => ({ key, deadline, since })

describe('desk queue order', () => {
  it('puts without-delay first, then dated items by date, then not confirmed, then none', () => {
    const items = [
      item('none', { kind: 'none' }),
      item('later', { kind: 'due', dueOn: '2026-12-20', businessDaysRemaining: 7 }),
      item('unconfirmed', { kind: 'not_confirmed' }),
      item('now', { kind: 'without_delay' }),
      item('sooner', { kind: 'due', dueOn: '2026-12-10', businessDaysRemaining: 1 }),
      item('overdue', { kind: 'due', dueOn: '2026-12-01', businessDaysRemaining: -6 }),
    ]
    expect(orderDeskItems(items).map((row) => row.key)).toEqual(['now', 'overdue', 'sooner', 'later', 'unconfirmed', 'none'])
  })

  it('orders items of the same kind oldest first, then by key, and does not change the input', () => {
    const items = [item('b', { kind: 'not_confirmed' }, '2026-12-02T00:00:00.000Z'), item('c', { kind: 'not_confirmed' }, '2026-12-01T00:00:00.000Z'), item('a', { kind: 'not_confirmed' }, '2026-12-02T00:00:00.000Z')]
    const copy = [...items]
    expect(orderDeskItems(items).map((row) => row.key)).toEqual(['c', 'a', 'b'])
    expect(items).toEqual(copy)
    expect(compareDeskItems(items[0] as DeskOrderable, items[0] as DeskOrderable)).toBe(0)
  })
})

describe('overdue and urgent', () => {
  it('counts only dated items as overdue, and never one whose deadline is not confirmed', () => {
    expect(isDeskItemOverdue({ kind: 'due', dueOn: '2026-12-01', businessDaysRemaining: -1 })).toBe(true)
    expect(isDeskItemOverdue({ kind: 'due', dueOn: '2026-12-09', businessDaysRemaining: 0 })).toBe(false)
    expect(isDeskItemOverdue({ kind: 'not_confirmed' })).toBe(false)
    expect(isDeskItemOverdue({ kind: 'without_delay' })).toBe(false)
    expect(isDeskItemUrgent({ kind: 'without_delay' })).toBe(true)
    expect(isDeskItemUrgent({ kind: 'due', dueOn: '2026-12-09', businessDaysRemaining: 0 })).toBe(true)
    expect(isDeskItemUrgent({ kind: 'due', dueOn: '2026-12-10', businessDaysRemaining: 1 })).toBe(false)
    expect(isDeskItemUrgent({ kind: 'not_confirmed' })).toBe(false)
  })
})

describe('service summary', () => {
  const items = [
    { deadline: { kind: 'due', dueOn: '2026-12-04', businessDaysRemaining: -3 } as const, since: '2026-11-20T09:00:00.000Z' },
    { deadline: { kind: 'not_confirmed' } as const, since: '2026-12-08T09:00:00.000Z' },
    { deadline: { kind: 'none' } as const, since: '2026-12-09T05:00:00.000Z' },
  ]

  it('says "not set" when the owner has set no target, and still counts what is open', () => {
    const summary = deskServiceSummary({ items, activity: ['2026-12-08T10:00:00.000Z', '2026-12-09T05:30:00.000Z', '2026-12-01T00:00:00.000Z'], target: null, today: '2026-12-09' })
    expect(summary).toEqual({ open: 3, overdue: 1, urgent: 1, notConfirmed: 1, lastActivityAt: '2026-12-09T05:30:00.000Z', target: { state: 'not_set' } })
  })

  it('counts open items older than the target in business days', () => {
    /* 20 November (a Friday) to 9 December is 13 business days; 8 December is 1; 9 December is 0. */
    expect(deskServiceSummary({ items, activity: [], target: { openItemBusinessDays: 5 }, today: '2026-12-09' }).target).toEqual({ state: 'set', openItemBusinessDays: 5, outside: 1, met: false })
    expect(deskServiceSummary({ items, activity: [], target: { openItemBusinessDays: 20 }, today: '2026-12-09' }).target).toEqual({ state: 'set', openItemBusinessDays: 20, outside: 0, met: true })
  })

  it('has no last activity on an empty record and meets any target with nothing open', () => {
    expect(deskServiceSummary({ items: [], activity: [], target: { openItemBusinessDays: 1 }, today: '2026-12-09' })).toMatchObject({ open: 0, lastActivityAt: null, target: { met: true, outside: 0 } })
  })

  it('refuses a target that is not a sensible whole number of business days', () => {
    for (const days of [0, -1, 1.5, 61, Number.NaN]) expect(() => checkDeskServiceTarget({ openItemBusinessDays: days })).toThrow(RangeError)
    expect(checkDeskServiceTarget({ openItemBusinessDays: 3 })).toEqual({ openItemBusinessDays: 3 })
  })
})

describe('desk console paths', () => {
  it('accepts only the console screens, and sends anything else to the console home', () => {
    expect(safeDeskConsolePath('/desk/console')).toBe('/desk/console')
    expect(safeDeskConsolePath('/desk/console/decisions/demo-00012')).toBe('/desk/console/decisions/demo-00012')
    expect(safeDeskConsolePath('/desk/console/reports/demo-00099')).toBe('/desk/console/reports/demo-00099')
    expect(safeDeskConsolePath('/desk/console/matches/demo-00040/UN%3AQDi.123')).toBe('/desk/console/matches/demo-00040/UN%3AQDi.123')
    for (const bad of ['https://example.test/desk/console', '//example.test', '/console/queue', '/desk/console/../admin', '/desk/console/decisions/a/b', null, 42]) expect(safeDeskConsolePath(bad)).toBe('/desk/console')
  })

  it("keeps a match review's return to the desk queue or the client console home, and nothing else after it (desk pass)", () => {
    expect(safeDeskConsolePath('/desk/console/matches/demo-00040/UN%3AQDi.123?from=%2Fdesk%2Fqueue')).toBe('/desk/console/matches/demo-00040/UN%3AQDi.123?from=%2Fdesk%2Fqueue')
    expect(safeDeskConsolePath('/desk/console/matches/demo-00040/R1?from=%2Fdesk%2Fconsole')).toBe('/desk/console/matches/demo-00040/R1?from=%2Fdesk%2Fconsole')
    for (const bad of [
      '/desk/console/matches/demo-00040/R1?from=%2Fconsole',
      '/desk/console/matches/demo-00040/R1?from=%2F%2Fexample.test',
      '/desk/console/matches/demo-00040/R1?from=%2Fdesk%2Fqueue&from=%2Fadmin',
      '/desk/console/matches/demo-00040/R1?from=/desk/queue',
      '/desk/console/decisions/demo-00012?from=%2Fdesk%2Fqueue',
      '/desk/console?from=%2Fdesk%2Fqueue',
    ]) expect(safeDeskConsolePath(bad), bad).toBe('/desk/console')
  })

  it("opens a party page with its risk anchor, where a stale rating's queue item goes, and nothing else after it (stale pass)", () => {
    expect(safeDeskConsolePath('/desk/console/parties/demo-00031#risk')).toBe('/desk/console/parties/demo-00031#risk')
    expect(safeDeskConsolePath('/desk/console/parties/demo-00031')).toBe('/desk/console/parties/demo-00031')
    for (const bad of [
      '/desk/console/parties',
      '/desk/console/parties/demo-00031#other',
      '/desk/console/parties/demo-00031/documents/x',
      '/desk/console/parties/demo-00031?from=%2Fdesk%2Fqueue',
      '/desk/console/parties/demo-00031#risk#risk',
      '/desk/console/parties/../admin',
      '/desk/console/decisions/demo-00012#risk',
    ]) expect(safeDeskConsolePath(bad), bad).toBe('/desk/console')
  })
})
