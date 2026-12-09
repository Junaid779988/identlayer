import { describe, expect, it } from 'vitest'
import { aeAuditors, AE_AUDITORS_ENGAGEMENT_EXPECTATIONS, AE_AUDITORS_REPORTING_CARVE_OUT } from '../sectors/ae-auditors'
import { aeCsp, AE_CSP_SERVICE_CONTROLS, AE_CSP_SERVICE_IDS } from '../sectors/ae-csp'
import { aeRealEstate } from '../sectors/ae-real-estate'
import type { RuleSource } from '../sectors/types'
import {
  clientChecks,
  confirmedControls,
  engagementControls,
  engagementObservations,
  engagementOutcomeForStaff,
  engagementRecordRow,
  engagementRedFlags,
  engagementReportingPath,
  engagementService,
  engagementServices,
  engagementSubjectId,
  isEngagementPackId,
  packRedFlag,
  readEngagementRecords,
  recordedRedFlags,
  type EngagementRecord,
} from './engagement'
import type { RiskAssessmentRow } from './store'

const ROW_ID = /^[A-Z]{2}-\d{3}$/
const cites = (source: RuleSource): string => (source.kind === 'guidance' ? source.requirementId : `open question ${source.openQuestion}`)

function stored(record: EngagementRecord, id: string, overrides: Partial<RiskAssessmentRow> = {}): RiskAssessmentRow {
  return { id, orgId: 'org-demo-x', createdAt: record.at, ...engagementRecordRow(record, '0.1.0'), ...overrides } as RiskAssessmentRow
}

describe('engagement packs', () => {
  it('are the corporate service provider and the accountant packs, and nothing else', () => {
    expect(isEngagementPackId('ae.csp')).toBe(true)
    expect(isEngagementPackId('ae.auditors')).toBe(true)
    for (const id of ['ae.real_estate', 'ae.dpms', '', null, undefined]) expect(isEngagementPackId(id)).toBe(false)
  })
})

describe('covered services', () => {
  it('are the five services of Article 3(5) for a corporate service provider, each citing ER-019', () => {
    const services = engagementServices(aeCsp)
    expect(services.map((service) => service.id)).toEqual([...AE_CSP_SERVICE_IDS])
    for (const service of services) {
      expect(cites(service.source)).toBe('ER-019')
      expect(service.text.length).toBeGreaterThan(10)
      expect(service.scopeRuleId).toBe('scope.company_and_trust_services')
    }
  })

  it('are the five activities of Article 3(4) for an accountant, each citing ER-018', () => {
    const services = engagementServices(aeAuditors)
    expect(services.map((service) => service.id)).toEqual(['real_estate', 'customer_funds', 'accounts', 'company_contributions', 'legal_persons_and_commercial_entities'])
    for (const service of services) expect(cites(service.source)).toBe('ER-018')
  })

  it('finds a covered service by id and refuses anything else', () => {
    expect(engagementService(aeCsp, 'trustee')?.id).toBe('trustee')
    expect(engagementService(aeCsp, 'customer_funds')).toBeNull()
    expect(engagementService(aeAuditors, 'trustee')).toBeNull()
    expect(engagementService(aeAuditors, 'accounts')?.id).toBe('accounts')
  })
})

describe('controls per service', () => {
  it('reads the corporate service provider controls of the chosen service, with their rows', () => {
    for (const serviceId of AE_CSP_SERVICE_IDS) {
      const controls = engagementControls(aeCsp, serviceId)
      expect(controls.map((control) => control.id)).toEqual(AE_CSP_SERVICE_CONTROLS[serviceId].map((control) => control.id))
      for (const control of controls) {
        expect(cites(control.source)).toMatch(ROW_ID)
        expect(control.strength).toBeNull()
      }
    }
    expect(engagementControls(aeCsp, 'trustee').some((control) => control.id === 'trust.deed')).toBe(true)
    expect(engagementControls(aeCsp, 'formation_agent').some((control) => control.id === 'trust.deed')).toBe(false)
  })

  it('gives every accountant engagement the same expectations, keeping how strongly each is put', () => {
    const controls = engagementControls(aeAuditors, 'accounts')
    expect(controls.map((control) => control.id)).toEqual(AE_AUDITORS_ENGAGEMENT_EXPECTATIONS.map((item) => item.id))
    expect(controls.find((control) => control.id === 'refuse_or_exit')?.strength).toBe('must')
    expect(engagementControls(aeAuditors, 'real_estate')).toEqual(controls)
  })

  it('has no controls for a service the pack does not cover, or for another pack', () => {
    expect(engagementControls(aeCsp, 'not_a_service')).toEqual([])
    expect(engagementControls(aeRealEstate, 'formation_agent')).toEqual([])
  })
})

