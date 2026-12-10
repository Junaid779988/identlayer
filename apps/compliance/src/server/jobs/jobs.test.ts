/**
 * The scheduled jobs on the seeded demo (in memory): each one does its work
 * once, logs the run, and tells nobody anything they may not learn.
 */
import { buildSnapshot, dubaiDate, JOBS, tippingOffWords, type ListEntry } from '@identlayer/core'
import fs from 'node:fs'
import path from 'node:path'
import { beforeEach, describe, expect, it } from 'vitest'
import { seededHarness, TEST_BASE_URL, type Harness } from '../../test/harness'
import { DEMO_ORGS } from '../personas'
import { placeLegalHold, recordDecision, recordRetentionEvent } from '../usecases'
import { createMemoryJobLedger, type JobLedger } from './ledger'
import { createMemoryListSnapshots, LINK_EXPIRED_EVENT, PURGE_OFF, runJob, type JobDeps, type ListSource, type PurgePort } from './run'

const REALTY = DEMO_ORGS.realty.id
const DAY = 24 * 60 * 60 * 1000
const OFFICER = { userId: 'user-demo-officer', orgId: REALTY, role: 'officer' as const, orgType: 'brokerage' as const }

let h: Harness
let ledger: JobLedger

function deps(now: Date, extra: Partial<JobDeps> = {}): JobDeps {
  h.now = now
  /* The local store stamps rows with its own clock. */
  h.host.setNow(now)
  return {
    store: h.host.store,
    gateways: h.gateways,
    system: h.system,
    baseUrl: TEST_BASE_URL,
    now,
    ledger,
    purge: PURGE_OFF,
    listSources: [],
    listSnapshots: createMemoryListSnapshots(),
    addressOf: async (userId) => `${userId}@demo.identlayer.invalid`,
    ...extra,
  }
}

const outbox = () => h.gateways.email.list()

beforeEach(async () => {
  h = await seededHarness()
  ledger = createMemoryJobLedger()
})

describe('the runner', () => {
  it('logs a run as started and finished, and a second call the same day does nothing', async () => {
    const now = new Date(h.now.getTime() + DAY)
    const first = await runJob('links', deps(now))
    expect(first.status).toBe('finished')
    const later = await runJob('links', deps(new Date(now.getTime() + 60_000)))
    expect(later).toMatchObject({ status: 'already_done', counts: first.counts })
    const phases = (await ledger.runs('links', first.runKey)).map((row) => row.phase)
    expect(phases).toEqual(['started', 'finished'])
    expect(JSON.stringify(await ledger.recent(10))).not.toMatch(/Demo|@/)
  })

  it('a failed job is logged as failed and may run again the same day', async () => {
    const now = new Date(h.now.getTime() + DAY)
    const broken = deps(now, { webhooks: async () => Promise.reject(new Error('boom')) })
    expect((await runJob('webhooks', broken)).status).toBe('failed')
    const failing: PurgePort = { enabled: async () => Promise.reject(new Error('down')), purge: PURGE_OFF.purge }
    expect((await runJob('retention', deps(now, { purge: failing }))).status).toBe('failed')
    expect((await runJob('retention', deps(now))).status).toBe('finished')
  })
})

