/**
 * The scheduled jobs (brief, section 10). Each is a plain function over
 * JobDeps, so the routes, the tests and a person running one by hand get
 * the same thing. The rules each job applies are pure functions in
 * packages/core/src/platform/jobs.ts; the schedule is JOBS there and
 * apps/compliance/vercel.json.
 *
 * Every run is logged (JobLedger: started, then finished or failed, with
 * counts and nothing that names a person) and idempotent:
 *  - a daily job with a finished run for today's key (Dubai date) answers
 *    `already_done` and does nothing;
 *  - each piece of work done once (an email, a link recorded as expired) has
 *    a work key in the ledger and is skipped once it is there; each email
 *    also carries that key to the provider as its idempotency key;
 *  - re-screening skips parties screened in the last 20 hours.
 *
 * What a job may learn is narrow. Officer reminders read deadlines as the
 * organisation's officer and say only "something is due on <date>". Agent
 * updates are built through the agent's own store (row-level security in
 * supabase mode, the masked store in local mode), so nothing officer-only can
 * reach them, and they say only the three statuses an agent already sees.
 * Nothing here decides, files or clears anything.
 */
import {
  acceptSnapshot,
  buildSnapshot,
  dubaiDate,
  dueForRescreening,
  dueReminders,
  jobById,
  jobRunKey,
  linksToExpire,
  purgeVerdict,
  TippingOffEmailError,
  reminderKey,
  retentionUntil,
  getSectorPack,
  type Caller,
  type EventRecord,
  type JobId,
  type ListEntry,
  notificationAllowed,
  resolveWorkspaceSettings,
  type ListSnapshot,
  type RedactedEvent,
  type SectorPackId,
  type Store,
} from '@identlayer/core'
import type { Gateways } from '../gateways/types'
import type { SystemPort } from '../system'
import { decidersFor } from '../deciders'
import { buildSystemCtx, buildUserCtx, type CtxBase } from '../ctx-factory'
import { emit, type Ctx, type OwnerLinksOnFirstOfficer } from '../usecases/_ctx'
import { runScreening } from '../usecases/runScreening'
import { recordStaleRatings, staleRatingsOf } from '../usecases/_countries'
import { businessRiskSignOffInForce } from '../usecases/businessRisk'
import { reconcileOwnerLinks } from '../usecases/_providerOwners'
import { agentDealView } from '../usecases/dealStatusForAgent'
import { emailBranding } from '../email/branding'
import { agentUpdateEmail, dealLabel, dealNames, developerFileSharedEmail, officerReminderEmail, sendTemplated, type AgentUpdateLine } from '../email/templates'
import { newRunId, type JobLedger } from './ledger'

/* Ports ------------------------------------------------------------------- */

/** The retention purge: app.retention_purge in supabase mode. Off until the owner approves (question 137). */
export interface PurgePort {
  enabled(): Promise<boolean>
  purge(input: { orgId: string; subjectType: 'deal' | 'party'; subjectId: string; requestedBy: string }): Promise<{ outcome: 'purged' | 'refused'; refusal?: string }>
}

/** Local mode and tests: the purge does not exist, so it is always off. */
export const PURGE_OFF: PurgePort = {
  enabled: async () => false,
  purge: async () => ({ outcome: 'refused', refusal: 'purge_off' }),
}

/**
 * One official list and how to fetch it. None is confirmed: the UAE lists
 * (question 7), the UN consolidated list (question 63) and the FATF lists
 * (question 13) have no confirmed address or format, so CONFIRMED_LIST_SOURCES
 * is empty and no downloader is written. A downloader goes here once a source
 * is confirmed, with the page it was confirmed on.
 */
export interface ListSource {
  listId: string
  sourceUrl: string
  download(): Promise<ListEntry[]>
}

export const CONFIRMED_LIST_SOURCES: readonly ListSource[] = []

/** Where accepted snapshots are kept: app.list_snapshots in supabase mode, `lists.json` locally (./list-snapshots.ts, question 139). The memory store is for tests. */
export interface ListSnapshotStore {
  latest(listId: string): Promise<ListSnapshot | null>
  save(snapshot: ListSnapshot): Promise<void>
}

export function createMemoryListSnapshots(): ListSnapshotStore {
  const held = new Map<string, ListSnapshot>()
  return {
    latest: async (listId) => held.get(listId) ?? null,
    save: async (snapshot) => {
      held.set(snapshot.listId, snapshot)
    },
  }
}

