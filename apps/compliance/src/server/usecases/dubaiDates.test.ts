/**
 * Business dates are Dubai dates (dates and webhooks pass, 10 December 2026).
 * Every test runs at 20:00 to 23:59 UTC, which is 00:00 to 03:59 the next
 * day in Dubai, so a UTC date and a Dubai date differ. The night is built from
 * the real date: the latest UTC day before Dubai's today that is a Monday to
 * Thursday, so both it and the Dubai day after it are business days.
 */
import { addDays, addMonths, BRA_SUGGESTED_REVIEW_MONTHS, businessDaysBetween, dubaiDate, parseIsoDate } from '@identlayer/core'
import { describe, expect, it } from 'vitest'
import { callerOf, seededHarness } from '../../test/harness'
import { DEMO_ORGS } from '../personas'
import { today } from './_ctx'
import { sanctionsDecision, type OpenMatch } from './_facts'
import {
  businessRiskForOfficer,
  consoleHomeForOfficer,
  deskConsole,
  exportInspectionPack,
  flagSuspicion,
  markReportFiled,
  policiesForOfficer,
  recordTrainingCompletion,
  reportsForOfficer,
  saveCourse,
  trainingForOfficer,
} from './index'

const REALTY = DEMO_ORGS.realty.id
const ESTATES = DEMO_ORGS.estates.id

/** The UTC day before Dubai's real today that is Monday to Thursday. */
function nightDay(): string {
  let day = addDays(dubaiDate(new Date()), -1)
  while (![1, 2, 3, 4].includes(parseIsoDate(day).getUTCDay())) day = addDays(day, -1)
  return day
}

const utcDay = nightDay()
const dubaiDay = addDays(utcDay, 1)
const NIGHTS = ['20:00:00.000', '21:30:00.000', '23:59:59.999'].map((time) => new Date(`${utcDay}T${time}Z`))

async function code(promise: Promise<unknown>): Promise<string> {
  try {
    await promise
    return 'ok'
  } catch (error) {
    return (error as { code?: string }).code ?? 'error'
  }
}