describe('deadline reminders', () => {
  it('emails the officers once per stage, saying when and never what', async () => {
    const now = new Date(h.now.getTime() + DAY)
    await h.host.store.reports.insert(OFFICER, REALTY, {
      type: 'STR',
      dealId: h.seed.deals.highRisk,
      partyId: null,
      status: 'draft',
      triggerRuleId: null,
      dueAt: new Date(now.getTime() + DAY).toISOString(),
      holdUntil: null,
      goamlReference: null,
      filedBy: null,
      filedAt: null,
      payload: {},
    })
    const before = (await outbox()).length
    const result = await runJob('reminders', deps(now))
    expect(result.counts['sent']).toBeGreaterThan(0)
    const sent = (await outbox()).slice(before).filter((email) => email.tag === 'officer_deadline_reminder')
    expect(sent.length).toBeGreaterThan(0)
    expect(new Set(sent.map((email) => email.to.split('@')[0]))).toEqual(new Set(['user-demo-officer', 'user-demo-deputy']))
    for (const email of sent) {
      expect(tippingOffWords(`${email.subject}\n${email.text}\n${email.html ?? ''}`)).toEqual([])
      expect(email.html).toContain('/console/queue')
      expect(email.idempotencyKey).toMatch(/^reminder:/)
    }
    /* The next day the same item is still "close" or now "today": a stage is sent once. */
    const count = (await outbox()).length
    await runJob('reminders', deps(new Date(now.getTime() + 60_000)))
    expect((await outbox()).length).toBe(count)
  })

  it('a managed desk client with no officer of its own: the named desk officer gets the reminder, pointing at the desk (hardening)', async () => {
    const ESTATES = DEMO_ORGS.estates.id
    const managed = { userId: 'user-demo-managed-officer', orgId: DEMO_ORGS.desk.id, role: 'officer' as const, orgType: 'managed_service' as const }
    const own = (await h.host.store.memberships.list(ESTATES)).filter((row) => row.role === 'officer' || row.role === 'deputy_officer')
    expect(own).toEqual([])
    const now = new Date(h.now.getTime() + DAY)
    const [deal] = await h.host.store.deals.list(ESTATES)
    if (deal === undefined) throw new Error('Demo Estates has no deal')
    await h.host.store.reports.insert(managed, ESTATES, {
      type: 'STR',
      dealId: deal.id,
      partyId: null,
      status: 'draft',
      triggerRuleId: null,
      dueAt: new Date(now.getTime() + DAY).toISOString(),
      holdUntil: null,
      goamlReference: null,
      filedBy: null,
      filedAt: null,
      payload: {},
    })
    const before = (await outbox()).length
    await runJob('reminders', deps(now))
    const sent = (await outbox()).slice(before).filter((email) => email.tag === 'officer_deadline_reminder' && email.to.startsWith('user-demo-managed-officer@'))
    expect(sent).toHaveLength(1)
    expect(sent[0]?.html).toContain('/desk/queue')
    expect(sent[0]?.html).not.toContain('/console/queue')
    expect(tippingOffWords(`${sent[0]?.subject}\n${sent[0]?.text}`)).toEqual([])
    /* Demo Realty's own officers still get theirs at the console, and nobody else at Demo Estates gets one. */
    const others = (await outbox()).slice(before).filter((email) => email.tag === 'officer_deadline_reminder' && !email.to.startsWith('user-demo-managed-officer@'))
    for (const email of others) expect(email.html).toContain('/console/queue')
  })

  it('an agent never receives a reminder', async () => {
    await runJob('reminders', deps(new Date(h.now.getTime() + 5 * DAY)))
    expect((await outbox()).filter((email) => email.tag === 'officer_deadline_reminder' && /agent/.test(email.to))).toEqual([])
  })
})

