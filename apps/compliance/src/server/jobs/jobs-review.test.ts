/**
 * Review of the jobs pass: attacks on the scheduled jobs that the first tests
 * did not try. Each test failed before its fix.
 */
import { beforeEach, describe, expect, it } from 'vitest'
import { seededHarness, TEST_BASE_URL, type Harness } from '../../test/harness'
import { DEMO_ORGS } from '../personas'
import { createMemoryJobLedger, type JobLedger } from './ledger'
import { createMemoryListSnapshots, LINK_EXPIRED_EVENT, PURGE_OFF, runJob, type JobDeps } from './run'

const REALTY = DEMO_ORGS.realty.id
const DAY = 24 * 60 * 60 * 1000
const OFFICER = { userId: 'user-demo-officer', orgId: REALTY, role: 'officer' as const, orgType: 'brokerage' as const }

let h: Harness
let ledger: JobLedger

function deps(now: Date, extra: Partial<JobDeps> = {}): JobDeps {
  h.now = now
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

async function overdueReport(now: Date) {
  await h.host.store.reports.insert(OFFICER, REALTY, {
    type: 'STR',
    dealId: h.seed.deals.highRisk,
    partyId: null,
    status: 'draft',
    triggerRuleId: null,
    dueAt: new Date(now.getTime() - 3 * DAY).toISOString(),
    holdUntil: null,
    goamlReference: null,
    filedBy: null,
    filedAt: null,
    payload: {},
  })
}

beforeEach(async () => {
  h = await seededHarness()
  ledger = createMemoryJobLedger()
})

describe('reminders', () => {
  it('a missed deadline is reminded each day, as question 140 says', async () => {
    const now = new Date(h.now.getTime() + DAY)
    await overdueReport(now)
    const reminders = async () => (await outbox()).filter((email) => email.tag === 'officer_deadline_reminder').length
    await runJob('reminders', deps(now))
    const first = await reminders()
    expect(first).toBeGreaterThan(0)
    await runJob('reminders', deps(new Date(now.getTime() + DAY)))
    expect(await reminders()).toBe(first * 2)
  })

  it('a brokerage whose name holds a checked word still gets its deadline reminders', async () => {
    await h.host.store.organisations.update(REALTY, { name: 'Demo Holding Realty' })
    const now = new Date(h.now.getTime() + DAY)
    await overdueReport(now)
    const result = await runJob('reminders', deps(now))
    expect(result.status).toBe('finished')
    expect(result.counts['sent']).toBeGreaterThan(0)
  })
})

describe('agent updates', () => {
  it('one deal whose name holds a checked word does not stop every other email', async () => {
    const now = new Date(h.now.getTime() + DAY)
    await h.host.store.links.insert(REALTY, {
      partyId: h.seed.parties.creekVistaBuyer,
      dealId: h.seed.deals.creekVista,
      purpose: 'party_checks',
      tokenHash: 'e'.repeat(64),
      expiresAt: new Date(now.getTime() - 60_000).toISOString(),
      usedAt: null,
    })
    await runJob('links', deps(now))
    await h.host.store.deals.update(REALTY, h.seed.deals.creekVista, { community: 'Demo Match Point' })
    const result = await runJob('notifications', deps(new Date(now.getTime() + 60_000)))
    expect(result.status).toBe('finished')
    /* The developer notices still go out. */
    expect(result.counts['developerEmails']).toBeGreaterThan(0)
  })
})

describe('races', () => {
  it('two scheduler calls at once record a link as expired once', async () => {
    const now = new Date(h.now.getTime() + DAY)
    await h.host.store.links.insert(REALTY, {
      partyId: h.seed.parties.creekVistaBuyer,
      dealId: h.seed.deals.creekVista,
      purpose: 'party_checks',
      tokenHash: 'd'.repeat(64),
      expiresAt: new Date(now.getTime() - 60_000).toISOString(),
      usedAt: null,
    })
    const [a, b] = await Promise.all([runJob('links', deps(now)), runJob('links', deps(now))])
    const events = await h.host.store.events.list(OFFICER, REALTY, { kind: LINK_EXPIRED_EVENT, subjectId: h.seed.parties.creekVistaBuyer })
    expect(events).toHaveLength(1)
    expect([a.status, b.status].sort()).toEqual(['finished', 'in_progress'])
  })

  it('two scheduler calls at once screen each party once', async () => {
    const now = new Date(h.now.getTime() + DAY)
    const [a, b] = await Promise.all([runJob('rescreen', deps(now)), runJob('rescreen', deps(now))])
    const screened = (a.counts['screened'] ?? 0) + (b.counts['screened'] ?? 0)
    const single = await (async () => {
      h = await seededHarness()
      ledger = createMemoryJobLedger()
      return (await runJob('rescreen', deps(now))).counts['screened']
    })()
    expect(screened).toBe(single)
  })

  it('a run that failed, or started and went silent, does not block the next call', async () => {
    const now = new Date(h.now.getTime() + DAY)
    await ledger.record({ runId: '00000000-0000-4000-8000-0000000000a1', job: 'links', runKey: '2026-12-10', phase: 'started', counts: {}, at: new Date(now.getTime() - 20 * 60_000).toISOString() })
    await ledger.mark('run:links:2026-12-10:0', 'links', now.toISOString())
    expect((await runJob('links', deps(now))).status).toBe('finished')
  })
})

describe('the job secret', () => {
  it('opens only with the whole secret, and never with a short or missing one', async () => {
    const { jobAuthorised } = await import('../api/jobs')
    const secret = 'demo-secret-of-twenty-c'
    expect(jobAuthorised(`Bearer ${secret}`, secret)).toBe(true)
    for (const header of [null, '', 'Bearer', `Bearer ${secret.slice(0, -1)}`, `Bearer ${secret}x`, `Bearer ${secret.toUpperCase()}`, `Basic ${secret}`]) {
      expect(jobAuthorised(header, secret), String(header)).toBe(false)
    }
    expect(jobAuthorised('Bearer short', 'short')).toBe(false)
    expect(jobAuthorised('Bearer ', undefined)).toBe(false)
  })
})
