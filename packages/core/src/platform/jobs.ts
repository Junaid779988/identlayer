/**
 * Scheduled jobs (brief, section 10): what each job is, when it runs, and the
 * pure rules each one applies. The routes, the stores and the email live in
 * apps/compliance/src/server/jobs; nothing here reads the clock or the
 * network.
 *
 * Every schedule is our choice, not a rule from a source:
 *  - re-screening daily: docs/OPEN_QUESTIONS.md question 8 ("daily is our
 *    choice, not a stated rule");
 *  - the rest daily too, so one scheduler entry a day per job is enough on any
 *    hosting plan. How often the webhook job runs is a deployment choice
 *    (question 74); the API also delivers after every call it serves.
 * Times are UTC, written as a five-field cron expression.
 */
import { addDays, formatIsoDate, parseIsoDate } from '../engine/businessDays'
import { dubaiDate } from './dubai-date'

export type JobId = 'rescreen' | 'ratings' | 'reminders' | 'links' | 'webhooks' | 'lists' | 'retention' | 'notifications'

export interface JobDefinition {
  id: JobId
  /** The route the scheduler calls. GET and POST both run it, with the job secret. */
  path: string
  /** Five-field cron, UTC. */
  schedule: string
  /** When it runs, in Dubai time (UTC+4, no daylight saving), for people. */
  dubaiTime: string
  /** One run per key: a second call with the same key reports the first run and does nothing. */
  cadence: 'daily' | 'every_call'
  purpose: string
}

export const JOBS: readonly JobDefinition[] = [
  {
    id: 'lists',
    path: '/api/v1/jobs/lists',
    schedule: '0 0 * * *',
    dubaiTime: '04:00',
    cadence: 'daily',
    purpose: 'Download each list from its confirmed official source and keep it only if it has at least 80% of the previous entries. No source is confirmed yet (questions 7, 13 and 63), so it downloads nothing.',
  },
  {
    id: 'rescreen',
    path: '/api/v1/jobs/rescreen',
    schedule: '30 0 * * *',
    dubaiTime: '04:30',
    cadence: 'daily',
    purpose: 'Screen every party whose relationship is open again, once a day (question 8: daily is our choice). Runs after the list refresh so a list changed overnight is used the same day.',
  },
  {
    id: 'ratings',
    path: '/api/v1/jobs/ratings',
    schedule: '45 0 * * *',
    dubaiTime: '04:45',
    cadence: 'daily',
    purpose: 'Put on the officer-only record, once per rating and list version, each newest rating and business risk sign-off assessed against another high-risk country list or none. Nothing is re-rated (stale pass; question 356).',
  },
  {
    id: 'reminders',
    path: '/api/v1/jobs/reminders',
    schedule: '0 3 * * *',
    dubaiTime: '07:00',
    cadence: 'daily',
    purpose: 'Remind the named officer of deadlines that are close, due today or passed. Email only; the queue already shows every deadline.',
  },
  {
    id: 'links',
    path: '/api/v1/jobs/links',
    schedule: '15 3 * * *',
    dubaiTime: '07:15',
    cadence: 'daily',
    purpose: 'Record each party link that ran out unused, once, so the agent sees it and can send a new one.',
  },
  {
    id: 'notifications',
    path: '/api/v1/jobs/notifications',
    schedule: '30 3 * * *',
    dubaiTime: '07:30',
    cadence: 'daily',
    purpose: 'Agent updates (where each of their deals stands, in the words they already see) and developer notices of newly shared buyer files.',
  },
  {
    id: 'webhooks',
    path: '/api/v1/jobs/webhooks',
    schedule: '45 3 * * *',
    dubaiTime: '07:45',
    cadence: 'every_call',
    purpose: 'Deliver API webhook events and retries that are due. Every call runs; a faster schedule is a hosting choice (question 74).',
  },
  {
    id: 'retention',
    path: '/api/v1/jobs/retention',
    schedule: '0 22 * * *',
    dubaiTime: '02:00',
    cadence: 'daily',
    purpose: 'Recompute retention dates and count records past them. The purge itself is off until the owner approves (question 137).',
  },
]

export function jobById(id: string): JobDefinition | undefined {
  return JOBS.find((job) => job.id === id)
}

/* The calendar date in Dubai is `dubaiDate` in ./dubai-date.ts (one function for every business date). */

/**
 * The key one run is recorded under. Daily jobs: the Dubai date, so a second
 * call on the same day is the same run. Jobs that run on every call: the
 * minute, which only names the run in the log.
 */
export function jobRunKey(job: JobDefinition, now: Date): string {
  if (job.cadence === 'daily') return dubaiDate(now)
  return now.toISOString().slice(0, 16)
}

/* Deadline reminders -------------------------------------------------------- */

/** How many Dubai calendar days before a deadline the first reminder goes. Our choice, not a rule. */
export const REMINDER_DAYS_BEFORE = 2