export interface JobDeps {
  /** The bare store. Server only: no person ever holds it. */
  store: Store
  gateways: Gateways
  system: SystemPort
  baseUrl: string
  now: Date
  ledger: JobLedger
  /** The store one person reads through: row-level security in supabase mode, the bare store (then scoped and masked) in local mode. */
  storeFor?: (caller: Caller) => Store
  purge: PurgePort
  listSources: readonly ListSource[]
  listSnapshots: ListSnapshotStore
  /** Where a person's email goes. Default: their account's address. Local mode adds a reserved address for the demo people, who have no account. */
  addressOf?: (userId: string) => Promise<string | null>
  /** The API webhook job (../api/jobs.ts). */
  webhooks?: () => Promise<Record<string, number>>
}

export type JobCounts = Record<string, number>

export interface JobResult {
  job: JobId
  runKey: string
  /** in_progress: another call is running the same daily run now; this one did nothing. */
  status: 'finished' | 'already_done' | 'in_progress' | 'failed'
  counts: JobCounts
}

/* The runner -------------------------------------------------------------- */

const TASKS: Record<JobId, (deps: JobDeps) => Promise<JobCounts>> = {
  rescreen: rescreenJob,
  ratings: staleRatingsJob,
  reminders: remindersJob,
  links: linksJob,
  notifications: notificationsJob,
  lists: listsJob,
  retention: retentionJob,
  webhooks: async (deps) => (deps.webhooks ? deps.webhooks() : { organisations: 0, events: 0, tried: 0 }),
}

/** A run that started this long ago and never finished or failed is taken as dead (the route's maxDuration is 300 seconds). */
export const STALE_RUN_MS = 15 * 60 * 1000

/** How many earlier attempts of one run key ended without finishing: failed, or started and silent past STALE_RUN_MS. */
function abandonedAttempts(rows: readonly { runId: string; phase: string; at: string }[], now: Date): number {
  const runs = new Map<string, { phases: Set<string>; startedAt: number }>()
  for (const row of rows) {
    const run = runs.get(row.runId) ?? { phases: new Set<string>(), startedAt: Number.POSITIVE_INFINITY }
    run.phases.add(row.phase)
    if (row.phase === 'started') run.startedAt = Date.parse(row.at)
    runs.set(row.runId, run)
  }
  let count = 0
  for (const run of runs.values()) {
    if (run.phases.has('failed') || (!run.phases.has('finished') && now.getTime() - run.startedAt > STALE_RUN_MS)) count += 1
  }
  return count
}

/** Run one job, logged and once per key. Errors are logged by name only (no personal data) and answered as `failed`. */
export async function runJob(id: JobId, deps: JobDeps): Promise<JobResult> {
  const job = jobById(id)
  if (job === undefined) throw new Error('No such job')
  const runKey = jobRunKey(job, deps.now)
  if (job.cadence === 'daily') {
    const earlier = await deps.ledger.runs(id, runKey)
    const finished = earlier.find((row) => row.phase === 'finished')
    if (finished) return { job: id, runKey, status: 'already_done', counts: finished.counts }
    /*
     * Claim the run before doing anything, so two calls at once (a scheduler
     * may call twice) do the work once: two link.expired events for one link
     * would be two entries in the append-only log, and a second re-screening
     * costs money. The claim is one work key per attempt; an attempt that
     * failed, or started and never ended within STALE_RUN_MS, frees the next.
     */
    const attempt = abandonedAttempts(earlier, deps.now)
    if ((await deps.ledger.mark(`run:${id}:${runKey}:${attempt}`, id, deps.now.toISOString())) === 'already') return { job: id, runKey, status: 'in_progress', counts: {} }
  }
  const runId = newRunId()
  await deps.ledger.record({ runId, job: id, runKey, phase: 'started', counts: {}, at: deps.now.toISOString() })
  try {
    const counts = await TASKS[id](deps)
    await deps.ledger.record({ runId, job: id, runKey, phase: 'finished', counts, at: new Date(Math.max(Date.now(), deps.now.getTime())).toISOString() })
    console.info(`[jobs] ${id} ${runKey} finished`, JSON.stringify(counts))
    return { job: id, runKey, status: 'finished', counts }
  } catch (error) {
    const name = error instanceof Error ? error.name : 'unknown'
    await deps.ledger.record({ runId, job: id, runKey, phase: 'failed', counts: {}, at: new Date(Math.max(Date.now(), deps.now.getTime())).toISOString() }).catch(() => undefined)
    console.error(`[jobs] ${id} ${runKey} failed:`, name)
    return { job: id, runKey, status: 'failed', counts: {} }
  }
}

