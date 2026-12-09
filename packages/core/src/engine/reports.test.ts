import { describe, expect, it } from 'vitest'
import { aeRealEstate } from '../sectors/ae-real-estate'
import { DEMO_COUNTRY_LIST, deal, payment } from './fixtures'
import { requiredReports } from './reports'
import type { DealFile } from './reports'
import type { OfficerDecision, PaymentInput } from './types'

const pack = aeRealEstate
const file = (payments: PaymentInput[], overrides: Partial<DealFile> = {}): DealFile => ({ ...deal(), payments, ...overrides })
const types = (result: ReturnType<typeof requiredReports>): string[] => result.reports.map((report) => report.reportType)
const context = { highRiskCountries: DEMO_COUNTRY_LIST }

const suspicion = (reportType: 'STR' | 'SAR'): OfficerDecision => ({
  kind: 'suspicion',
  id: `dec-${reportType}`,
  reportType,
  officerUserId: 'officer-1',
  decidedOn: '2026-12-04',
})

describe('requiredReports: threshold reports', () => {
  it('returns nothing for an ordinary deal', () => {
    const result = requiredReports(file([payment()]), [], pack, context)
    expect(result.reports).toEqual([])
    expect(result.sanctionsActions).toEqual([])
    expect(result.gaps).toEqual([])
  })

  it('returns one REAR however many REAR triggers fire, with no due date', () => {
    const result = requiredReports(
      file([payment({ method: 'cash', amountAed: 60_000 }), payment({ method: 'virtual_asset' })]),
      [],
      pack,
      context,
    )
    expect(types(result)).toEqual(['REAR'])
    const report = result.reports[0]!
    expect(report.triggers.map((trigger) => trigger.triggerId)).toEqual(['rear.cash', 'rear.virtual_asset_payment'])
    expect(report.dueOn).toBeNull()
    expect(report.withoutDelay).toBe(false)
    expect(report.deadlineConfirmed).toBe(false)
    expect(report.gaps.map((gap) => gap.openQuestion)).toEqual(expect.arrayContaining([3, 4]))
  })

  it('passes on the gap when no country list is supplied', () => {
    const result = requiredReports(file([payment()]), [], pack)
    expect(result.gaps.map((gap) => gap.code)).toEqual(['high_risk_country_list_missing'])
  })

  it('returns an HRC for a payment from a listed country', () => {
    const result = requiredReports(file([payment({ originCountry: 'XX' })]), [], pack, context)
    expect(types(result)).toEqual(['HRC'])
  })
})

describe('requiredReports: suspicion comes only from an officer', () => {
  it('never returns an STR or SAR without a decision, however bad the deal looks', () => {
    const worst = file([
      payment({ method: 'cash', amountAed: 9_000_000, thirdPartyPayer: true, originCountry: 'XX' }),
      payment({ method: 'virtual_asset', anonymityEnhanced: true, virtualAssetConversion: 'from_virtual_asset' }),
    ])
    const result = requiredReports(worst, [], pack, context)
    expect(types(result)).not.toContain('STR')
    expect(types(result)).not.toContain('SAR')
    expect(types(result).sort()).toEqual(['HRC', 'REAR'])
  })

  it('never returns an STR or SAR from sanctions decisions alone', () => {
    const decisions: OfficerDecision[] = [
      { kind: 'sanctions_match', id: 'm1', partyId: 'buyer', decision: 'confirmed', officerUserId: 'officer-1', decidedOn: '2026-12-04' },
      { kind: 'sanctions_match', id: 'm2', partyId: 'buyer', decision: 'partial', officerUserId: 'officer-1', decidedOn: '2026-12-04' },
    ]
    const result = requiredReports(file([payment()]), decisions, pack, context)
    expect(types(result)).not.toContain('STR')
    expect(types(result)).not.toContain('SAR')
  })

  it('returns the STR the officer flagged, without delay and with no countdown', () => {
    const result = requiredReports(file([payment()]), [suspicion('STR')], pack, context)
    expect(types(result)).toEqual(['STR'])
    const report = result.reports[0]!
    expect(report.withoutDelay).toBe(true)
    expect(report.dueOn).toBeNull()
    expect(report.triggers[0]?.decisionIds).toEqual(['dec-STR'])
    expect(report.triggers[0]?.explanation).toContain('File without delay')
    expect(report.gaps.map((gap) => gap.openQuestion)).toEqual([11])
    expect(report.officerOnly).toBe(true)
  })

  it('returns a SAR when that is what the officer chose', () => {
    expect(types(requiredReports(file([payment()]), [suspicion('SAR')], pack, context))).toEqual(['SAR'])
  })

  it('keeps the REAR beside the STR: one does not replace the other', () => {
    const result = requiredReports(file([payment({ method: 'cash', amountAed: 55_000 })]), [suspicion('STR')], pack, context)
    expect(types(result)).toEqual(['REAR', 'STR'])
  })
})

