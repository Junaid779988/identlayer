import { describe, expect, it } from 'vitest'
import {
  approvedRowId,
  costFor,
  countInPeriod,
  currentOfficerApprovals,
  emergencyAllows,
  emergencyStateFrom,
  monthPeriod,
  recentMonthPeriods,
  officerApprovalState,
  officerMayDecide,
  onboardingProgress,
  onboardingStepOpen,
  parseReturnEventKind,
  returnEventKind,
  type OnboardingFacts,
} from './account'
import type { OfficerApprovalRow } from './store'

const row = (over: Partial<OfficerApprovalRow> & { id: string; createdAt: string }): OfficerApprovalRow => ({
  orgId: 'org-demo-new',
  userId: 'user-demo-officer',
  kind: 'officer',
  outsourced: false,
  moetApprovalReference: null,
  documentPath: 'uploads/org-demo-new/officer/abc.pdf',
  approvedAt: null,
  ...over,
})

describe('officerApprovalState', () => {
  it('is none with no rows', () => {
    const state = officerApprovalState([])
    expect(state.status).toBe('none')
    expect(officerMayDecide(state)).toBe(false)
  })

  it('is submitted after an upload and cannot decide', () => {
    const state = officerApprovalState([row({ id: 's1', createdAt: '2026-12-09T08:00:00.000Z' })])
    expect(state).toMatchObject({ status: 'submitted', submissionId: 's1', officerUserId: 'user-demo-officer' })
    expect(officerMayDecide(state)).toBe(false)
  })

  it('is approved when the platform appended the approval row', () => {
    const rows = [
      row({ id: 's1', createdAt: '2026-12-09T08:00:00.000Z' }),
      row({ id: approvedRowId('s1'), createdAt: '2026-12-09T09:00:00.000Z', approvedAt: '2026-12-09T09:00:00.000Z' }),
    ]
    const state = officerApprovalState(rows)
    expect(state).toMatchObject({ status: 'approved', submissionId: 's1', submittedAt: '2026-12-09T08:00:00.000Z', approvedAt: '2026-12-09T09:00:00.000Z' })
    expect(officerMayDecide(state)).toBe(true)
  })

  it('is approved when the approval row carries the same time as its upload and is listed first', () => {
    /* PGlite's clock counts in milliseconds and the Postgres store breaks a tie of equal times by the random id. */
    const at = '2026-12-09T08:00:00.000Z'
    const upload = row({ id: 's1', createdAt: at })
    const approval = row({ id: approvedRowId('s1'), createdAt: at, approvedAt: at })
    for (const rows of [[upload, approval], [approval, upload]]) {
      const state = officerApprovalState(rows)
      expect(state).toMatchObject({ status: 'approved', submissionId: 's1' })
      expect(officerMayDecide(state)).toBe(true)
    }
  })

  it('is returned with its reason, and a new upload waits again', () => {
    const first = row({ id: 's1', createdAt: '2026-12-09T08:00:00.000Z' })
    const returned = officerApprovalState([first], [{ submissionId: 's1', reason: 'not_signed', at: '2026-12-09T09:00:00.000Z' }])
    expect(returned).toMatchObject({ status: 'returned', returnReason: 'not_signed' })
    const again = officerApprovalState([first, row({ id: 's2', createdAt: '2026-12-09T10:00:00.000Z' })], [{ submissionId: 's1', reason: 'not_signed', at: '2026-12-09T09:00:00.000Z' }])
    expect(again).toMatchObject({ status: 'submitted', submissionId: 's2', returnReason: null })
  })

  it('goes back to waiting when a new officer is uploaded after an approval', () => {
    const rows = [
      row({ id: 's1', createdAt: '2026-12-09T08:00:00.000Z' }),
      row({ id: approvedRowId('s1'), createdAt: '2026-12-09T09:00:00.000Z', approvedAt: '2026-12-09T09:00:00.000Z' }),
      row({ id: 's2', userId: 'user-demo-other', createdAt: '2026-12-10T08:00:00.000Z' }),
    ]
    expect(officerApprovalState(rows)).toMatchObject({ status: 'submitted', officerUserId: 'user-demo-other' })
  })

  it('ignores deputy rows and counts an approval recorded without an upload', () => {
    const rows = [
      row({ id: 'r1', createdAt: '2026-12-09T08:00:00.000Z', documentPath: null, approvedAt: '2026-12-09T08:00:00.000Z', moetApprovalReference: 'DEMO-MOET-0001' }),
      row({ id: 'd1', kind: 'deputy', createdAt: '2026-12-09T09:00:00.000Z' }),
    ]
    expect(officerApprovalState(rows)).toMatchObject({ status: 'approved', submissionId: 'r1', supervisorReference: 'DEMO-MOET-0001' })
  })
})