/* Helpers ----------------------------------------------------------------- */

function base(deps: JobDeps, store: Store = deps.store): CtxBase {
  return { store, gateways: deps.gateways, baseUrl: deps.baseUrl, now: deps.now, system: deps.system }
}

function systemCtx(deps: JobDeps, orgId: string, name: string): Ctx {
  return buildSystemCtx(base(deps), orgId, `jobs.${name}`)
}

/** Brokerages with a built sector pack, not suspended by the platform. */
async function brokerages(deps: JobDeps, options: { activeOnly: boolean }) {
  const out = []
  for (const org of await deps.store.organisations.list({ type: 'brokerage' })) {
    const pack = org.sectorPackIds[0] === undefined ? undefined : getSectorPack(org.sectorPackIds[0] as SectorPackId)
    if (pack === undefined || pack.status !== 'built') continue
    const state = await deps.system.emergencyState(org.id)
    if (state === 'suspended' || (options.activeOnly && state !== 'active')) continue
    out.push({ org, pack })
  }
  return out
}

/**
 * Who gets a brokerage's deadline reminders, and who the system reads its
 * officer-only record as: exactly the people who may decide for it now (core
 * `decidersOf`, read by ../deciders.ts; officers pass, 11 December 2026).
 * That is the officer the latest accepted officer approval names, at the
 * brokerage or as the desk officer a managed service desk names for it, and
 * the brokerage's own deputies (brief 5). Before, every desk officer named
 * on a desk counted whether or not the approval named them, and the
 * brokerage's own officers kept counting after an accepted approval named the
 * desk officer, while requireNamedOfficer refused both. Nobody counts before
 * the first acceptance or while a newer upload waits for its check
 * (question 283), so reminders stop with decisions; whether they should is
 * question 293. Also the reader of the Sumsub companyStructureChanged webhook
 * (context.ts, sumsub pass) and of the owner link reconcile.
 */
export async function officersOf(deps: Pick<JobDeps, 'store'>, orgId: string): Promise<Caller[]> {
  return (await decidersFor(deps.store, orgId)).map(({ userId, orgId: memberOf, role, orgType }) => ({ userId, orgId: memberOf, role, orgType }))
}

/** The summary of an owner link recorded when an organisation's first officer is named. No names, no numbers. */
export const FIRST_OFFICER_LINK_SUMMARY = 'Owner link found at the identity provider and recorded when the first officer was named'

/** The system actor of that run, written to its events as `system:owner-links.first-officer`. */
export const FIRST_OFFICER_ACTOR = 'owner-links.first-officer'

/**
 * The deferred owner link reconcile for one organisation, run when its first
 * officer is named (gaps pass, 10 December 2026). Until then nobody could
 * read the record's events, so a `companyStructureChanged` webhook answered
 * `deferred_no_officer` and the daily job skipped the organisation; the
 * record itself is what is pending (webhooks/sumsub.ts). Now it is brought
 * into line at once, not at the next daily run.
 *
 * As the daily job runs it: a system actor, the officer as the reader, the
 * provider read only for a company with an unrecorded link, never a link
 * made. Each event is written officer-only, inside ctx.system.atomically
 * under the organisation's lock, and only when the record does not already
 * hold that link (recordOwnerLinkOnce), so two officers named at once, or
 * this and the daily job, write it once. The provider is read outside any
 * transaction: a lock is never held across a network call.
 *
 * Not run for an organisation the platform holds (read only or suspended):
 * every write to it is refused, events included (account-store.ts, rule 2;
 * question 246), so the link waits for the first daily run after it is
 * reinstated. A failure is logged by name and left for the daily job; it
 * never undoes the officer's naming.
 */
