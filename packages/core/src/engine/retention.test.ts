import { describe, expect, it } from 'vitest'
import { aeRealEstate } from '../sectors/ae-real-estate'
import { aeAuditors } from '../sectors/ae-auditors'
import { retentionUntil } from './retention'

const pack = aeRealEstate

describe('retentionUntil', () => {
  it('counts five years from a single event', () => {
    const result = retentionUntil({ events: [{ kind: 'occasional_transaction_completed', occurredOn: '2026-03-10' }] }, pack)
    expect(result.retainUntil).toBe('2031-03-10')
    expect(result.basis?.kind).toBe('occasional_transaction_completed')
    expect(result.source).toMatchObject({ kind: 'guidance', requirementId: 'ER-100' })
  })

  it('picks the latest event, whatever order they arrive in', () => {
    const result = retentionUntil(
      {
        events: [
          { kind: 'inspection_completed', occurredOn: '2028-06-01' },
          { kind: 'relationship_ended', occurredOn: '2026-01-15' },
          { kind: 'final_judgment', occurredOn: '2027-09-30' },
        ],
      },
      pack,
    )
    expect(result.retainUntil).toBe('2033-06-01')
    expect(result.basis).toEqual({ kind: 'inspection_completed', occurredOn: '2028-06-01' })
    expect(result.explanation).toContain('2028-06-01')
  })

  it('moves when a later event is recorded', () => {
    const events = [{ kind: 'relationship_ended' as const, occurredOn: '2026-01-15' }]
    expect(retentionUntil({ events }, pack).retainUntil).toBe('2031-01-15')
    const later = [...events, { kind: 'final_judgment' as const, occurredOn: '2030-12-31' }]
    expect(retentionUntil({ events: later }, pack).retainUntil).toBe('2035-12-31')
  })

  it('handles each of the six events, the completed investigation included', () => {
    expect(pack.retention!.events.map((event) => event.kind)).toContain('investigation_completed')
    for (const event of pack.retention!.events) {
      expect(retentionUntil({ events: [{ kind: event.kind, occurredOn: '2026-05-05' }] }, pack).retainUntil).toBe('2031-05-05')
    }
  })

  it('returns no date while no event has happened', () => {
    const result = retentionUntil({ events: [] }, pack)
    expect(result.retainUntil).toBeNull()
    expect(result.basis).toBeNull()
    expect(result.explanation).toContain('Keep the record')
  })

  it('never ends on an earlier day for a leap day', () => {
    expect(retentionUntil({ events: [{ kind: 'entity_dissolved', occurredOn: '2028-02-29' }] }, pack).retainUntil).toBe('2033-03-01')
  })

  it('honours a longer period required by an authority, and ignores a shorter one', () => {
    const events = [{ kind: 'relationship_ended' as const, occurredOn: '2026-01-15' }]
    const longer = retentionUntil({ events, extendedUntil: '2040-01-01' }, pack)
    expect(longer.retainUntil).toBe('2040-01-01')
    expect(longer.source).toMatchObject({ requirementId: 'DG-344' })
    expect(retentionUntil({ events, extendedUntil: '2027-01-01' }, pack).retainUntil).toBe('2031-01-15')
  })

  it('refuses a pack that is not built', () => {
    // Every pack is built since 9 December 2026, so the test marks a copy as not built.
    expect(() => retentionUntil({ events: [] }, { ...aeAuditors, status: 'not_built' })).toThrow('not built')
  })
})
