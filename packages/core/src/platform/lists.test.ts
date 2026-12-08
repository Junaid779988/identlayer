import { describe, expect, it } from 'vitest'
import {
  DEMO_LIST_ENTRIES,
  ListSnapshotError,
  acceptSnapshot,
  buildSnapshot,
  computeVersionHash,
  demoListSnapshot,
  hashListEntry,
  type ListEntry,
} from './lists'

function entries(count: number): ListEntry[] {
  return Array.from({ length: count }, (_, i) => ({
    ref: `DEMO-${String(i).padStart(4, '0')}`,
    kind: 'individual' as const,
    names: [`Demo Person ${i}`],
  }))
}

const snap = (count: number, listId = 'demo-list') =>
  buildSnapshot({ listId, sourceUrl: null, fetchedAt: '2026-12-08T00:00:00.000Z', entries: entries(count) })

describe('buildSnapshot', () => {
  it('hashes entries independent of order', () => {
    const a = snap(10)
    const b = buildSnapshot({ ...a, entries: [...a.entries].reverse() })
    expect(a.versionHash).toBe(b.versionHash)
    expect(computeVersionHash(a.entries)).toBe(a.versionHash)
  })

  it('changes the hash when an entry changes', () => {
    const a = snap(10)
    const changed = a.entries.map((e, i) => (i === 3 ? { ...e, aliases: ['Demo Alias'] } : e))
    expect(computeVersionHash(changed)).not.toBe(a.versionHash)
    expect(hashListEntry(changed[3] as ListEntry)).not.toBe(hashListEntry(a.entries[3] as ListEntry))
  })

  it('treats an empty optional array like a missing one', () => {
    const e = entries(1)[0] as ListEntry
    expect(hashListEntry({ ...e, aliases: [] })).toBe(hashListEntry(e))
  })

  it('refuses duplicate references and nameless entries', () => {
    const dup = [...entries(2), ...entries(1)]
    expect(() => buildSnapshot({ listId: 'x', sourceUrl: null, fetchedAt: '2026-12-08T00:00:00Z', entries: dup })).toThrow(ListSnapshotError)
    expect(() =>
      buildSnapshot({ listId: 'x', sourceUrl: null, fetchedAt: '2026-12-08T00:00:00Z', entries: [{ ref: 'a', kind: 'entity', names: [' '] }] }),
    ).toThrow(/no name/)
  })
})

describe('acceptSnapshot', () => {
  it('accepts a first snapshot', () => {
    expect(acceptSnapshot(null, snap(5)).accepted).toBe(true)
  })

  it('accepts exactly 80% and refuses just under', () => {
    const previous = snap(100)
    expect(acceptSnapshot(previous, snap(80)).accepted).toBe(true)
    const refused = acceptSnapshot(previous, snap(79))
    expect(refused.accepted).toBe(false)
    if (!refused.accepted) {
      expect(refused.previousCount).toBe(100)
      expect(refused.nextCount).toBe(79)
      expect(refused.reason).toMatch(/80%/)
    }
  })

  it('accepts growth and reports whether anything changed', () => {
    const previous = snap(100)
    expect(acceptSnapshot(previous, snap(120))).toMatchObject({ accepted: true, changed: true })
    expect(acceptSnapshot(previous, snap(100))).toMatchObject({ accepted: true, changed: false })
  })

  it('refuses an empty download, a wrong hash and another list', () => {
    const previous = snap(10)
    const empty = { ...snap(1), entries: [], versionHash: computeVersionHash([]) }
    expect(acceptSnapshot(previous, empty).accepted).toBe(false)
    expect(acceptSnapshot(null, empty).accepted).toBe(false)
    expect(acceptSnapshot(previous, { ...snap(10), versionHash: 'f'.repeat(64) }).accepted).toBe(false)
    expect(acceptSnapshot(previous, snap(10, 'other-list')).accepted).toBe(false)
  })
})

describe('demo list', () => {
  it('contains only entries with Demo in every name and no source address', () => {
    const snapshot = demoListSnapshot()
    expect(snapshot.sourceUrl).toBeNull()
    expect(snapshot.entries.length).toBe(DEMO_LIST_ENTRIES.length)
    for (const entry of snapshot.entries) {
      expect(entry.ref.startsWith('DEMO-')).toBe(true)
      for (const name of entry.names) expect(name).toContain('Demo')
      for (const alias of entry.aliases ?? []) expect(alias).toContain('Demo')
    }
    expect(acceptSnapshot(null, snapshot).accepted).toBe(true)
  })
})