export async function reconcileOwnerLinksForFirstOfficer(
  deps: Pick<JobDeps, 'store' | 'gateways' | 'system' | 'baseUrl' | 'now'>,
  orgId: string,
): Promise<{ recorded: number; unreadable: number; skipped: 'held' | 'no_officer' | null }> {
  if ((await deps.system.emergencyState(orgId)) !== 'active') return { recorded: 0, unreadable: 0, skipped: 'held' }
  const officer = (await officersOf(deps, orgId))[0]
  if (officer === undefined) return { recorded: 0, unreadable: 0, skipped: 'no_officer' }
  const ctx = buildSystemCtx({ store: deps.store, gateways: deps.gateways, baseUrl: deps.baseUrl, now: deps.now, system: deps.system }, orgId, FIRST_OFFICER_ACTOR)
  const links = await reconcileOwnerLinks(ctx, { summary: FIRST_OFFICER_LINK_SUMMARY })
  return { ...links, skipped: null }
}

/**
 * The hook every person's context carries (Ctx.ownerLinksOnFirstOfficer):
 * how many officers an organisation has, and the run above. Built on the
 * server's own store, never the person's.
 */
export function ownerLinksOnFirstOfficer(deps: Pick<JobDeps, 'store' | 'gateways' | 'system' | 'baseUrl' | 'now'>): OwnerLinksOnFirstOfficer {
  return {
    officerCount: async (orgId) => (await officersOf(deps, orgId)).length,
    reconcile: async (orgId) => {
      const result = await reconcileOwnerLinksForFirstOfficer(deps, orgId)
      return { recorded: result.recorded, unreadable: result.unreadable }
    },
  }
}

/**
 * Runs one email's build and send. An email the tipping-off check stops is
 * skipped and counted, never sent, and does not stop the others (one deal
 * named "Demo Match Point" must not stop every agent's update). Any other
 * error still fails the run, so the scheduler's next call tries again.
 */
async function stopIfTippingOff(send: () => Promise<void>): Promise<boolean> {
  try {
    await send()
    return true
  } catch (error) {
    if (error instanceof TippingOffEmailError) {
      console.warn('[jobs] an email was stopped by the tipping-off check')
      return false
    }
    throw error
  }
}

async function emailOf(deps: JobDeps, userId: string): Promise<string | null> {
  if (deps.addressOf) return deps.addressOf(userId)
  const account = await deps.gateways.accounts.get(userId)
  return account && account.email.includes('@') ? account.email : null
}

/* Re-screening ------------------------------------------------------------ */

/**
 * Daily re-screening (question 8: daily is our choice). Every party whose
 * relationship is open and who was screened before is screened again the
 * usual way (runScreening: the provider's screening, then our own lists),
 * as the system. Possible matches go to the officer, as any screening's do.
 *
 * Then, per organisation, any owner link the identity provider holds that
 * the record does not is recorded (reconcileOwnerLinks; robustness pass,
 * 10 December 2026): a link made at the provider whose event could not be
 * written is on the record by the next day's run. It reads the provider only
 * for a company with an unrecorded link, never links, and a second run finds
 * nothing to do. Its links are written officer-only (gaps pass). An
 * organisation the platform holds (read only or suspended) is not run: every
 * write to it is refused, events included (account-store.ts, rule 2;
 * question 246), so its links wait for the first run after it is reinstated.
 */
async function rescreenJob(deps: JobDeps): Promise<JobCounts> {
  let organisations = 0
  let screened = 0
  let failed = 0
  let ownerLinksRecorded = 0
  let ownerLinksUnreadable = 0
  for (const { org } of await brokerages(deps, { activeOnly: true })) {
    organisations += 1
    const ctx = systemCtx(deps, org.id, 'rescreen')
    const parties = await deps.store.parties.list(org.id)
    const candidates = []
    for (const party of parties) {
      const screenings = await deps.store.screenings.list(org.id, { partyId: party.id })
      const latest = screenings.reduce<string | null>((max, row) => (max === null || row.createdAt > max ? row.createdAt : max), null)
      candidates.push({ id: party.id, status: party.status, lastScreenedAt: latest })
    }
    for (const party of dueForRescreening(candidates, deps.now)) {
      try {
        await runScreening(ctx, { partyId: party.id })
        screened += 1
      } catch (error) {
        failed += 1
        console.error('[jobs] rescreen failed for one party:', error instanceof Error ? error.name : 'unknown')
      }
    }
    try {
      /*
       * The record's events are read as the organisation's officer, through
       * the job's own store as the reminders job reads reports (in supabase
       * mode the service role store runs each read as that officer, at the
       * level an officer reads the record with). Not storeFor: that is the
       * officer's store at aal1, where an officer who must use a second factor
       * reads no event, so every run found no link recorded, asked the
       * provider again and wrote the same link again (hardening pass,
       * owner-link.postgres.test.ts). With no officer, the links wait for a
       * run that has one.
       */
      const officer = (await officersOf(deps, org.id))[0]
      /*
       * Officer-only, as every owner link is written since the owner links pass (10 December 2026;
       * recordOwnerLinkOnce, SystemPort.recordOwnerLink), and read as the officer only
       * (SystemPort.ownerLinkHashes). With no officer the links wait for a run that has one.
       */
      const links = officer === undefined ? { recorded: 0, unreadable: 0 } : await reconcileOwnerLinks(ctx)
      ownerLinksRecorded += links.recorded
      ownerLinksUnreadable += links.unreadable
    } catch (error) {
      ownerLinksUnreadable += 1
      console.error('[jobs] owner links could not be brought into line for one organisation:', error instanceof Error ? error.name : 'unknown')
    }
  }
  return { organisations, screened, failed, ownerLinksRecorded, ownerLinksUnreadable }
}