export type ReminderStage = 'due_soon' | 'due_today' | 'overdue'

export interface ReminderCandidate {
  id: string
  /** Filed work needs no reminder. */
  status: string
  /** ISO time the work is due, or null when the pack gives no day count ("Deadline not confirmed"). */
  dueAt: string | null
}

export interface DueReminder {
  id: string
  stage: ReminderStage
  /** The Dubai date of the deadline. */
  dueOn: string
  /** Stable, no personal data: one email per item and stage, however often the job runs. */
  key: string
}

/** Which stage a deadline is at on `today` (Dubai dates), or null when no reminder is due. */
export function reminderStage(dueOn: string, today: string): ReminderStage | null {
  if (today > dueOn) return 'overdue'
  if (today === dueOn) return 'due_today'
  if (addDays(today, REMINDER_DAYS_BEFORE) >= dueOn) return 'due_soon'
  return null
}

/** The work key of one reminder: once per item and stage, and for overdue once per item and Dubai day. */
export function reminderKey(id: string, stage: ReminderStage, today: string): string {
  return stage === 'overdue' ? `reminder:${id}:overdue:${today}` : `reminder:${id}:${stage}`
}

/**
 * The reminders to send now. One per item and stage: an item already sent a
 * reminder at a stage (its key is in `sent`) is skipped. An item with no
 * deadline gets none; the queue shows it as "Deadline not confirmed".
 */
export function dueReminders(items: readonly ReminderCandidate[], sent: ReadonlySet<string>, now: Date): DueReminder[] {
  const today = dubaiDate(now)
  const out: DueReminder[] = []
  for (const item of items) {
    if (item.status === 'filed' || item.dueAt === null) continue
    const due = new Date(item.dueAt)
    if (Number.isNaN(due.getTime())) continue
    const dueOn = dubaiDate(due)
    const stage = reminderStage(dueOn, today)
    if (stage === null) continue
    /* Overdue is sent each Dubai day after the deadline (question 140), so its key carries the day. */
    const key = reminderKey(item.id, stage, today)
    if (sent.has(key)) continue
    out.push({ id: item.id, stage, dueOn, key })
  }
  return out
}

/* Link expiry --------------------------------------------------------------- */

export interface ExpiringLink {
  id: string
  expiresAt: string
  usedAt: string | null
}

/** Links that ran out unused and are not yet recorded as expired (`recorded` holds their ids). */
export function linksToExpire<T extends ExpiringLink>(links: readonly T[], recorded: ReadonlySet<string>, now: Date): T[] {
  return links.filter((link) => link.usedAt === null && Date.parse(link.expiresAt) <= now.getTime() && !recorded.has(link.id))
}

/* Re-screening -------------------------------------------------------------- */

/** Party statuses whose relationship has not started or has ended: no ongoing screening. */
export const NOT_SCREENED_DAILY = ['draft', 'declined', 'exited'] as const

/** A run counts for the day when it is this recent. Shorter than a day so a late scheduler still screens. */
export const RESCREEN_MIN_GAP_HOURS = 20

export interface RescreenCandidate {
  id: string
  status: string
  /** ISO time of the party's latest screening, or null when never screened. */
  lastScreenedAt: string | null
}

/**
 * Parties to screen again now: screened at least once (the first screening
 * runs in the link flow), relationship open, and not screened in the last
 * RESCREEN_MIN_GAP_HOURS. A second run on the same day finds nothing to do.
 */
export function dueForRescreening<T extends RescreenCandidate>(parties: readonly T[], now: Date): T[] {
  const cutoff = now.getTime() - RESCREEN_MIN_GAP_HOURS * 60 * 60 * 1000
  return parties.filter(
    (party) =>
      !(NOT_SCREENED_DAILY as readonly string[]).includes(party.status) &&
      party.lastScreenedAt !== null &&
      Date.parse(party.lastScreenedAt) <= cutoff,
  )
}

/* Retention purge ----------------------------------------------------------- */

export type PurgeVerdict = 'due' | 'legal_hold' | 'no_retention_date' | 'not_due'

/**
 * Whether a record may be purged on `today` (`YYYY-MM-DD`). The same order
 * and words as the database function app.retention_purge
 * (supabase/migrations/20261210210000_retention_and_jobs.sql): a live legal
 * hold first, then a record with no date (keep), then one not past its date.
 * The date itself is the pack's (retentionUntil in ../engine/retention.ts).
 */
export function purgeVerdict(input: { retainUntil: string | null; liveHolds: number; today: string }): PurgeVerdict {
  if (input.liveHolds > 0) return 'legal_hold'
  if (input.retainUntil === null) return 'no_retention_date'
  if (input.retainUntil >= input.today) return 'not_due'
  return 'due'
}

/** Parses a `YYYY-MM-DD` date, throwing on anything else. Re-exported for the job routes. */
export function isIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  try {
    return formatIsoDate(parseIsoDate(value)) === value
  } catch {
    return false
  }
}
