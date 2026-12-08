import { describe, expect, it } from 'vitest'
import {
  EventRejectedError,
  GENESIS_HASH,
  appendEvent,
  filterForRole,
  redactForRole,
  summaryProblems,
  verifyChain,
  type EventInput,
  type EventRecord,
} from './events'
import { canonicalJson, hashCanonical, sha256Hex } from './hash'

const base: EventInput = {
  orgId: 'org-1',
  subjectType: 'party',
  subjectId: 'party-1',
  kind: 'verification.completed',
  actor: 'user-1',
  summary: 'Identity check passed',
  payloadHash: hashCanonical({ ok: true }),
  at: '2026-12-08T09:00:00.000Z',
  officerOnly: false,
}

function chain(length: number): EventRecord[] {
  const out: EventRecord[] = []
  for (let i = 0; i < length; i += 1) {
    out.push(appendEvent(out[i - 1] ?? null, { ...base, subjectId: `party-${i}` }))
  }
  return out
}

describe('appendEvent', () => {
  it('starts at sequence 1 from the genesis hash', () => {
    const first = appendEvent(null, base)
    expect(first.seq).toBe(1)
    expect(first.prevHash).toBe(GENESIS_HASH)
  })

  it('computes hash as sha256 of the previous hash plus the canonical event', () => {
    const first = appendEvent(null, base)
    const second = appendEvent(first, { ...base, kind: 'screening.completed' })
    const expected = sha256Hex(first.hash + canonicalJson({ ...base, kind: 'screening.completed', seq: 2 }))
    expect(second.hash).toBe(expected)
    expect(second.prevHash).toBe(first.hash)
    expect(second.seq).toBe(2)
  })

  it('returns a frozen record', () => {
    const first = appendEvent(null, base)
    expect(Object.isFrozen(first)).toBe(true)
  })

  it('refuses to chain onto another organisation', () => {
    const first = appendEvent(null, base)
    expect(() => appendEvent(first, { ...base, orgId: 'org-2' })).toThrow(EventRejectedError)
  })

  it('refuses a summary with an email address or a long number', () => {
    expect(() => appendEvent(null, { ...base, summary: 'Sent link to buyer.demo@example.com' })).toThrow(/email/)
    expect(() => appendEvent(null, { ...base, summary: 'Called +971 50 123 4567' })).toThrow(/number/)
    expect(() => appendEvent(null, { ...base, summary: 'Passport DEMO-P1234 checked' })).toThrow(/ID number/)
    expect(() => appendEvent(null, { ...base, summary: '' })).toThrow(/empty/)
    expect(() => appendEvent(null, { ...base, summary: 'x'.repeat(201) })).toThrow(/longer/)
  })

  it('accepts short plain summaries with small numbers', () => {
    expect(summaryProblems('Risk rating set to high, 3 factors')).toEqual([])
    expect(summaryProblems('Screened against 2 lists on 8 December 2026')).toEqual([])
  })

  it('refuses a report event that is not officer-only', () => {
    expect(() => appendEvent(null, { ...base, subjectType: 'report', officerOnly: false })).toThrow(/officer-only/)
    expect(appendEvent(null, { ...base, subjectType: 'report', officerOnly: true }).officerOnly).toBe(true)
  })

  it('refuses a payload hash that is not a digest', () => {
    expect(() => appendEvent(null, { ...base, payloadHash: 'abc' })).toThrow(/payloadHash/)
  })
})

describe('verifyChain', () => {
  it('accepts an intact chain and an empty one', () => {
    expect(verifyChain(chain(5))).toEqual({ ok: true, firstBrokenIndex: null, reason: null })
    expect(verifyChain([]).ok).toBe(true)
  })

  it('finds an edited event', () => {
    const events = chain(5)
    const edited = events.map((e, i) => (i === 2 ? { ...e, summary: 'Identity check failed' } : e))
    expect(verifyChain(edited).firstBrokenIndex).toBe(2)
  })

  it('finds a removed event', () => {
    const events = chain(5)
    events.splice(3, 1)
    expect(verifyChain(events).firstBrokenIndex).toBe(3)
  })

  it('finds a reordered pair and a forged first event', () => {
    const events = chain(4)
    const a = events[1]
    const b = events[2]
    if (!a || !b) throw new Error('fixture')
    expect(verifyChain([events[0] as EventRecord, b, a, events[3] as EventRecord]).firstBrokenIndex).toBe(1)
    const forged = { ...(events[0] as EventRecord), prevHash: 'f'.repeat(64) }
    expect(verifyChain([forged]).firstBrokenIndex).toBe(0)
  })

  it('finds an edit even when the hash was recomputed without relinking', () => {
    const events = chain(3)
    const target = events[1] as EventRecord
    const rewritten = appendEvent(events[0] as EventRecord, { ...base, summary: 'Rewritten' })
    expect(rewritten.hash).not.toBe(target.hash)
    expect(verifyChain([events[0] as EventRecord, rewritten, events[2] as EventRecord]).firstBrokenIndex).toBe(2)
  })
})

describe('filterForRole', () => {
  const first = appendEvent(null, base)
  const reportEvent = appendEvent(first, { ...base, subjectType: 'report', kind: 'report.drafted', summary: 'Report drafted', officerOnly: true })
  const third = appendEvent(reportEvent, base)
  const events = [first, reportEvent, third]

  it('removes officer-only events for agent, viewer and developer', () => {
    for (const role of ['agent', 'viewer', 'developer'] as const) {
      const seen = filterForRole(events, role)
      expect(seen).toHaveLength(2)
      expect(seen.some((e) => e.officerOnly)).toBe(false)
    }
  })

  it('also removes them for admin, who cannot read reports', () => {
    expect(filterForRole(events, 'admin')).toHaveLength(2)
  })

  it('keeps everything for officer, deputy officer and owner', () => {
    for (const role of ['officer', 'deputy_officer', 'owner'] as const) {
      expect(filterForRole(events, role)).toHaveLength(3)
    }
  })

  it('refuses unknown roles by default', () => {
    expect(filterForRole(events, 'intern' as never)).toHaveLength(2)
  })

  it('redacts chain fields so a sequence gap cannot tip off', () => {
    const seen = redactForRole(events, 'agent')
    expect(seen).toHaveLength(2)
    for (const e of seen) {
      expect('seq' in e).toBe(false)
      expect('hash' in e).toBe(false)
      expect('prevHash' in e).toBe(false)
    }
    expect(redactForRole(events, 'officer')[1]).toHaveProperty('seq', 2)
  })
})