/* Stale ratings ----------------------------------------------------------- */

/**
 * Daily: every newest party rating and business risk sign-off in force that
 * was assessed against another high-risk country list, or none, gets the
 * officer-only `risk.reassessment_needed` event, once per rating and list
 * version (stale pass, 11 December 2026; recordStaleRatings in
 * usecases/_countries.ts). Before, the event waited for an officer view to
 * find the rating, and any reader of the queue (an owner who decides
 * nothing included) made the system write it. Now the readers write nothing:
 * this job and the officer's own new assessment are the only writers.
 *
 * As the system (`jobs.ratings`): the event's actor is `system:country-list`,
 * the subject's events are read as the officer (SystemPort.recordStaleRating)
 * and with nobody who may decide nothing is written (`noOfficer`). An
 * organisation the platform holds is not run (every write to it is refused,
 * question 246). Nothing is re-rated and nothing is blocked (ground rule 1).
 * The event carries the time of this run, not the date the list changed
 * (question 356).
 */
async function staleRatingsJob(deps: JobDeps): Promise<JobCounts> {
  let organisations = 0
  let stale = 0
  let recorded = 0
  let alreadyRecorded = 0
  let noOfficer = 0
  let failed = 0
  for (const { org, pack } of await brokerages(deps, { activeOnly: true })) {
    organisations += 1
    const ctx = systemCtx(deps, org.id, 'ratings')
    /* Read from the job's own store: a system context's store masks officer material (ratings included). */
    const found = await staleRatingsOf(deps.store, org.id, pack, await businessRiskSignOffInForce(deps.store, org.id, dubaiDate(deps.now)))
    stale += found.length
    const counts = await recordStaleRatings(ctx, pack, found)
    recorded += counts.recorded
    alreadyRecorded += counts.alreadyRecorded
    noOfficer += counts.noOfficer
    failed += counts.failed
  }
  return { organisations, stale, recorded, alreadyRecorded, noOfficer, failed }
}

/* Deadline reminders ------------------------------------------------------ */

/**
 * Email the people who may decide for each brokerage now (officersOf: the
 * officer the accepted approval names, at the brokerage or the desk, and
 * the brokerage's deputies) about deadlines that are close (two days),
 * today, or passed, once per item and stage. The email
 * names the day only. Read as the organisation's officer: no one else may
 * read what the deadline is for.
 */
