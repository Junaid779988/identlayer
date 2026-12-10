import { describe, expect, it } from 'vitest'
import { dealerEvidenceTargets } from '@/components/dealer/officer'
import { evidenceHref, factorAnchor, meterReasons } from './riskEvidence'

const TO_FACTOR = 'No single record behind this reason. The link opens the factor.'

describe('risk meter reasons and their evidence', () => {
  it('links a reason to its record where the page shows that kind', () => {
    const [reason] = meterReasons(
      [{ factorId: 're.cash_payment', reason: 'Paid in cash', evidence: { kind: 'payment', paymentId: 'DEMO-PAY-1', dealId: 'DEMO-DEAL-1' } }],
      (factorId) => `#${factorAnchor(factorId)}`,
      { payment: (evidence) => `/console/decisions/${evidence.dealId}#payment-${evidence.paymentId}` },
      TO_FACTOR,
    )
    expect(reason).toEqual({ id: 're.cash_payment', text: 'Paid in cash', href: '/console/decisions/DEMO-DEAL-1#payment-DEMO-PAY-1', evidence: 'payment' })
  })

  it('links a reason with no single record to its factor row, and says so', () => {
    const [reason] = meterReasons([{ factorId: 're.cash_payment', reason: 'Paid in cash', evidence: null }], (factorId) => `#${factorAnchor(factorId)}`, { payment: () => '/never' }, TO_FACTOR)
    expect(reason).toEqual({ id: 're.cash_payment', text: 'Paid in cash', href: '#factor-re.cash_payment', evidence: 'factor', note: TO_FACTOR })
  })

  it('links to the factor row when this page cannot show the record', () => {
    const report = { kind: 'report', reportId: 'DEMO-R-1' } as const
    expect(evidenceHref(report, {})).toBeNull()
    expect(evidenceHref(report, { report: () => null })).toBeNull()
    const [reason] = meterReasons([{ factorId: 'x', reason: 'Demo reason', evidence: report }], () => '#factor-x', {}, TO_FACTOR)
    expect(reason).toMatchObject({ href: '#factor-x', evidence: 'factor', note: TO_FACTOR })
  })

  it('on a dealer file, opens a payment on its sale and an event only when it is on this spine', () => {
    const targets = dealerEvidenceTargets({ partyId: 'DEMO-C-1', answersAnchor: 'identity', ownerIds: ['DEMO-O-1'], matchRefs: ['UN-1'], spine: [{ hash: 'a'.repeat(64) }] })
    expect(evidenceHref({ kind: 'payment', paymentId: 'p1', dealId: 'd1' }, targets)?.href).toBe('/dealer/officer/sales/d1#payment-p1')
    expect(evidenceHref({ kind: 'answer', partyId: 'DEMO-C-1' }, targets)?.href).toBe('#identity')
    expect(evidenceHref({ kind: 'answer', partyId: 'DEMO-O-1' }, targets)?.href).toBe('#owner-DEMO-O-1')
    expect(evidenceHref({ kind: 'answer', partyId: 'someone-else' }, targets)).toBeNull()
    expect(evidenceHref({ kind: 'screening', partyId: 'DEMO-C-1', listEntryReference: 'UN-1' }, targets)?.href).toBe('#match-UN-1')
    expect(evidenceHref({ kind: 'event', hash: 'a'.repeat(64), subjectId: 'DEMO-C-1' }, targets)?.href).toBe(`#evidence-${'a'.repeat(64)}`)
    expect(evidenceHref({ kind: 'event', hash: 'b'.repeat(64), subjectId: 'DEMO-C-1' }, targets)).toBeNull()
    expect(evidenceHref({ kind: 'report', reportId: 'r1' }, targets)).toBeNull()
  })
})