describe('risk observations and red flags', () => {
  it('lists each observation code the pack reads once, with the factor and its source', () => {
    for (const pack of [aeCsp, aeAuditors]) {
      const observations = engagementObservations(pack)
      const codes = observations.map((item) => item.code)
      expect(new Set(codes).size).toBe(codes.length)
      expect(codes).toContain('offshore_or_opaque_structure')
      for (const item of observations) {
        expect(pack.riskFactors.some((factor) => factor.id === item.factorId)).toBe(true)
        expect(cites(item.source)).toMatch(ROW_ID)
      }
    }
    expect(engagementObservations(aeAuditors).map((item) => item.code)).toContain('adverse_media')
  })

  it('groups every red flag of the pack under its own sub-heading, in order, losing none', () => {
    for (const pack of [aeCsp, aeAuditors]) {
      const groups = engagementRedFlags(pack)
      expect(groups.flatMap((group) => group.flags.map((flag) => flag.id))).toEqual(pack.redFlags.map((flag) => flag.id))
      for (const group of groups) for (const flag of group.flags) expect(flag.group).toBe(group.group)
    }
    const first = aeCsp.redFlags[0]
    expect(first && packRedFlag(aeCsp, first.id)).toEqual(first)
    expect(packRedFlag(aeCsp, 'csp.flag.not-a-row')).toBeNull()
  })
})

describe('reporting path', () => {
  it('lets the officer raise only the suspicion reports, without a day count the sources do not give', () => {
    for (const pack of [aeCsp, aeAuditors]) {
      const path = engagementReportingPath(pack)
      expect(path.officerRaised.map((route) => route.reportType).sort()).toEqual(['SAR', 'STR'])
      for (const route of path.officerRaised) {
        expect(route.deadline.kind).not.toBe('business_days')
        expect(route.platform?.name).toBeTruthy()
        expect(cites(route.source)).toMatch(ROW_ID)
      }
      expect(path.fromChecks.map((route) => route.reportType)).not.toContain('RFI')
      expect(path.fromChecks.map((route) => route.reportType)).toContain('CNMR')
    }
  })

  it('says not confirmed, with the open questions, where the pack has no deadline', () => {
    for (const pack of [aeCsp, aeAuditors]) {
      const path = engagementReportingPath(pack)
      const hrc = path.fromChecks.find((route) => route.reportType === 'HRC')
      const trigger = pack.triggers.find((item) => item.reportType === 'HRC')
      expect(trigger?.deadline).toBeNull()
      expect(hrc?.deadline).toEqual({ kind: 'not_confirmed', openQuestions: trigger?.openQuestions })
      expect(hrc?.deadline.kind === 'not_confirmed' && hrc.deadline.openQuestions.length).toBeGreaterThan(0)
      expect(hrc?.deadlineSource).toBeNull()
    }
  })

  it('cites every deadline where the pack states it, keeps its start point, and keeps every other period the sources give', () => {
    for (const pack of [aeCsp, aeAuditors]) {
      const path = engagementReportingPath(pack)
      for (const route of [...path.officerRaised, ...path.fromChecks]) {
        const trigger = pack.triggers.find((item) => item.reportType === route.reportType)
        if (route.deadline.kind === 'not_confirmed') continue
        expect(route.deadlineSource, route.reportType).toEqual(trigger?.deadlineSource ?? trigger?.source)
        expect(route.otherDeadlines.map((item) => item.source)).toEqual((trigger?.otherStatedDeadlines ?? []).map((item) => item.source))
        if (route.deadline.kind === 'business_days') expect(route.deadline).toEqual(trigger?.deadline)
      }
      const str = path.officerRaised.find((route) => route.reportType === 'STR')
      expect(str?.deadline).toEqual({ kind: 'without_delay' })
      expect(cites(str!.deadlineSource!)).toBe('FL-044')
      const pnmr = path.fromChecks.find((route) => route.reportType === 'PNMR')
      expect(pnmr?.deadline).toEqual({ kind: 'business_days', days: 5, from: 'suspension_or_rejection' })
      expect(path.fromChecks.find((route) => route.reportType === 'CNMR')?.otherDeadlines.length).toBeGreaterThan(0)
    }
  })

  it('shows the professional secrecy exemption to accountants only, as the pack states it', () => {
    expect(engagementReportingPath(aeCsp).carveOut).toBeNull()
    const carveOut = engagementReportingPath(aeAuditors).carveOut
    expect(carveOut?.openQuestion).toBe(AE_AUDITORS_REPORTING_CARVE_OUT.openQuestion)
    expect(carveOut?.statements.map((item) => item.id)).toEqual(AE_AUDITORS_REPORTING_CARVE_OUT.statements.map((item) => item.id))
    expect(carveOut?.reportTypes).toEqual(['STR', 'SAR'])
  })
})