async function remindersJob(deps: JobDeps): Promise<JobCounts> {
  let due = 0
  let sent = 0
  let noRecipient = 0
  let stopped = 0
  for (const { org } of await brokerages(deps, { activeOnly: false })) {
    /* The brokerage can turn deadline reminders off (Settings, email preferences; workspace-settings.ts). */
    if (!notificationAllowed(resolveWorkspaceSettings(org.settings), 'officerReminders')) continue
    const officers = await officersOf(deps, org.id)
    const reader = officers[0]
    if (reader === undefined) continue
    const items = (await deps.store.reports.list(reader, org.id)).map((row) => ({ id: row.id, status: row.status, dueAt: row.dueAt }))
    const today = dubaiDate(deps.now)
    const keys = items.flatMap((item) => (['due_soon', 'due_today', 'overdue'] as const).map((stage) => reminderKey(item.id, stage, today)))
    const already = await deps.ledger.marked(keys)
    /* The brokerage's accent and logo, read once per organisation (../email/branding.ts). */
    const branding = await emailBranding({ system: deps.system, storage: deps.gateways.storage }, org.id)
    for (const reminder of dueReminders(items, already, deps.now)) {
      due += 1
      const recipients = (await Promise.all(officers.map(async (officer) => ({ userId: officer.userId, to: await emailOf(deps, officer.userId) })))).filter((row): row is { userId: string; to: string } => row.to !== null)
      if (recipients.length === 0) {
        noRecipient += 1
        continue
      }
      const desk = new Set(officers.filter((officer) => officer.orgType === 'managed_service').map((officer) => officer.userId))
      const done = await stopIfTippingOff(async () => {
        const email = (queuePath: '/console/queue' | '/desk/queue') =>
          officerReminderEmail({ organisation: org.name, branding, baseUrl: deps.baseUrl, stage: reminder.stage, dueOn: reminder.dueOn, queuePath })
        /* Every email is built (and checked) before any is sent. */
        const built = { console: email('/console/queue'), desk: desk.size > 0 ? email('/desk/queue') : null }
        for (const { userId, to } of recipients) {
          const message = desk.has(userId) && built.desk !== null ? built.desk : built.console
          /* Keyed by the person, not their place in the list, so a retry never reuses a key for someone else. */
          await sendTemplated(deps.gateways.email, { to, email: message, sentAt: deps.now.toISOString(), idempotencyKey: `${reminder.key}:${userId}` })
          sent += 1
        }
      })
      if (!done) {
        stopped += 1
        continue
      }
      await deps.ledger.mark(reminder.key, 'reminders', deps.now.toISOString())
    }
  }
  return { due, sent, noRecipient, stopped }
}

/* Link expiry ------------------------------------------------------------- */

/** Kind of the event recorded once for a party link that ran out unused. Everyone on the deal may see it. */
export const LINK_EXPIRED_EVENT = 'link.expired'

/**
 * Record each party link that ran out unused, once, as an event on its party
 * (the agent sees it in their next update and can send a new link). A link
 * already stops working at its end time when opened (checkLink); this only
 * puts it on the record.
 */
async function linksJob(deps: JobDeps): Promise<JobCounts> {
  let expired = 0
  for (const { org } of await brokerages(deps, { activeOnly: true })) {
    const links = await deps.store.links.list(org.id)
    const already = await deps.ledger.marked(links.map((link) => `link_expired:${link.id}`))
    const recorded = new Set([...already].map((key) => key.slice('link_expired:'.length)))
    const ctx = systemCtx(deps, org.id, 'links')
    for (const link of linksToExpire(links, recorded, deps.now)) {
      await ctx.system.atomically(() =>
        emit(ctx, { subjectType: 'party', subjectId: link.partyId, kind: LINK_EXPIRED_EVENT, summary: 'A link ran out before it was used', payload: { linkId: link.id, dealId: link.dealId, expiresAt: link.expiresAt } }),
      )
      await deps.ledger.mark(`link_expired:${link.id}`, 'links', deps.now.toISOString())
      expired += 1
    }
  }
  return { expired }
}

/* Agent updates and developer notices ------------------------------------- */

/** What changes an agent hears about. All of them are events an agent already reads on the deal. */
const AGENT_UPDATE_KINDS = new Set(['party.submitted', 'decision.recorded', 'verification.result', 'owner.added', 'document.uploaded', LINK_EXPIRED_EVENT])
const DAY_MS = 24 * 60 * 60 * 1000
/** Shares older than this when the job first sees them are not announced: the notice is for new shares. */
const SHARE_NOTICE_WINDOW_MS = 7 * DAY_MS

async function notificationsJob(deps: JobDeps): Promise<JobCounts> {
  const agents = await agentUpdates(deps)
  const developers = await developerNotices(deps)
  return { ...agents, ...developers }
}

/**
 * Once a day, each agent with something new on their deals in the last day
 * gets one email: each such deal and the status they already see on it
 * (with compliance, cleared or declined), and any link that ran out. It is
 * built through the agent's own store, as the agent, so an officer-only
 * event, a hold, a report or a match cannot reach it.
 */