describe('link expiry and agent updates', () => {
  async function expiredLink() {
    const now = new Date(h.now.getTime() + DAY)
    const link = await h.host.store.links.insert(REALTY, {
      partyId: h.seed.parties.creekVistaBuyer,
      dealId: h.seed.deals.creekVista,
      purpose: 'party_checks',
      tokenHash: 'f'.repeat(64),
      expiresAt: new Date(now.getTime() - 60_000).toISOString(),
      usedAt: null,
    })
    return { now, link }
  }

  it('records a link that ran out unused once, as an event the agent sees', async () => {
    const { now, link } = await expiredLink()
    expect((await runJob('links', deps(now))).counts['expired']).toBeGreaterThanOrEqual(1)
    const agentEvents = await h.as('agent').store.events.list({ userId: 'user-demo-agent', orgId: REALTY, role: 'agent', orgType: 'brokerage' }, REALTY, { kind: LINK_EXPIRED_EVENT })
    expect(agentEvents.length).toBeGreaterThanOrEqual(1)
    expect(await ledger.marked([`link_expired:${link.id}`])).toEqual(new Set([`link_expired:${link.id}`]))
    const again = await runJob('links', deps(new Date(now.getTime() + DAY)))
    expect(again.counts['expired']).toBe(0)
  })

  it('the agent update names the deal, the status the agent sees and the link, and nothing an officer holds', async () => {
    const { now } = await expiredLink()
    await runJob('links', deps(now))
    /* The officer puts the deal on hold and places a legal hold: the agent must not learn of either. */
    await recordDecision(h.as('officer'), { subjectType: 'deal', subjectId: h.seed.deals.creekVista, decision: 'hold', reason: 'Demo waiting for a bank letter' })
    await placeLegalHold(h.as('officer'), { subjectType: 'deal', subjectId: h.seed.deals.creekVista, reason: 'Demo court order' })
    const before = (await outbox()).length
    const result = await runJob('notifications', deps(new Date(now.getTime() + 60_000)))
    expect(result.counts['agentEmails']).toBeGreaterThanOrEqual(1)
    const updates = (await outbox()).slice(before).filter((email) => email.tag === 'agent_update')
    const mine = updates.find((email) => email.to.startsWith('user-demo-agent@'))
    expect(mine).toBeDefined()
    expect(mine!.text).toMatch(/with compliance/)
    expect(mine!.text).toMatch(/a link ran out before it was used/)
    for (const email of updates) {
      expect(tippingOffWords(`${email.subject}\n${email.text}\n${email.html ?? ''}`)).toEqual([])
      expect(`${email.text}${email.html}`).not.toMatch(/court|bank letter|legal|hold/i)
    }
  })

  it('sends one update per agent per day', async () => {
    const { now } = await expiredLink()
    await runJob('links', deps(now))
    await runJob('notifications', deps(new Date(now.getTime() + 60_000)))
    const count = (await outbox()).filter((email) => email.tag === 'agent_update').length
    /* A second run on the same day is already done; even forced past the run log, the work key stops it. */
    await ledger.record({ runId: '00000000-0000-4000-8000-00000000000f', job: 'notifications', runKey: 'x', phase: 'started', counts: {}, at: now.toISOString() })
    await runJob('notifications', deps(new Date(now.getTime() + 120_000)))
    expect((await outbox()).filter((email) => email.tag === 'agent_update').length).toBe(count)
  })
})

describe('developer notices', () => {
  it('each developer member hears once that a buyer file was shared, with no buyer named', async () => {
    const now = new Date(h.now.getTime() + 60_000)
    const result = await runJob('notifications', deps(now))
    expect(result.counts['developerEmails']).toBeGreaterThan(0)
    const notices = (await outbox()).filter((email) => email.tag === 'developer_file_shared')
    expect(new Set(notices.map((email) => email.to.split('@')[0]))).toEqual(new Set(['user-demo-developer-owner', 'user-demo-developer-member']))
    for (const email of notices) {
      expect(email.subject).toBe('Demo Realty shared a buyer file with you')
      expect(email.text).toContain('/developer')
      expect(tippingOffWords(email.text)).toEqual([])
    }
    const shares = await h.system.sharesTo(DEMO_ORGS.developments.id)
    for (const shared of shares) {
      const buyer = (await h.host.store.parties.get(shared.fromOrg.id, shared.file.subjectId))?.displayName
      if (buyer) for (const email of notices) expect(email.text).not.toContain(buyer)
    }
    await runJob('notifications', deps(new Date(now.getTime() + DAY)))
    expect((await outbox()).filter((email) => email.tag === 'developer_file_shared').length).toBe(notices.length)
  })
})

describe('daily re-screening', () => {
  it('screens open relationships screened more than 20 hours ago, once a day', async () => {
    const now = new Date(h.now.getTime() + DAY)
    const result = await runJob('rescreen', deps(now))
    expect(result.status).toBe('finished')
    expect(result.counts['screened']).toBeGreaterThan(0)
    expect(result.counts['failed']).toBe(0)
    const events = await h.as('officer').store.events.list(OFFICER, REALTY, { kind: 'screening.run' })
    expect(events.some((event) => event.actor === 'system:jobs.rescreen')).toBe(true)
    /* A run the next Dubai day but within 20 hours of the last screening finds nothing to do. */
    const next = new Date(now.getTime() + 19 * 60 * 60 * 1000)
    expect(dubaiDate(next)).not.toBe(dubaiDate(now))
    expect((await runJob('rescreen', deps(next))).counts['screened']).toBe(0)
  })

  it('leaves declined parties alone', async () => {
    const party = h.seed.parties.palmCourtBuyer
    /* Declined the way the database allows it: the officer's decision sets the status (app.status_needs_decision, also in the local store). */
    await recordDecision(h.as('officer'), { subjectType: 'party', subjectId: party, decision: 'decline', reason: 'Demo reason to decline' })
    expect((await h.host.store.parties.get(REALTY, party))?.status).toBe('declined')
    const before = (await h.host.store.screenings.list(REALTY, { partyId: party })).length
    await runJob('rescreen', deps(new Date(h.now.getTime() + 2 * DAY)))
    expect((await h.host.store.screenings.list(REALTY, { partyId: party })).length).toBe(before)
  })
})

