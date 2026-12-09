import { describe, expect, it } from 'vitest'
import { aeDpms, AE_DPMS_RULE_CONTEXT, AE_DPMS_SUPPLY_CHAIN } from '../sectors/ae-dpms'
import type { RiskAssessmentRow } from './store'
import {
  CUSTODY_DOCUMENT_KINDS,
  custodyDocumentSource,
  dealerObservations,
  dealerRedFlags,
  goldFormSource,
  isDealerRedFlag,
  originSource,
  readSupplierRows,
  SUPPLIER_NOT_CONFIRMED,
  supplierFileState,
  supplierRequirements,
  supplierRow,
  supplierSubjectId,
  type StoredSupplierRecord,
} from './dealer'

const ROW_ID = /^[A-Z]{2}-\d{3}$/

describe('dealer observations', () => {
  it('lists the observation codes the pack reads, each once, with the factor that reads it and its source', () => {
    const customer = dealerObservations('customer')
    const codes = customer.map((item) => item.code)
    expect(new Set(codes).size).toBe(codes.length)
    expect(codes).toContain('paid_with_cash_equivalent')
    expect(codes).toContain('adverse_media')
    for (const item of customer) {
      const factor = aeDpms.riskFactors.find((candidate) => candidate.id === item.factorId)
      expect(factor, item.code).toBeDefined()
      expect(item.reason).toBe(factor?.reason)
      expect(item.source.kind === 'guidance' ? item.source.requirementId : '').toMatch(ROW_ID)
    }
  })

  it('keeps supplier codes off a customer file and customer-only codes off a supplier file', () => {
    const customer = dealerObservations('customer').map((item) => item.code)
    const supplier = dealerObservations('supplier').map((item) => item.code)
    expect(customer.some((code) => code.startsWith('supply_chain_'))).toBe(false)
    expect(supplier).toEqual(expect.arrayContaining(['supply_chain_counterparty_risk', 'supply_chain_location_risk', 'supply_chain_delivery_risk']))
    expect(supplier).not.toContain('paid_with_cash_equivalent')
  })

  it('reads observation codes nested inside an any_of condition', () => {
    expect(dealerObservations('customer').map((item) => item.code)).toContain('acts_through_third_party')
  })
})

describe('dealer red flags', () => {
  it('groups the flags of each context under their own sub-headings, every flag cited', () => {
    for (const context of ['customer', 'supplier'] as const) {
      const groups = dealerRedFlags(context)
      expect(groups.length).toBeGreaterThan(0)
      for (const group of groups) {
        for (const flag of group.flags) {
          expect(flag.group).toBe(group.group)
          expect([context, 'both']).toContain(AE_DPMS_RULE_CONTEXT[flag.id])
          expect(flag.source.kind).toBe('guidance')
        }
      }
    }
  })

  it('puts the gold supply chain flags on the supplier file only', () => {
    const supplier = dealerRedFlags('supplier').flatMap((group) => group.flags.map((flag) => flag.id))
    const customer = dealerRedFlags('customer').flatMap((group) => group.flags.map((flag) => flag.id))
    expect(supplier.some((id) => id.startsWith('dpms.flag.sourcing_supplier.'))).toBe(true)
    expect(customer.some((id) => id.startsWith('dpms.flag.sourcing_'))).toBe(false)
    expect(isDealerRedFlag('dpms.flag.sourcing_supplier.1', 'supplier')).toBe(true)
    expect(isDealerRedFlag('dpms.flag.sourcing_supplier.1', 'customer')).toBe(false)
    expect(isDealerRedFlag('dpms.flag.no_such_flag.1', 'customer')).toBe(false)
  })
})

describe('supplier requirements', () => {
  it('lists every supplier check, the enhanced due diligence steps and the records, each with a requirement id', () => {
    const requirements = supplierRequirements()
    const chain = AE_DPMS_SUPPLY_CHAIN
    expect(requirements).toHaveLength(chain.supplierChecks.length + 1 + chain.enhancedDueDiligence.items.length + chain.records.length)
    expect(new Set(requirements.map((item) => item.id)).size).toBe(requirements.length)
    for (const item of requirements) {
      expect(item.source.kind, item.id).toBe('guidance')
      if (item.source.kind === 'guidance') expect(item.source.requirementId, item.id).toMatch(ROW_ID)
      expect(item.text.length).toBeGreaterThan(10)
    }
    expect(requirements.find((item) => item.id === 'supplier_check.verify_before_transaction')?.source).toMatchObject({ requirementId: 'GS-017' })
  })

  it('names an open question for each part it cannot cite', () => {
    for (const item of SUPPLIER_NOT_CONFIRMED) expect(item.openQuestion).toBeGreaterThan(0)
    expect(SUPPLIER_NOT_CONFIRMED.map((item) => item.id)).toContain('step_2_3_3_items')
  })

  it('cites the inventory row for custody documents, and the product and geographic groups for gold forms and origin', () => {
    expect(CUSTODY_DOCUMENT_KINDS).toContain('proof_of_origin')
    expect(custodyDocumentSource()).toMatchObject({ requirementId: 'GS-036' })
    expect(goldFormSource()).toMatchObject({ requirementId: 'GS-053' })
    expect(originSource()).toMatchObject({ requirementId: 'GS-051' })
  })
})

