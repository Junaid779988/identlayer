import { describe, expect, it } from 'vitest'
import { dubaiDate } from './dubai-date'
import {
  dueForRescreening,
  dueReminders,
  isIsoDate,
  jobById,
  jobRunKey,
  JOBS,
  linksToExpire,
  purgeVerdict,
  reminderStage,
  RESCREEN_MIN_GAP_HOURS,
} from './jobs'

describe('job definitions', () => {
  it('every job has a unique id, a path under /api/v1/jobs and a five-field cron', () => {
    expect(new Set(JOBS.map((job) => job.id)).size).toBe(JOBS.length)
    for (const job of JOBS) {
      expect(job.path).toBe(`/api/v1/jobs/${job.id}`)
      expect(job.schedule.split(' ')).toHaveLength(5)
      expect(jobById(job.id)).toBe(job)
    }
  })

  it('each cron runs once a day, and the stated Dubai time is the UTC time plus four hours', () => {
    for (const job of JOBS) {
      const [minute, hour, day, month, weekday] = job.schedule.split(' ') as [string, string, string, string, string]
      expect([day, month, weekday]).toEqual(['*', '*', '*'])
      const dubaiHour = (Number(hour) + 4) % 24
      expect(job.dubaiTime).toBe(`${String(dubaiHour).padStart(2, '0')}:${minute.padStart(2, '0')}`)
    }
  })

  it('re-screening runs after the list refresh', () => {
    const minutes = (id: string) => {
      const [m, h] = jobById(id)!.schedule.split(' ')
      return Number(h) * 60 + Number(m)
    }
    expect(minutes('rescreen')).toBeGreaterThan(minutes('lists'))
  })

  it('the stale ratings job runs daily, after the list refresh and before the officer reminders (stale pass)', () => {
    const minutes = (id: string) => {
      const [m, h] = jobById(id)!.schedule.split(' ')
      return Number(h) * 60 + Number(m)
    }
    expect(jobById('ratings')).toMatchObject({ path: '/api/v1/jobs/ratings', cadence: 'daily' })
    expect(minutes('ratings')).toBeGreaterThan(minutes('lists'))
    expect(minutes('ratings')).toBeLessThan(minutes('reminders'))
  })
})

describe('run keys and Dubai dates', () => {
  it('a Dubai date turns at 20:00 UTC', () => {
    expect(dubaiDate(new Date('2026-12-10T19:59:59Z'))).toBe('2026-12-10')
    expect(dubaiDate(new Date('2026-12-10T20:00:00Z'))).toBe('2026-12-11')
  })

  it('a daily job has one key per Dubai day; an every-call job one per minute', () => {
    const daily = jobById('reminders')!
    expect(jobRunKey(daily, new Date('2026-12-10T03:00:00Z'))).toBe(jobRunKey(daily, new Date('2026-12-10T15:00:00Z')))
    const every = jobById('webhooks')!
    expect(jobRunKey(every, new Date('2026-12-10T03:00:10Z'))).toBe('2026-12-10T03:00')
  })

  it('isIsoDate takes real dates only', () => {
    expect(isIsoDate('2026-12-10')).toBe(true)
    expect(isIsoDate('2026-02-30')).toBe(false)
    expect(isIsoDate('10/12/2026')).toBe(false)
  })
})