describe('currentOfficerApprovals', () => {
  it('shows an upload and its acceptance as one approved officer, and a deputy beside them', () => {
    const rows = [
      row({ id: approvedRowId('s1'), createdAt: '2026-12-09T09:00:00.000Z', approvedAt: '2026-12-09T09:00:00.000Z' }),
      row({ id: 's1', createdAt: '2026-12-09T08:00:00.000Z' }),
      row({ id: 'd1', createdAt: '2026-12-09T10:00:00.000Z', kind: 'deputy', userId: 'user-demo-deputy' }),
    ]
    expect(currentOfficerApprovals(rows)).toEqual([
      { userId: 'user-demo-officer', kind: 'officer', outsourced: false, approvedAt: '2026-12-09T09:00:00.000Z' },
      { userId: 'user-demo-deputy', kind: 'deputy', outsourced: false, approvedAt: null },
    ])
  })

  it('shows the new officer, not yet approved, once a later upload names someone else', () => {
    const rows = [
      row({ id: 's1', createdAt: '2026-12-09T08:00:00.000Z' }),
      row({ id: approvedRowId('s1'), createdAt: '2026-12-09T09:00:00.000Z', approvedAt: '2026-12-09T09:00:00.000Z' }),
      row({ id: 's2', createdAt: '2026-12-09T11:00:00.000Z', userId: 'user-demo-officer-2' }),
    ]
    expect(currentOfficerApprovals(rows)).toEqual([{ userId: 'user-demo-officer-2', kind: 'officer', outsourced: false, approvedAt: null }])
    expect(currentOfficerApprovals([])).toEqual([])
  })
})

describe('return reasons', () => {
  it('round-trips through the event kind', () => {
    expect(parseReturnEventKind(returnEventKind('unreadable'))).toBe('unreadable')
    expect(parseReturnEventKind('officer_approval.returned.made_up')).toBeNull()
    expect(parseReturnEventKind('officer_approval.approved')).toBeNull()
  })
})

describe('onboardingProgress', () => {
  const none: OnboardingFacts = { organisationDetails: false, sectorChosen: false, officerSubmitted: false, teamDone: false, planChosen: false, completed: false }

  it('starts at the organisation step', () => {
    const progress = onboardingProgress(none)
    expect(progress.next).toBe('organisation')
    expect(progress.doneCount).toBe(0)
    expect(progress.total).toBe(5)
    expect(onboardingStepOpen(progress, 'organisation')).toBe(true)
    expect(onboardingStepOpen(progress, 'sector')).toBe(false)
  })

  it('resumes at the first step not done', () => {
    const progress = onboardingProgress({ ...none, organisationDetails: true, sectorChosen: true })
    expect(progress.next).toBe('officer')
    expect(onboardingStepOpen(progress, 'sector')).toBe(true)
    expect(onboardingStepOpen(progress, 'team')).toBe(false)
  })

  it('finishes only when every step is done and completion is recorded', () => {
    const all = { organisationDetails: true, sectorChosen: true, officerSubmitted: true, teamDone: true, planChosen: true, completed: false }
    expect(onboardingProgress(all)).toMatchObject({ next: 'done', completed: false, doneCount: 5 })
    expect(onboardingProgress({ ...all, completed: true }).completed).toBe(true)
    expect(onboardingProgress({ ...all, planChosen: false, completed: true }).completed).toBe(false)
  })
})

