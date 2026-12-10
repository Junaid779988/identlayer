/** The scheduled emails honour each organisation's email preferences (Settings; core workspace-settings.ts). */
import { beforeEach, describe, expect, it } from 'vitest'
import { seededHarness, TEST_BASE_URL, type Harness } from '../../test/harness'
import { DEMO_ORGS } from '../personas'
import { updateNotificationPreferences } from '../usecases'
import { createMemoryJobLedger, type JobLedger } from './ledger'
import { createMemoryListSnapshots, PURGE_OFF, runJob, type JobDeps } from './run'

const REALTY = DEMO_ORGS.realty.id
const DAY = 24 * 60 * 60 * 1000
const OFFICER = { userId: 'user-demo-officer', orgId: REALTY, role: 'officer' as const, orgType: 'brokerage' as const }

let h: Harness
let ledger: JobLedger

function deps(now: Date): JobDeps {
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
  }
}

const sentWith = async (tag: string) => (await h.gateways.email.list()).filter((email) => email.tag === tag).length

beforeEach(async () => {
  h = await seededHarness()
  ledger = createMemoryJobLedger()
})

describe('email preferences in the scheduled jobs', () => {
  it('sends no deadline reminder to a brokerage that turned them off, and sends again once turned back on', async () => {
    await updateNotificationPreferences(h.as('owner'), { officerReminders: false })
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
    await runJob('reminders', deps(now))
    expect(await sentWith('officer_deadline_reminder')).toBe(0)
    await updateNotificationPreferences(h.as('owner'), { officerReminders: true })
    await runJob('reminders', deps(new Date(now.getTime() + DAY)))
    expect(await sentWith('officer_deadline_reminder')).toBeGreaterThan(0)
  })

  it('tells no member of a developer organisation that turned the notice off', async () => {
    await updateNotificationPreferences(h.as('developer-owner'), { developerFileShared: false })
    const result = await runJob('notifications', deps(new Date(h.now.getTime() + 60_000)))
    expect(result.counts['developerEmails'] ?? 0).toBe(0)
    expect(await sentWith('developer_file_shared')).toBe(0)
  })
})