describe('Dubai business dates between 20:00 and 23:59 UTC', () => {
  it('today(ctx) is the Dubai date, and 19:59 UTC is still the day before', async () => {
    const h = await seededHarness({ clock: new Date() })
    for (const night of NIGHTS) {
      h.now = night
      expect(today(h.as('officer')), night.toISOString()).toBe(dubaiDay)
    }
    h.now = new Date(`${utcDay}T19:59:59.999Z`)
    expect(today(h.as('officer'))).toBe(utcDay)
  })

  it('a suspicion flagged at night starts its deadline on the Dubai date (STR and SAR)', async () => {
    const h = await seededHarness({ clock: new Date() })
    const dealId = h.seed.deals.cleared
    for (const [index, reportType] of (['STR', 'SAR'] as const).entries()) {
      h.now = NIGHTS[index] ?? NIGHTS[0]!
      const { report } = await flagSuspicion(h.as('officer'), { reportType, dealId, partyId: null, reason: 'Demo grounds at night.' })
      /* The engine's own words carry the start date (decidedOn); the decision id keeps the UTC instant, which is storage. */
      const explanations = (report.payload['triggers'] as Array<{ explanation: string }>).map((trigger) => trigger.explanation).join(' ')
      expect(explanations, reportType).toContain(`recorded a suspicion on ${dubaiDay}`)
      expect(explanations, reportType).not.toContain(utcDay)
    }
  })

  it('a report due on the Dubai date is due today: the badge, Today on the console home, and the desk', async () => {
    const h = await seededHarness({ clock: new Date() })
    h.now = NIGHTS[1]!
    const officer = callerOf('user-demo-officer')
    const made = []
    for (const [orgId, caller] of [
      [REALTY, officer],
      [ESTATES, callerOf('user-demo-managed-officer')],
    ] as const) {
      made.push(
        await h.host.store.reports.insert(caller, orgId, {
          type: 'STR',
          dealId: null,
          partyId: null,
          status: 'draft',
          triggerRuleId: null,
          dueAt: dubaiDay,
          holdUntil: null,
          goamlReference: null,
          filedBy: null,
          filedAt: null,
          payload: { deadlineConfirmed: true, grounds: 'Demo report due today' },
        }),
      )
    }
    const [realty, estates] = made
    /* The deadline badge reads businessDaysRemaining: 0 is "Due today". With the UTC date it was 1. */
    const reports = await reportsForOfficer(h.as('officer'))
    const mine = [...reports.drafts, ...reports.ready].find((item) => item.id === realty?.id)
    expect(mine?.deadline).toMatchObject({ kind: 'due', dueOn: dubaiDay, businessDaysRemaining: 0 })
    const home = await consoleHomeForOfficer(h.as('officer'))
    expect(home.today.some((item) => item.id === realty?.id || JSON.stringify(item).includes(realty?.id ?? '-'))).toBe(true)
    /* The desk's client console: the same item is in Today and counts as urgent ("due today"). */
    const desk = await deskConsole(h.as('managed-officer', ESTATES))
    const deskItem = desk.queue.find((item) => JSON.stringify(item).includes(estates?.id ?? '-'))
    expect(deskItem?.deadline).toMatchObject({ kind: 'due', dueOn: dubaiDay, businessDaysRemaining: 0 })
    expect(desk.today).toContainEqual(deskItem)
    /* A day later in Dubai (still the same UTC day plus one), it is one business day overdue. */
    h.now = new Date(NIGHTS[1]!.getTime() + 24 * 60 * 60 * 1000)
    const next = (await reportsForOfficer(h.as('officer'))).drafts.find((item) => item.id === realty?.id)
    expect(next?.deadline).toMatchObject({ kind: 'due', businessDaysRemaining: -businessDaysBetween(dubaiDay, dubaiDate(h.now)) })
  })

  it('a report can be marked filed on the Dubai date, and not on a later day (the form\'s limit, held on the server too; dates review)', async () => {
    /*
     * Dates review, 10 December 2026. The "Filed in goAML on" field stops at
     * Dubai's today in the form (max), but the server took any date, so a
     * filing could be recorded as made tomorrow. It is the officer's record of
     * a day that has happened: refused when it is after the Dubai date.
     */
    const h = await seededHarness({ clock: new Date() })
    h.now = NIGHTS[2]!
    const officer = callerOf('user-demo-officer')
    const draft = () =>
      h.host.store.reports.insert(officer, REALTY, {
        type: 'STR',
        dealId: null,
        partyId: null,
        status: 'draft',
        triggerRuleId: null,
        dueAt: dubaiDay,
        holdUntil: null,
        goamlReference: null,
        filedBy: null,
        filedAt: null,
        payload: { deadlineConfirmed: true, grounds: 'Demo report filed at night' },
      })
    const late = await draft()
    expect(await code(markReportFiled(h.as('officer'), { reportId: late.id, goamlReference: 'DEMO-GOAML-NIGHT-2', filedOn: addDays(dubaiDay, 1) }))).toBe('invalid_input')
    expect((await h.host.store.reports.get(officer, REALTY, late.id))?.status).toBe('draft')
    const onTime = await draft()
    expect(await code(markReportFiled(h.as('officer'), { reportId: onTime.id, goamlReference: 'DEMO-GOAML-NIGHT-1', filedOn: dubaiDay }))).toBe('ok')
    expect((await h.host.store.reports.get(officer, REALTY, onTime.id))?.status).toBe('filed')
  })

  it('a match decision recorded at night is decided on the Dubai date (the proceed guard and the report deadlines read it)', () => {
    const open = {
      partyId: 'party-demo-night',
      screeningId: 'screening-demo-night',
      match: { listEntryRef: 'DEMO-LIST-1' },
      decision: { id: 'decision-demo-night', decision: 'confirmed', decidedBy: 'user-demo-officer', decidedAt: NIGHTS[1]!.toISOString() },
    } as unknown as OpenMatch
    expect(sanctionsDecision(open)).toMatchObject({ decidedOn: dubaiDay })
  })

  it('the inspection pack accepts a period that ends on the Dubai date, and refuses the day after', async () => {
    const h = await seededHarness({ clock: new Date() })
    h.now = NIGHTS[2]!
    const from = addDays(dubaiDay, -30)
    expect(await code(exportInspectionPack(h.as('officer'), { from, to: dubaiDay, scope: 'all' }))).toBe('ok')
    await expect(exportInspectionPack(h.as('officer'), { from, to: addDays(dubaiDay, 1), scope: 'all' })).rejects.toMatchObject({ code: 'invalid_input', details: ['ends_in_the_future'] })
  })

  it('training, policies and the business risk assessment read today as the Dubai date', async () => {
    const h = await seededHarness({ clock: new Date() })
    h.now = NIGHTS[0]!
    const officer = h.as('officer')
    expect((await trainingForOfficer(officer)).today).toBe(dubaiDay)
    expect((await policiesForOfficer(officer)).today).toBe(dubaiDay)
    const bra = await businessRiskForOfficer(officer)
    expect(bra.today).toBe(dubaiDay)
    expect(bra.suggestedReviewDue).toBe(addMonths(dubaiDay, BRA_SUGGESTED_REVIEW_MONTHS))
    /* A completion on the Dubai date is not in the future; the day after is. */
    const { courseId } = await saveCourse(officer, { courseId: null, title: 'Demo night course', content: [], roles: ['agent'], dueBy: null, repeatMonths: null })
    expect(await code(recordTrainingCompletion(officer, { courseId, userIds: ['user-demo-agent'], completedOn: dubaiDay, evidence: 'Demo sheet DEMO-NIGHT-1' }))).toBe('ok')
    expect(await code(recordTrainingCompletion(officer, { courseId, userIds: ['user-demo-agent'], completedOn: addDays(dubaiDay, 1), evidence: 'Demo sheet DEMO-NIGHT-2' }))).toBe('invalid_input')
  })
})