async function agentUpdates(deps: JobDeps): Promise<JobCounts> {
  let agentEmails = 0
  let agentEmailsStopped = 0
  const since = deps.now.getTime() - DAY_MS
  const today = dubaiDate(deps.now)
  for (const { org } of await brokerages(deps, { activeOnly: true })) {
    if (!notificationAllowed(resolveWorkspaceSettings(org.settings), 'agentUpdates')) continue
    const agents = (await deps.store.memberships.list(org.id)).filter((row) => row.role === 'agent')
    const branding = await emailBranding({ system: deps.system, storage: deps.gateways.storage }, org.id)
    for (const member of agents) {
      const key = `agent_update:${member.userId}:${today}`
      if ((await deps.ledger.marked([key])).size > 0) continue
      const caller: Caller = { userId: member.userId, orgId: org.id, role: 'agent', orgType: 'brokerage' }
      const ctx = buildUserCtx(base(deps, deps.storeFor ? deps.storeFor(caller) : deps.store), caller)
      const deals = await ctx.store.deals.list(org.id, { agentUserId: member.userId })
      if (deals.length === 0) continue
      const events = (await ctx.store.events.list(caller, org.id)) as Array<EventRecord | RedactedEvent>
      const recent = events.filter((event) => AGENT_UPDATE_KINDS.has(event.kind) && Date.parse(event.at) > since && Date.parse(event.at) <= deps.now.getTime())
      if (recent.length === 0) continue
      const onDeals = await ctx.store.dealParties.list(org.id)
      const lines: AgentUpdateLine[] = []
      for (const deal of deals) {
        const parties = new Set(onDeals.filter((row) => row.dealId === deal.id).map((row) => row.partyId))
        const touching = recent.filter((event) => (event.subjectType === 'deal' && event.subjectId === deal.id) || (event.subjectType === 'party' && parties.has(event.subjectId)))
        if (touching.length === 0) continue
        const view = await agentDealView(ctx, deal)
        lines.push({ deal: dealLabel(deal), names: dealNames(deal), status: view.status, linkExpired: touching.some((event) => event.kind === LINK_EXPIRED_EVENT) })
      }
      if (lines.length === 0) continue
      const to = await emailOf(deps, member.userId)
      if (to === null) continue
      const sentOne = await stopIfTippingOff(async () => {
        const email = agentUpdateEmail({ organisation: org.name, branding, baseUrl: deps.baseUrl, lines })
        await sendTemplated(deps.gateways.email, { to, email, sentAt: deps.now.toISOString(), idempotencyKey: key })
      })
      if (!sentOne) {
        agentEmailsStopped += 1
        continue
      }
      await deps.ledger.mark(key, 'notifications', deps.now.toISOString())
      agentEmails += 1
    }
  }
  return { agentEmails, agentEmailsStopped }
}

/** Each member of a developer organisation hears once that a brokerage shared a buyer file with it. The name of the buyer is not in the email. */
async function developerNotices(deps: JobDeps): Promise<JobCounts> {
  let developerEmails = 0
  let developerEmailsStopped = 0
  for (const developer of await deps.store.organisations.list({ type: 'developer' })) {
    if ((await deps.system.emergencyState(developer.id)) === 'suspended') continue
    if (!notificationAllowed(resolveWorkspaceSettings(developer.settings), 'developerFileShared')) continue
    const shares = (await deps.system.sharesTo(developer.id)).filter((shared) => deps.now.getTime() - Date.parse(shared.share.createdAt) <= SHARE_NOTICE_WINDOW_MS)
    if (shares.length === 0) continue
    const members = await deps.store.memberships.list(developer.id)
    for (const shared of shares) {
      for (const member of members) {
        const key = `file_shared:${shared.share.id}:${member.userId}`
        if ((await deps.ledger.marked([key])).size > 0) continue
        const to = await emailOf(deps, member.userId)
        if (to === null) continue
        const sentOne = await stopIfTippingOff(async () => {
          /* Sent in the brokerage's name, so in its branding (brief 12). */
          const email = developerFileSharedEmail({ brokerage: shared.fromOrg.name, developer: developer.name, baseUrl: deps.baseUrl, branding: await emailBranding({ system: deps.system, storage: deps.gateways.storage }, shared.fromOrg.id) })
          await sendTemplated(deps.gateways.email, { to, email, sentAt: deps.now.toISOString(), idempotencyKey: key })
        })
        if (!sentOne) {
          developerEmailsStopped += 1
          continue
        }
        await deps.ledger.mark(key, 'notifications', deps.now.toISOString())
        developerEmails += 1
      }
    }
  }
  return { developerEmails, developerEmailsStopped }
}