describe('requiredReports: sanctions decisions', () => {
  it('tells the officer to freeze without delay on a confirmed match', () => {
    const result = requiredReports(
      file([payment()]),
      [{ kind: 'sanctions_match', id: 'm1', partyId: 'buyer', decision: 'confirmed', officerUserId: 'officer-1', decidedOn: '2026-12-04' }],
      pack,
      context,
    )
    expect(result.sanctionsActions.map((action) => action.action)).toEqual([
      'freeze_without_delay',
      'do_not_proceed',
      'keep_in_place_until_instructed',
      'notify_by_email',
      'do_not_tell_anyone',
    ])
    expect(result.sanctionsActions[0]).toMatchObject({ partyId: 'buyer', decisionId: 'm1', withinHours: 24 })
    expect(result.sanctionsActions[0]?.source).toMatchObject({ kind: 'guidance', instrument: 'cabinet_resolution', requirementId: 'TF-018' })
    expect(types(result)).toEqual(['CNMR'])
    const report = result.reports[0]!
    expect(report.withoutDelay).toBe(true)
    expect(report.dueOn).toBeNull()
    expect(report.deadlineConfirmed).toBe(true)
    expect(report.triggers[0]?.source).toMatchObject({ kind: 'guidance', requirementId: 'TF-021' })
    expect(report.gaps.map((gap) => gap.openQuestion)).toEqual([6, 29])
  })

  it('shows every period the sources state for a confirmed match, since they disagree', () => {
    const result = requiredReports(
      file([payment()]),
      [{ kind: 'sanctions_match', id: 'm1', partyId: 'buyer', decision: 'confirmed', officerUserId: 'officer-1', decidedOn: '2026-12-04' }],
      pack,
      context,
    )
    const others = result.reports[0]?.triggers[0]?.otherStatedDeadlines ?? []
    expect(others.map((other) => (other.source.kind === 'guidance' ? other.source.requirementId : ''))).toEqual([
      'TF-043',
      'TF-011',
      'TF-060',
      'SR-068',
      'SR-069',
    ])
    expect(others[0]?.deadline).toEqual({ kind: 'business_days', days: 2, from: 'not_stated' })
    expect(result.reports[0]?.triggers[0]?.explanation).toContain('within two business days')
  })

  it('gives a partial match five business days, across a weekend, from the source that states them', () => {
    // Friday 4 December 2026 plus five business days is Friday 11 December.
    const result = requiredReports(
      file([payment()]),
      [{ kind: 'sanctions_match', id: 'm2', partyId: 'buyer', decision: 'partial', officerUserId: 'officer-1', decidedOn: '2026-12-04' }],
      pack,
      context,
    )
    expect(types(result)).toEqual(['PNMR'])
    const report = result.reports[0]!
    expect(report.dueOn).toBe('2026-12-11')
    expect(report.deadlineConfirmed).toBe(true)
    expect(report.triggers[0]?.source).toMatchObject({ kind: 'guidance', instrument: 'circular', requirementId: 'TF-048' })
    expect(report.triggers[0]?.deadline).toEqual({ kind: 'business_days', days: 5, from: 'suspension_or_rejection' })
    expect(report.gaps.map((gap) => gap.openQuestion)).toEqual([6, 27])
    expect(result.sanctionsActions.map((action) => action.action)).toEqual([
      'suspend_without_delay',
      'keep_in_place_until_instructed',
      'notify_by_email',
      'do_not_tell_anyone',
    ])
  })

  it('counts the five business days from the suspension when that date is recorded', () => {
    // Decided Friday 4 December, suspended Monday 7 December: due Monday 14 December.
    const result = requiredReports(
      file([payment()]),
      [
        {
          kind: 'sanctions_match',
          id: 'm2',
          partyId: 'buyer',
          decision: 'partial',
          officerUserId: 'officer-1',
          decidedOn: '2026-12-04',
          measureAppliedOn: '2026-12-07',
        },
      ],
      pack,
      context,
    )
    expect(result.reports[0]?.dueOn).toBe('2026-12-14')
    expect(result.reports[0]?.triggers[0]?.explanation).toContain('the measure applied on 2026-12-07')
  })

  it('says so when it counts from the decision because no suspension date is recorded', () => {
    const result = requiredReports(
      file([payment()]),
      [{ kind: 'sanctions_match', id: 'm2', partyId: 'buyer', decision: 'partial', officerUserId: 'officer-1', decidedOn: '2026-12-04' }],
      pack,
      context,
    )
    expect(result.reports[0]?.triggers[0]?.explanation).toContain('the count starts on the date of the decision')
  })

  it('uses the calendar it is given', () => {
    const result = requiredReports(
      file([payment()]),
      [{ kind: 'sanctions_match', id: 'm2', partyId: 'buyer', decision: 'partial', officerUserId: 'officer-1', decidedOn: '2026-12-04' }],
      pack,
      { ...context, calendar: { holidays: ['2026-12-08'] } },
    )
    expect(result.reports[0]?.dueOn).toBe('2026-12-14')
  })

  it('returns nothing for a false positive or an undecided match', () => {
    for (const decision of ['false_positive', 'undecided'] as const) {
      const result = requiredReports(file([payment()]), [{ kind: 'sanctions_match', id: 'm', partyId: 'buyer', decision }], pack, context)
      expect(result.reports).toEqual([])
      expect(result.sanctionsActions).toEqual([])
    }
  })
})