describe('deadline reminders', () => {
  const now = new Date('2026-12-10T03:00:00Z')

  it('stages: two days before, the day, and after', () => {
    expect(reminderStage('2026-12-13', '2026-12-10')).toBeNull()
    expect(reminderStage('2026-12-12', '2026-12-10')).toBe('due_soon')
    expect(reminderStage('2026-12-11', '2026-12-10')).toBe('due_soon')
    expect(reminderStage('2026-12-10', '2026-12-10')).toBe('due_today')
    expect(reminderStage('2026-12-09', '2026-12-10')).toBe('overdue')
  })

  it('skips filed work, work with no deadline and stages already sent', () => {
    const items = [
      { id: 'a', status: 'draft', dueAt: '2026-12-11T10:00:00Z' },
      { id: 'b', status: 'filed', dueAt: '2026-12-09T10:00:00Z' },
      { id: 'c', status: 'draft', dueAt: null },
      { id: 'd', status: 'ready', dueAt: '2026-12-08T10:00:00Z' },
      { id: 'e', status: 'draft', dueAt: '2027-01-30T10:00:00Z' },
    ]
    const first = dueReminders(items, new Set(), now)
    expect(first.map((item) => [item.id, item.stage])).toEqual([
      ['a', 'due_soon'],
      ['d', 'overdue'],
    ])
    expect(first[0]!.key).toBe('reminder:a:due_soon')
    expect(dueReminders(items, new Set(first.map((item) => item.key)), now)).toEqual([])
  })

  /* Review of the jobs pass: question 140 and docs/API.md promise a reminder each day after a deadline is missed, not once. */
  it('a missed deadline is reminded again each Dubai day, once a day', () => {
    const items = [{ id: 'd', status: 'ready', dueAt: '2026-12-08T10:00:00Z' }]
    const today = dueReminders(items, new Set(), now)
    expect(today.map((item) => item.stage)).toEqual(['overdue'])
    expect(dueReminders(items, new Set(today.map((item) => item.key)), now)).toEqual([])
    const tomorrow = new Date(now.getTime() + 24 * 60 * 60 * 1000)
    const next = dueReminders(items, new Set(today.map((item) => item.key)), tomorrow)
    expect(next.map((item) => item.stage)).toEqual(['overdue'])
    expect(next[0]!.key).not.toBe(today[0]!.key)
  })

  it('a deadline late in the UTC day falls on the next Dubai day', () => {
    const [item] = dueReminders([{ id: 'x', status: 'draft', dueAt: '2026-12-09T21:00:00Z' }], new Set(), now)
    expect(item).toMatchObject({ dueOn: '2026-12-10', stage: 'due_today' })
  })
})

describe('link expiry', () => {
  it('finds unused links past their end that are not recorded yet', () => {
    const now = new Date('2026-12-10T03:00:00Z')
    const links = [
      { id: 'used', expiresAt: '2026-12-01T00:00:00Z', usedAt: '2026-11-30T00:00:00Z' },
      { id: 'live', expiresAt: '2026-12-11T00:00:00Z', usedAt: null },
      { id: 'gone', expiresAt: '2026-12-09T00:00:00Z', usedAt: null },
      { id: 'done', expiresAt: '2026-12-09T00:00:00Z', usedAt: null },
    ]
    expect(linksToExpire(links, new Set(['done']), now).map((link) => link.id)).toEqual(['gone'])
  })
})

describe('daily re-screening', () => {
  it('screens open relationships screened before, not within the gap', () => {
    const now = new Date('2026-12-10T00:30:00Z')
    const old = new Date(now.getTime() - (RESCREEN_MIN_GAP_HOURS + 1) * 3_600_000).toISOString()
    const recent = new Date(now.getTime() - 3_600_000).toISOString()
    const parties = [
      { id: 'a', status: 'approved', lastScreenedAt: old },
      { id: 'b', status: 'approved', lastScreenedAt: recent },
      { id: 'c', status: 'in_progress', lastScreenedAt: null },
      { id: 'd', status: 'declined', lastScreenedAt: old },
      { id: 'e', status: 'exited', lastScreenedAt: old },
      { id: 'f', status: 'awaiting_review', lastScreenedAt: old },
    ]
    expect(dueForRescreening(parties, now).map((party) => party.id)).toEqual(['a', 'f'])
  })
})

describe('purge verdict', () => {
  it('a hold wins over everything, then a missing date, then a date not passed', () => {
    expect(purgeVerdict({ retainUntil: '2020-01-01', liveHolds: 1, today: '2026-12-10' })).toBe('legal_hold')
    expect(purgeVerdict({ retainUntil: null, liveHolds: 0, today: '2026-12-10' })).toBe('no_retention_date')
    expect(purgeVerdict({ retainUntil: '2026-12-10', liveHolds: 0, today: '2026-12-10' })).toBe('not_due')
    expect(purgeVerdict({ retainUntil: '2026-12-09', liveHolds: 0, today: '2026-12-10' })).toBe('due')
  })
})