/* List refresh ------------------------------------------------------------ */

/**
 * Download each list from its confirmed source and keep the download only if
 * acceptSnapshot allows it (at least 80% of the previous entries, brief
 * section 12). With no confirmed source (questions 7, 13, 63) it does nothing
 * and says so in its counts.
 */
async function listsJob(deps: JobDeps): Promise<JobCounts> {
  let accepted = 0
  let unchanged = 0
  let refused = 0
  let failed = 0
  for (const source of deps.listSources) {
    try {
      const entries = await source.download()
      const next = buildSnapshot({ listId: source.listId, sourceUrl: source.sourceUrl, fetchedAt: deps.now.toISOString(), entries })
      const decision = acceptSnapshot(await deps.listSnapshots.latest(source.listId), next)
      if (!decision.accepted) {
        refused += 1
        console.warn(`[jobs] list ${source.listId} refused: ${decision.reason}`)
        continue
      }
      if (decision.changed) {
        await deps.listSnapshots.save(decision.snapshot)
        accepted += 1
      } else unchanged += 1
    } catch (error) {
      failed += 1
      console.error(`[jobs] list ${source.listId} failed:`, error instanceof Error ? error.name : 'unknown')
    }
  }
  return { sources: deps.listSources.length, accepted, unchanged, refused, failed }
}

/* Retention --------------------------------------------------------------- */

/**
 * Recompute every record's retention date from the pack (retentionUntil) and
 * count what is due, held, not yet due or has no date. With the purge on
 * (never until the owner approves, question 137), each due record goes to
 * the purge, which checks everything again in the database and logs each
 * call. A live hold on a deal holds its parties too, and the other way round.
 */
async function retentionJob(deps: JobDeps): Promise<JobCounts> {
  const counts = { records: 0, due: 0, held: 0, notDue: 0, noDate: 0, purged: 0, refused: 0 }
  const enabled = await deps.purge.enabled()
  const today = dubaiDate(deps.now)
  for (const { org, pack } of await brokerages(deps, { activeOnly: false })) {
    const events = await deps.store.retentionEvents.list(org.id)
    const holds = (await deps.store.legalHolds.list(org.id)).filter((hold) => hold.releasedAt === null)
    const onDeals = await deps.store.dealParties.list(org.id)
    const subjects = new Map<string, { subjectType: 'deal' | 'party'; subjectId: string }>()
    for (const row of [...events, ...holds]) subjects.set(`${row.subjectType}:${row.subjectId}`, { subjectType: row.subjectType as 'deal' | 'party', subjectId: row.subjectId })
    const state = await deps.system.emergencyState(org.id)
    for (const subject of subjects.values()) {
      counts.records += 1
      const own = events.filter((row) => row.subjectType === subject.subjectType && row.subjectId === subject.subjectId)
      const { retainUntil } = retentionUntil({ events: own.map((row) => ({ kind: row.kind, occurredOn: row.occurredOn })) }, pack)
      const related = new Set(
        subject.subjectType === 'party'
          ? onDeals.filter((row) => row.partyId === subject.subjectId).map((row) => `deal:${row.dealId}`)
          : onDeals.filter((row) => row.dealId === subject.subjectId).map((row) => `party:${row.partyId}`),
      )
      const liveHolds = holds.filter((hold) => (hold.subjectType === subject.subjectType && hold.subjectId === subject.subjectId) || related.has(`${hold.subjectType}:${hold.subjectId}`)).length
      const verdict = purgeVerdict({ retainUntil, liveHolds, today })
      if (verdict === 'legal_hold') counts.held += 1
      else if (verdict === 'no_retention_date') counts.noDate += 1
      else if (verdict === 'not_due') counts.notDue += 1
      else {
        counts.due += 1
        if (enabled && state === 'active') {
          const result = await deps.purge.purge({ orgId: org.id, subjectType: subject.subjectType, subjectId: subject.subjectId, requestedBy: 'system:jobs.retention' })
          if (result.outcome === 'purged') counts.purged += 1
          else counts.refused += 1
        }
      }
    }
  }
  return { ...counts, purgeEnabled: enabled ? 1 : 0 }
}