describe('what staff are told', () => {
  it('reads an individual client as checked once identity passed and screening ran, with no owners to record', () => {
    expect(clientChecks({ kind: 'individual', identity: 'passed', screened: true, owners: [] })).toEqual({
      identity: 'done',
      owners: 'not_needed',
      screening: 'done',
      readyForCompliance: true,
    })
    expect(clientChecks({ kind: 'individual', identity: 'failed', screened: true, owners: [] })).toMatchObject({ identity: 'try_again', readyForCompliance: false })
    expect(clientChecks({ kind: 'individual', identity: 'not_started', screened: false, owners: [] })).toMatchObject({ identity: 'open', screening: 'open' })
  })

  it('asks a company for owners, every one checked and screened', () => {
    expect(clientChecks({ kind: 'company', identity: 'passed', screened: true, owners: [] })).toMatchObject({ owners: 'open', readyForCompliance: false })
    const owner = { identity: 'passed', screened: true } as const
    expect(clientChecks({ kind: 'company', identity: 'passed', screened: true, owners: [owner, { identity: 'pending', screened: false }] })).toMatchObject({
      owners: 'open',
      screening: 'open',
      readyForCompliance: false,
    })
    expect(clientChecks({ kind: 'company', identity: 'passed', screened: true, owners: [owner, { identity: 'failed', screened: true }] })).toMatchObject({ owners: 'try_again' })
    expect(clientChecks({ kind: 'legal_arrangement', identity: 'passed', screened: true, owners: [owner] })).toMatchObject({ owners: 'done', readyForCompliance: true })
  })

  it('tells staff only three outcomes, and a hold reads as with compliance', () => {
    expect(engagementOutcomeForStaff('cleared')).toBe('cleared')
    expect(engagementOutcomeForStaff('declined')).toBe('declined')
    for (const status of ['open', 'on_hold', 'anything']) expect(engagementOutcomeForStaff(status)).toBe('with_compliance')
  })
})

describe('the officer entries', () => {
  const flag: EngagementRecord = { type: 'engagement.red_flag', engagementId: 'deal-1', flagId: 'csp.flag.TC-241', note: 'Demo note', recordedBy: 'user-demo-officer', at: '2026-12-09T08:00:00.000Z' }
  const again: EngagementRecord = { ...flag, note: 'Seen again', at: '2026-12-09T09:00:00.000Z' }
  const control: EngagementRecord = { type: 'engagement.control', engagementId: 'deal-1', controlId: 'formation.purpose', note: 'Purpose on file', recordedBy: 'user-demo-officer', at: '2026-12-09T08:30:00.000Z' }

  it('are stored under their own subject, never a party or the programme', () => {
    const row = engagementRecordRow(flag, '0.1.0')
    expect(row).toMatchObject({ subjectType: 'engagement', subjectId: engagementSubjectId('deal-1'), score: 0, rating: 'none' })
    expect(row.subjectId).toBe('engagement:deal-1')
  })

  it('read back oldest first, for one engagement, skipping rows of other subjects and odd shapes', () => {
    const rows = [
      stored(again, 'r2'),
      stored(control, 'r3'),
      stored(flag, 'r1'),
      stored({ ...flag, engagementId: 'deal-2' }, 'r4'),
      stored(flag, 'r5', { subjectType: 'party' }),
      stored(flag, 'r6', { engineVersion: 'programme/1' }),
      stored(flag, 'r7', { factors: [{ weight: 0, reason: 'x', evidenceEventId: null, record: { type: 'other' } }] }),
      stored(flag, 'r8', { subjectId: 'engagement:deal-9' }),
    ]
    expect(readEngagementRecords(rows, 'deal-1').map((item) => item.id)).toEqual(['r1', 'r3', 'r2'])
    expect(readEngagementRecords(rows).map((item) => item.id)).toEqual(['r1', 'r4', 'r3', 'r2'])
  })

  it('collect each red flag once with every time it was recorded, and the newest confirmation of each control', () => {
    const records = readEngagementRecords([stored(flag, 'r1'), stored(control, 'r3'), stored(again, 'r2')], 'deal-1')
    const flags = recordedRedFlags(records)
    expect(flags).toHaveLength(1)
    expect(flags[0]?.entries.map((entry) => entry.note)).toEqual(['Demo note', 'Seen again'])
    expect(confirmedControls(records).get('formation.purpose')?.note).toBe('Purpose on file')
  })
})