describe('emergency state', () => {
  it('follows the latest platform event', () => {
    expect(emergencyStateFrom([])).toBe('active')
    expect(emergencyStateFrom(['organisation.created', 'organisation.suspended'])).toBe('suspended')
    expect(emergencyStateFrom(['organisation.suspended', 'organisation.reinstated'])).toBe('active')
    expect(emergencyStateFrom(['organisation.read_only'])).toBe('read_only')
  })

  it('closes writing when read only and everything when suspended', () => {
    expect(emergencyAllows('active', 'write')).toBe(true)
    expect(emergencyAllows('read_only', 'read')).toBe(true)
    expect(emergencyAllows('read_only', 'write')).toBe(false)
    expect(emergencyAllows('suspended', 'read')).toBe(false)
  })
})

describe('usage and cost', () => {
  it('counts rows in a month', () => {
    const period = monthPeriod(new Date('2026-12-09T06:00:00.000Z'))
    expect(period).toEqual({ from: '2026-12-01T00:00:00.000Z', to: '2027-01-01T00:00:00.000Z' })
    const rows = [{ createdAt: '2026-11-30T23:59:59.000Z' }, { createdAt: '2026-12-01T00:00:00.000Z' }, { createdAt: '2026-12-31T23:00:00.000Z' }, { createdAt: '2027-01-01T00:00:00.000Z' }]
    expect(countInPeriod(rows, period.from, period.to)).toBe(2)
  })

  it('lists the recent months oldest first, across a year end, ending with the current one', () => {
    const periods = recentMonthPeriods(new Date('2027-02-10T06:00:00.000Z'), 4)
    expect(periods.map((period) => period.month)).toEqual(['2026-11', '2026-12', '2027-01', '2027-02'])
    expect(periods[1]).toEqual({ from: '2026-12-01T00:00:00.000Z', to: '2027-01-01T00:00:00.000Z', month: '2026-12' })
    expect(periods.at(-1)).toEqual({ ...monthPeriod(new Date('2027-02-10T06:00:00.000Z')), month: '2027-02' })
    expect(recentMonthPeriods(new Date('2026-12-09T06:00:00.000Z'), 0)).toHaveLength(1)
    expect(recentMonthPeriods(new Date('2026-12-09T06:00:00.000Z'), 99)).toHaveLength(24)
  })

  it('never makes up a cost from a missing unit cost', () => {
    expect(costFor(12, null)).toBeNull()
    expect(costFor(3, 1.5)).toBe(4.5)
    expect(costFor(0, 2)).toBe(0)
  })
})

describe('approvedRowId', () => {
  it('is a uuid derived from the submission, the same each time and different per submission', () => {
    const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
    const id = approvedRowId('0b9f8d2e-6c1a-4c55-9e0f-2d7a1b3c4d5e')
    expect(id).toMatch(uuid)
    expect(approvedRowId('0b9f8d2e-6c1a-4c55-9e0f-2d7a1b3c4d5e')).toBe(id)
    expect(approvedRowId('s1')).not.toBe(approvedRowId('s2'))
    expect(approvedRowId('s1')).toMatch(uuid)
  })

  it('does not count a pending row that took the approval id as an approval', () => {
    const forged = row({ id: approvedRowId('s1'), createdAt: '2026-12-09T09:00:00.000Z', approvedAt: null })
    expect(officerApprovalState([row({ id: 's1', createdAt: '2026-12-08T09:00:00.000Z' }), forged]).status).toBe('submitted')
  })
})