describe('list refresh', () => {
  const entries = (n: number): ListEntry[] => Array.from({ length: n }, (_, i) => ({ ref: `DEMO-${i}`, kind: 'individual', names: [`Demo Listed Person ${i}`] }))

  it('with no confirmed source it downloads nothing', async () => {
    expect((await runJob('lists', deps(new Date(h.now.getTime() + DAY)))).counts).toMatchObject({ sources: 0, accepted: 0 })
  })

  it('keeps a download only with at least 80% of the previous entries', async () => {
    const snapshots = createMemoryListSnapshots()
    let size = 10
    const source: ListSource = { listId: 'demo-list', sourceUrl: 'https://demo.identlayer.invalid/list', download: async () => entries(size) }
    const run = (days: number) => runJob('lists', deps(new Date(h.now.getTime() + days * DAY), { listSources: [source], listSnapshots: snapshots }))
    expect((await run(1)).counts).toMatchObject({ accepted: 1 })
    size = 7
    expect((await run(2)).counts).toMatchObject({ refused: 1, accepted: 0 })
    expect((await snapshots.latest('demo-list'))?.entries).toHaveLength(10)
    size = 8
    expect((await run(3)).counts).toMatchObject({ accepted: 1 })
    expect((await snapshots.latest('demo-list'))?.versionHash).toBe(buildSnapshot({ listId: 'demo-list', sourceUrl: null, fetchedAt: h.now.toISOString(), entries: entries(8) }).versionHash)
  })
})

describe('retention job', () => {
  it('counts records and purges nothing while the purge is off', async () => {
    await recordRetentionEvent(h.as('officer'), { subjectType: 'party', subjectId: h.seed.parties.palmCourtBuyer, kind: 'relationship_ended', occurredOn: '2019-01-01' })
    const result = await runJob('retention', deps(new Date(h.now.getTime() + DAY)))
    expect(result.counts).toMatchObject({ purgeEnabled: 0, purged: 0 })
    expect(result.counts['due']).toBeGreaterThanOrEqual(1)
  })

  it('with the purge on, sends due records to it and never one under a hold', async () => {
    const calls: string[] = []
    const purge: PurgePort = { enabled: async () => true, purge: async (input) => (calls.push(input.subjectId), { outcome: 'purged' }) }
    await recordRetentionEvent(h.as('officer'), { subjectType: 'party', subjectId: h.seed.parties.palmCourtBuyer, kind: 'relationship_ended', occurredOn: '2019-01-01' })
    await recordRetentionEvent(h.as('officer'), { subjectType: 'party', subjectId: h.seed.parties.harbourRowBuyer, kind: 'relationship_ended', occurredOn: '2019-01-01' })
    await placeLegalHold(h.as('officer'), { subjectType: 'party', subjectId: h.seed.parties.harbourRowBuyer, reason: 'Demo court order' })
    const result = await runJob('retention', deps(new Date(h.now.getTime() + DAY), { purge }))
    expect(calls).toContain(h.seed.parties.palmCourtBuyer)
    expect(calls).not.toContain(h.seed.parties.harbourRowBuyer)
    expect(result.counts['held']).toBeGreaterThanOrEqual(1)
  })
})

describe('the schedule', () => {
  it('vercel.json runs every job at the path and time in JOBS', () => {
    const file = JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname, '../../../vercel.json'), 'utf8')) as { crons: Array<{ path: string; schedule: string }> }
    expect(file.crons).toEqual(JOBS.map((job) => ({ path: job.path, schedule: job.schedule })))
  })
})
