/**
 * Work through the desk is one write with the desk's own line (writes pass,
 * 10 December 2026). Before, throughDesk and the desk actions wrote the
 * client's record and then the desk's line as two writes: when the second
 * failed, the client's record held work the desk's record did not show.
 * Local mode here; the same on Postgres in ../integrity.postgres.test.ts.
 */
import type { EventRecord, Store } from '@identlayer/core'
import { beforeEach, describe, expect, it } from 'vitest'
import { seededHarness, type Harness } from '../../test/harness'
import { DEMO_ORGS } from '../personas'
import { deskMarkReportFiled, deskMarkReportReady, deskRecordDecision, queueForOfficer, type Ctx } from './index'

const DESK = DEMO_ORGS.desk.id
const ESTATES = DEMO_ORGS.estates.id
const FATIMA = 'user-demo-managed-officer'

let h: Harness
beforeEach(async () => {
  h = await seededHarness()
})

async function eventsOf(orgId: string): Promise<EventRecord[]> {
  return (await h.host.store.events.list({ userId: FATIMA, orgId: DESK, role: 'officer', orgType: 'managed_service' }, orgId)) as EventRecord[]
}

/** The managed officer in the Demo Estates console, with the desk's own record refusing every event. */
function deskLineFails(ctx: Ctx): Ctx {
  const store: Store = {
    ...ctx.store,
    events: {
      ...ctx.store.events,
      append: async (orgId, event) => (orgId === DESK ? Promise.reject(new Error('Demo fault in the desk record')) : ctx.store.events.append(orgId, event)),
    },
  }
  return { ...ctx, store }
}

describe('a desk action and its desk line are one write', () => {
  it('when the desk line cannot be written, the decision is not left in the client record', async () => {
    const ctx = h.as('managed-officer', ESTATES)
    const dealId = h.seed.deals.estates
    const decisions = (await h.host.store.decisions.list(ESTATES)).length
    const deal = await h.host.store.deals.get(ESTATES, dealId)
    const clientEvents = (await eventsOf(ESTATES)).length
    const deskEvents = (await eventsOf(DESK)).length

    await expect(deskRecordDecision(deskLineFails(ctx), { subjectType: 'deal', subjectId: dealId, decision: 'hold', reason: 'Demo reason: waiting for the buyer.' })).rejects.toThrow('Demo fault in the desk record')
    expect((await h.host.store.decisions.list(ESTATES)).length).toBe(decisions)
    expect(await h.host.store.deals.get(ESTATES, dealId)).toEqual(deal)
    expect((await eventsOf(ESTATES)).length).toBe(clientEvents)
    expect((await eventsOf(DESK)).length).toBe(deskEvents)
    expect((await h.host.store.events.verify(ESTATES)).ok).toBe(true)

    /* With the desk record back, the same decision goes through and is on both records. */
    await deskRecordDecision(ctx, { subjectType: 'deal', subjectId: dealId, decision: 'hold', reason: 'Demo reason: waiting for the buyer.' })
    expect((await h.host.store.decisions.list(ESTATES)).length).toBe(decisions + 1)
    expect((await eventsOf(DESK)).filter((event) => event.kind === 'desk.decision_recorded')).toHaveLength(1)
  })

  it('when the desk line cannot be written, a report is neither made ready nor filed', async () => {
    const ctx = h.as('managed-officer', ESTATES)
    const item = (await queueForOfficer(ctx)).find((entry) => entry.kind === 'report')
    if (item?.kind !== 'report') throw new Error('The seed should leave a report draft at Demo Estates')
    const statusOf = async () => (await h.host.store.reports.get({ userId: FATIMA, orgId: DESK, role: 'officer', orgType: 'managed_service' }, ESTATES, item.reportId))?.status

    const before = await statusOf()
    await expect(deskMarkReportReady(deskLineFails(ctx), { reportId: item.reportId })).rejects.toThrow('Demo fault in the desk record')
    expect(await statusOf()).toBe(before)

    await deskMarkReportReady(ctx, { reportId: item.reportId })
    const ready = await statusOf()
    await expect(deskMarkReportFiled(deskLineFails(ctx), { reportId: item.reportId, goamlReference: 'DEMO-GOAML-REF-9', filedOn: '2026-12-09' })).rejects.toThrow('Demo fault in the desk record')
    expect(await statusOf()).toBe(ready)
    expect(ready).not.toBe('filed')
    expect(await h.host.store.reportFilings.list({ userId: FATIMA, orgId: DESK, role: 'officer', orgType: 'managed_service' }, ESTATES, { reportId: item.reportId })).toEqual([])
    expect((await eventsOf(ESTATES)).some((event) => event.kind === 'report.filed')).toBe(false)
  })
})