describe('supplier file records', () => {
  const partyId = 'party-1'
  let counter = 0
  const stored = (record: StoredSupplierRecord['record'], createdAt: string): RiskAssessmentRow => ({
    ...(supplierRow(partyId, record, '0.1.0') as Omit<RiskAssessmentRow, 'id' | 'orgId' | 'createdAt'>),
    id: `row-${(counter += 1)}`,
    orgId: 'org',
    createdAt,
  })

  it('files each entry under the supplier subject, apart from the party risk assessments', () => {
    const row = supplierRow(partyId, { type: 'supplier.opened', partyId, by: 'u', at: '2026-12-09T06:00:00.000Z' }, '0.1.0')
    expect(row.subjectType).toBe('supplier_file')
    expect(row.subjectId).toBe(supplierSubjectId(partyId))
    expect(row.subjectId).not.toBe(partyId)
  })

  it('reads rows back oldest first and skips rows of any other kind', () => {
    const rows = [
      stored({ type: 'supplier.check', requirementId: 'supplier_check.each_supply', outcome: 'done', note: 'n', by: 'u', at: 'b' }, '2026-12-09T07:00:00.000Z'),
      stored({ type: 'supplier.opened', partyId, by: 'u', at: 'a' }, '2026-12-09T06:00:00.000Z'),
      { id: 'party-risk', orgId: 'org', createdAt: '2026-12-09T05:00:00.000Z', subjectType: 'party', subjectId: partyId, score: 3, rating: 'low', factors: [], engineVersion: 'x', packVersion: 'y' },
      { ...stored({ type: 'supplier.opened', partyId, by: 'u', at: 'a' }, '2026-12-09T05:00:00.000Z'), factors: [{ weight: 0, reason: 'x', evidenceEventId: null, record: { type: 'other' } }] },
    ]
    const read = readSupplierRows(rows)
    expect(read.map((item) => item.record.type)).toEqual(['supplier.opened', 'supplier.check'])
    expect(read.every((item) => item.partyId === partyId)).toBe(true)
  })

  it('shows the latest entry per step and keeps count of the earlier ones', () => {
    const records = readSupplierRows([
      stored({ type: 'supplier.opened', partyId, by: 'u', at: 't0' }, '2026-12-09T06:00:00.000Z'),
      stored({ type: 'supplier.check', requirementId: 'supplier_check.verify_before_transaction', outcome: 'could_not_complete', note: 'first', by: 'u', at: 't1' }, '2026-12-09T06:01:00.000Z'),
      stored({ type: 'supplier.check', requirementId: 'supplier_check.verify_before_transaction', outcome: 'done', note: 'second', by: 'u', at: 't2' }, '2026-12-09T06:02:00.000Z'),
      stored({ type: 'supplier.check', requirementId: 'supplier_check.payments', outcome: 'could_not_complete', note: 'cash', by: 'u', at: 't3' }, '2026-12-09T06:03:00.000Z'),
      stored({ type: 'supplier.origin', originCountry: 'GH', goldForm: 'artisanal_mined', description: 'old', by: 'u', at: 't4' }, '2026-12-09T06:04:00.000Z'),
      stored({ type: 'supplier.origin', originCountry: null, goldForm: 'melted_recyclable', description: 'new', by: 'u', at: 't5' }, '2026-12-09T06:05:00.000Z'),
      stored({ type: 'supplier.document', kind: 'proof_of_origin', reference: 'DEMO-COO-1', issuedOn: null, note: '', by: 'u', at: 't6' }, '2026-12-09T06:06:00.000Z'),
    ])
    const state = supplierFileState(records)
    const verify = state.checks.find((check) => check.requirement.id === 'supplier_check.verify_before_transaction')
    expect(verify?.latest).toMatchObject({ outcome: 'done', note: 'second' })
    expect(verify?.entries).toBe(2)
    expect(state.couldNotComplete).toEqual(['supplier_check.payments'])
    expect(state.settled).toBe(1)
    expect(state.open).toBe(state.checks.length - 2)
    expect(state.origin).toMatchObject({ goldForm: 'melted_recyclable', description: 'new' })
    expect(state.documents).toHaveLength(1)
    expect(state.opened).toEqual({ by: 'u', at: 't0' })
  })

  it('keeps the order entries were appended when two share a time, whatever their ids', () => {
    const at = '2026-12-09T06:01:00.000Z'
    const first = { ...stored({ type: 'supplier.check', requirementId: 'supplier_check.each_supply', outcome: 'could_not_complete', note: 'first', by: 'u', at }, at), id: 'zzz' }
    const second = { ...stored({ type: 'supplier.check', requirementId: 'supplier_check.each_supply', outcome: 'done', note: 'second', by: 'u', at }, at), id: 'aaa' }
    const state = supplierFileState(readSupplierRows([first, second]))
    expect(state.checks.find((check) => check.requirement.id === 'supplier_check.each_supply')?.latest).toMatchObject({ outcome: 'done', note: 'second' })
  })

  it('starts empty: every step open, nothing settled', () => {
    const state = supplierFileState([])
    expect(state.opened).toBeNull()
    expect(state.open).toBe(supplierRequirements().length)
    expect(state.settled).toBe(0)
  })
})
