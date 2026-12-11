/**
 * Tests added by the independent review of the platform modules. Each block
 * names the attack or edge it covers.
 */
import { createHmac } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { appendEvent, filterForRole, redactForRole, verifyChain, type EventInput, type EventRecord } from './events'
import { CanonicalJsonError, canonicalJson, hashCanonical } from './hash'
import {
  LinkAlreadyUsedError,
  checkLink,
  createFixedWindowRateLimiter,
  createSlidingWindowRateLimiter,
  issueLink,
  markLinkUsed,
} from './links'
import { acceptSnapshot, buildSnapshot, isBelowMinEntryRatio, type ListEntry } from './lists'
import { createLocalStore } from './local-store'
import { buildManifest, computeRootHash, verifyManifest, type Manifest } from './manifest'
import { NAME_MAX_LENGTH, normaliseName } from './names'
import type { Caller } from './roles'
import { OrgAccessError, scopeStoreToCaller } from './scoped-store'
import { ScreeningInputError, latestDecisions, screenParty } from './screening'
import { DecisionRefusedError, ReportAccessError, ReportFiledError, type NewStoreRow, type ReportRow, type Store } from './store'
import { SumsubApiError, createSumsubClient, receiveSumsubWebhook, createMemorySeenStore, verifySumsubWebhook } from './sumsub'

/* hash */

describe('review: canonical form', () => {
  it('hashes equal values equally: key order, -0, dates, undefined properties, Unicode form', () => {
    const a = { name: 'Jos\u00e9', n: 0, when: new Date('2026-12-08T10:00:00Z'), gone: undefined, list: [1, [2, { b: 1, a: 2 }]] }
    const b = { list: [1, [2, { a: 2, b: 1 }]], when: '2026-12-08T10:00:00.000Z', n: -0, name: 'Jose\u0301' }
    expect(hashCanonical(a)).toBe(hashCanonical(b))
  })

  it('tells undefined from null and keeps array order', () => {
    expect(hashCanonical({ a: null })).not.toBe(hashCanonical({ a: undefined }))
    expect(hashCanonical([1, 2])).not.toBe(hashCanonical([2, 1]))
  })

  it('normalises keys and refuses two keys that become one', () => {
    expect(canonicalJson({ 'e\u0301': 1 })).toBe(canonicalJson({ '\u00e9': 1 }))
    expect(() => canonicalJson({ 'e\u0301': 1, '\u00e9': 2 })).toThrow(CanonicalJsonError)
  })

  it('refuses holes, cycles, symbol keys, NaN and deep nesting', () => {
    // eslint-disable-next-line no-sparse-arrays
    expect(() => canonicalJson([1, , 2])).toThrow(/hole/)
    const loop: Record<string, unknown> = {}
    loop['self'] = loop
    expect(() => canonicalJson(loop)).toThrow(CanonicalJsonError)
    expect(() => canonicalJson({ [Symbol('x')]: 1 })).toThrow(CanonicalJsonError)
    expect(() => canonicalJson({ a: [Number.NaN] })).toThrow(CanonicalJsonError)
    let deep: unknown = 1
    for (let i = 0; i < 200; i += 1) deep = [deep]
    expect(() => canonicalJson(deep)).toThrow(/deep/)
  })

  it('writes large and small numbers the same way every time', () => {
    expect(canonicalJson([1e21, 1e-7, 123456789012345680000, 0.1 + 0.2])).toBe('[1e+21,1e-7,123456789012345680000,0.30000000000000004]')
    expect(canonicalJson({ a: [] })).toBe('{"a":[]}')
    const shared = { x: 1 }
    expect(canonicalJson([shared, shared])).toBe('[{"x":1},{"x":1}]')
  })
})

/* events */

const payloadHash = hashCanonical({ ok: true })
const input = (overrides: Partial<EventInput> = {}): EventInput => ({
  orgId: 'org-a',
  subjectType: 'party',
  subjectId: 'party-1',
  kind: 'verification.completed',
  actor: 'user-1',
  summary: 'Identity check passed',
  payloadHash,
  at: '2026-12-08T09:00:00.000Z',
  officerOnly: false,
  ...overrides,
})

function chain(inputs: EventInput[]): EventRecord[] {
  const out: EventRecord[] = []
  for (const item of inputs) out.push(appendEvent(out[out.length - 1] ?? null, item))
  return out
}

describe('review: forging an event chain', () => {
  const events = chain([
    input(),
    input({ subjectType: 'report', subjectId: 'r1', kind: 'report.drafted', summary: 'Draft started', officerOnly: true }),
    input({ kind: 'screening.completed', summary: 'Screening finished' }),
  ])
  const [first, second, third] = events as [EventRecord, EventRecord, EventRecord]

  it('catches reordering', () => {
    expect(verifyChain([second, first, third]).firstBrokenIndex).toBe(0)
    expect(verifyChain([first, third, second]).firstBrokenIndex).toBe(1)
  })

  it('catches a changed seq, a removed event and a repeated event', () => {
    expect(verifyChain([first, { ...second, seq: 5 }, third]).firstBrokenIndex).toBe(1)
    expect(verifyChain([first, third]).firstBrokenIndex).toBe(1)
    expect(verifyChain([first, first, second]).firstBrokenIndex).toBe(1)
    expect(verifyChain([second, third]).firstBrokenIndex).toBe(0)
  })

  it('catches a swapped organisation on one event and on the whole chain', () => {
    expect(verifyChain([first, { ...second, orgId: 'org-b' }, third]).firstBrokenIndex).toBe(1)
    expect(verifyChain(events.map((event) => ({ ...event, orgId: 'org-b' }))).firstBrokenIndex).toBe(0)
    /* A chain rebuilt hash by hash for another organisation links up, so only the expected organisation catches it. */
    const rebuilt = chain(events.map(({ seq: _s, prevHash: _p, hash: _h, ...rest }) => ({ ...rest, orgId: 'org-b' })))
    expect(verifyChain(rebuilt).ok).toBe(true)
    expect(verifyChain(rebuilt, { orgId: 'org-a' }).firstBrokenIndex).toBe(0)
  })

  it('catches an edited officerOnly flag, even with the hash recomputed', () => {
    expect(verifyChain([first, { ...second, officerOnly: false }, third]).firstBrokenIndex).toBe(1)
    const rebuilt = chain([input(), input({ subjectType: 'party', kind: 'note.added', summary: 'Note', officerOnly: true })])
    const forged = { ...(rebuilt[1] as EventRecord), subjectType: 'report', officerOnly: false }
    expect(verifyChain([rebuilt[0] as EventRecord, forged]).ok).toBe(false)
    expect(verifyChain([first, { ...second, officerOnly: 'true' as unknown as boolean }]).firstBrokenIndex).toBe(1)
  })

  it('catches a cut-off tail and a rewritten head when the head is known', () => {
    expect(verifyChain([first, second]).ok).toBe(true)
    expect(verifyChain([first, second], { head: { seq: 3, hash: third.hash } })).toMatchObject({ ok: false, firstBrokenIndex: 2 })
    expect(verifyChain(events, { head: { seq: 3, hash: third.hash } }).ok).toBe(true)
    expect(verifyChain(events, { head: { seq: 3, hash: first.hash } }).firstBrokenIndex).toBe(2)
    expect(verifyChain([], { head: { seq: 1, hash: first.hash } }).ok).toBe(false)
  })

  it('refuses report events that everyone could read, however they are spelled', () => {
    expect(() => appendEvent(null, input({ subjectType: 'Report ' }))).toThrow(/officer-only/)
    expect(() => appendEvent(null, input({ kind: 'report.filed' }))).toThrow(/officer-only/)
    expect(() => appendEvent(null, input({ summary: 'STR drafted for this deal' }))).toThrow(/must not mention a report/)
    expect(() => appendEvent(null, input({ summary: 'Sent to goAML' }))).toThrow(/must not mention a report/)
    expect(() => appendEvent(null, input({ summary: 'Suspicious transaction noted' }))).toThrow(/must not mention a report/)
    expect(appendEvent(null, input({ summary: 'Street address confirmed' })).seq).toBe(1)
    expect(appendEvent(null, input({ summary: 'STR drafted', officerOnly: true })).officerOnly).toBe(true)
  })

  it('refuses a time that is not ISO UTC', () => {
    expect(() => appendEvent(null, input({ at: '8 December 2026' }))).toThrow(/time/)
    expect(() => appendEvent(null, input({ at: '2026-12-08T09:00:00+04:00' }))).toThrow(/time/)
  })
})

describe('review: filtering events for a role', () => {
  const rows = [
    { ...input(), id: 1 },
    { ...input({ subjectType: 'report', kind: 'report.drafted', officerOnly: true }), id: 2 },
    { ...input(), officerOnly: 'true' as unknown as boolean, id: 3 },
    { ...input(), officerOnly: 1 as unknown as boolean, id: 4 },
    { ...input(), officerOnly: undefined as unknown as boolean, id: 5 },
    { ...input({ subjectType: 'report_filing' }), officerOnly: false, id: 6 },
    { ...input({ kind: 'report.filed' }), officerOnly: false, id: 7 },
  ]

  it('fails closed on a flag that is not exactly false and on report rows with the flag cleared', () => {
    for (const role of ['agent', 'viewer', 'admin', 'developer'] as const) {
      expect(filterForRole(rows, role).map((row) => row.id)).toEqual([1])
    }
    expect(filterForRole(rows, 'officer')).toHaveLength(rows.length)
  })

  it('leaves no chain field, summary or count that points at a hidden event', () => {
    const events = chain([
      input(),
      input({ subjectType: 'report', subjectId: 'r1', kind: 'report.drafted', summary: 'Draft started', officerOnly: true }),
      input({ summary: 'Screening finished' }),
    ])
    const seen = redactForRole(events, 'agent')
    expect(seen).toHaveLength(2)
    const text = JSON.stringify(seen)
    expect(text).not.toMatch(/report|Draft|"seq"|prevHash|"hash"/)
    expect(text).not.toContain((events[1] as EventRecord).hash)
  })
})

/* manifest */

const bytes = (text: string) => new TextEncoder().encode(text)

describe('review: manifests', () => {
  const sources = [
    { path: 'documents/passport.pdf', bytes: bytes('passport') },
    { path: 'summary.json', bytes: bytes('{"a":1}') },
    { path: 'documents/licence.pdf', bytes: bytes('licence') },
  ]
  const stored = new Map(sources.map((source) => [source.path, source.bytes]))
  const read = (map: Map<string, Uint8Array>) => (path: string) => map.get(path) ?? null
  const manifest = buildManifest(sources)

  it('does not depend on entry order', () => {
    expect(buildManifest([...sources].reverse())).toEqual(manifest)
    expect(computeRootHash([...manifest.entries].reverse())).toBe(manifest.rootHash)
  })

  it('refuses duplicate paths, including ones that differ only by case', () => {
    expect(() => buildManifest([...sources, { path: 'summary.json', bytes: bytes('x') }])).toThrow(/twice/)
    expect(() => buildManifest([...sources, { path: 'Summary.JSON', bytes: bytes('x') }])).toThrow(/twice/)
  })

  it('refuses path traversal and absolute paths in every spelling', () => {
    const bad = ['../x', 'a/../b', '/etc/passwd', 'a\\b', './a', 'a//b', 'a/', 'C:/x', 'c:x', 'a/..', '..', 'a\u0000.pdf', 'a\n.pdf', ' a', 'a /b', 'e\u0301.pdf', '']
    for (const path of bad) expect(() => buildManifest([{ path, bytes: bytes('x') }]), JSON.stringify(path)).toThrow()
    expect(() => buildManifest([{ path: 'a..b/c.d', bytes: bytes('x') }])).not.toThrow()
  })

  it('refuses one changed byte, a missing entry and an extra entry', async () => {
    expect(await verifyManifest(manifest, read(stored))).toEqual({ ok: true })
    const changed = new Map(stored).set('summary.json', bytes('{"a":2}'))
    expect(await verifyManifest(manifest, read(changed))).toMatchObject({ ok: false, entry: 'summary.json' })
    const missing = new Map(stored)
    missing.delete('documents/licence.pdf')
    expect(await verifyManifest(manifest, read(missing))).toMatchObject({ ok: false, entry: 'documents/licence.pdf' })
    const extra = new Map(stored).set('documents/added.pdf', bytes('new'))
    expect(await verifyManifest(manifest, read(extra))).toEqual({ ok: true })
    expect(await verifyManifest(manifest, read(extra), { storedPaths: [...extra.keys()] })).toMatchObject({ ok: false, entry: 'documents/added.pdf' })
    expect(await verifyManifest(manifest, read(stored), { storedPaths: () => [...stored.keys()] })).toEqual({ ok: true })
  })

  it('refuses a manifest with an entry added, removed or edited, and one rewritten in full', async () => {
    const entries = manifest.entries
    const added: Manifest = { ...manifest, entries: [...entries, { path: 'z.txt', size: 1, sha256: hashCanonical(1) }] }
    expect(await verifyManifest(added, read(stored))).toMatchObject({ ok: false, entry: null })
    expect(await verifyManifest({ ...manifest, entries: entries.slice(1) }, read(stored))).toMatchObject({ ok: false, entry: null })
    const rewritten = buildManifest(sources.slice(1))
    expect(await verifyManifest(rewritten, read(stored))).toEqual({ ok: true })
    expect(await verifyManifest(rewritten, read(stored), { expectedRootHash: manifest.rootHash })).toMatchObject({ ok: false, entry: null })
    expect(await verifyManifest(manifest, read(stored), { expectedRootHash: manifest.rootHash })).toEqual({ ok: true })
  })

  it('answers with a refusal, not a crash, for a manifest that is not one', async () => {
    expect((await verifyManifest(null as unknown as Manifest, read(stored))).ok).toBe(false)
    expect((await verifyManifest({ version: 1, entries: 'x', rootHash: '' } as unknown as Manifest, read(stored))).ok).toBe(false)
    expect((await verifyManifest({ version: 1, entries: [null], rootHash: '' } as unknown as Manifest, read(stored))).ok).toBe(false)
    expect((await verifyManifest({ version: 1, entries: [{ path: 7 }], rootHash: '' } as unknown as Manifest, read(stored))).ok).toBe(false)
  })
})

/* lists */

const entries = (count: number): ListEntry[] =>
  Array.from({ length: count }, (_, i) => ({ ref: `DEMO-LIST-${String(i).padStart(4, '0')}`, kind: 'individual' as const, names: [`Demo Person ${i}`] }))
const snapshot = (count: number, listId = 'demo-list') => buildSnapshot({ listId, sourceUrl: null, fetchedAt: '2026-12-08T00:00:00.000Z', entries: entries(count) })

describe('review: the 80% rule', () => {
  it('accepts exactly 80% and refuses one entry fewer, at several sizes', () => {
    for (const previous of [5, 10, 35, 100, 1005, 12345]) {
      const edge = Math.ceil((previous * 4) / 5)
      expect(isBelowMinEntryRatio(previous, edge), String(previous)).toBe(false)
      expect(isBelowMinEntryRatio(previous, edge - 1), String(previous)).toBe(true)
    }
    expect(acceptSnapshot(snapshot(100), snapshot(80)).accepted).toBe(true)
    expect(acceptSnapshot(snapshot(100), snapshot(79)).accepted).toBe(false)
    expect(acceptSnapshot(snapshot(7), snapshot(6)).accepted).toBe(true)
    expect(acceptSnapshot(snapshot(7), snapshot(5)).accepted).toBe(false)
  })

  it('accepts a first snapshot and one that follows an empty list, and refuses an empty download', () => {
    expect(acceptSnapshot(null, snapshot(1))).toMatchObject({ accepted: true, changed: true })
    const empty = { ...snapshot(1), entries: [], versionHash: hashCanonical([]) }
    expect(acceptSnapshot(empty, snapshot(3))).toMatchObject({ accepted: true, changed: true })
    expect(acceptSnapshot(snapshot(3), empty).accepted).toBe(false)
    expect(acceptSnapshot(null, empty).accepted).toBe(false)
  })

  it('refuses a download padded with repeats, another list, and a hash that does not fit', () => {
    const short = snapshot(50)
    const paddedEntries = [...short.entries, ...short.entries]
    const padded = { ...short, entries: paddedEntries, versionHash: hashCanonical(paddedEntries) }
    expect(acceptSnapshot(snapshot(100), padded).accepted).toBe(false)
    expect(acceptSnapshot(snapshot(10), snapshot(10, 'other-list')).accepted).toBe(false)
    expect(acceptSnapshot(snapshot(10), { ...snapshot(10), versionHash: snapshot(9).versionHash }).accepted).toBe(false)
    expect(acceptSnapshot(snapshot(10), snapshot(10))).toMatchObject({ accepted: true, changed: false })
  })
})

/* names and screening */

describe('review: names', () => {
  const key = (text: string) => normaliseName(text).key

  it('gives Arabic spellings of one name the same key', () => {
    expect(key('أحمد الراشد')).toBe(key('احمد راشد'))
    expect(key('عبدالله')).toBe(key('عبد الله'))
    expect(key('عبدالرحمن الكريمي')).toBe(key('عبد الرحمن كريمی'))
    expect(key('فاطمة')).toBe(key('فاطمه'))
    expect(key('مُحَمَّد')).toBe(key('محمد'))
    expect(key('مصطفى')).toBe(key('مصطفي'))
    expect(normaliseName('عبد الله').tokens).toEqual(['عبد', 'الله'])
  })

  it('gives Latin spellings of one name the same key', () => {
    expect(key('Abdul Rahman Al-Rashid')).toBe(key('ABDULRAHMAN EL RASHID'))
    expect(key('Abdulhaq')).toBe(key('Abdul Haq'))
    expect(key('Abdullah')).toBe(key('Abd Allah'))
    expect(key('José Ibn Saïd')).toBe(key('jose bin said'))
    expect(key("O'Brien")).toBe(key('OBrien'))
    expect(key('Rashid, Ahmed Al')).toBe(key('Ahmed al-Rashid'))
  })

  it('handles empty names, single tokens and words that are also object fields', () => {
    for (const text of ['', '   ', '---', '.,;']) expect(normaliseName(text)).toMatchObject({ tokens: [], key: '' })
    expect(normaliseName('Madonna').tokens).toEqual(['madonna'])
    expect(normaliseName('Constructor Demo').tokens).toEqual(['constructor', 'demo'])
    expect(normaliseName('__proto__ toString').key).toBe('proto tostring')
  })

  it('reads a very long name quickly and says it was cut', () => {
    const long = `${'a'.repeat(200_000)} ${"O'".repeat(100_000)} ${'Demo '.repeat(50_000)}`
    const started = Date.now()
    const name = normaliseName(long)
    expect(Date.now() - started).toBeLessThan(500)
    expect(name.truncated).toBe(true)
    expect(name.folded.length).toBeLessThanOrEqual(NAME_MAX_LENGTH)
    expect(normaliseName('Khalid Demo').truncated).toBe(false)
  })
})

describe('review: screening', () => {
  const list: ListEntry[] = [
    { ref: 'DEMO-1', kind: 'individual', names: ['Khalid bin Demo Al Rashid'], aliases: ['خالد بن ديمو الراشد'], datesOfBirth: ['1975-03-14'], nationalities: ['XXA'] },
    { ref: 'DEMO-2', kind: 'individual', names: ['Demo'], datesOfBirth: ['1980'] },
    { ref: 'DEMO-3', kind: 'entity', names: ['Demo Horizon Trading LLC'] },
  ]

  it('finds the Latin and the Arabic spelling of a listed name', () => {
    expect(screenParty({ partyId: 'p', names: ['KHALID IBN DEMO EL-RASHID'] }, list)[0]?.listEntryRef).toBe('DEMO-1')
    expect(screenParty({ partyId: 'p', names: ['خالد ابن ديمو الراشد'] }, list)[0]).toMatchObject({ listEntryRef: 'DEMO-1', nameScore: 1 })
    expect(screenParty({ partyId: 'p', names: ['Khalid Demo Alrashid'] }, list)[0]?.listEntryRef).toBe('DEMO-1')
  })

  it('keeps a candidate when the date of birth or nationality differs, with a lower score and a stated reason', () => {
    const same = screenParty({ partyId: 'p', names: ['Khalid bin Demo Al Rashid'], dateOfBirth: '1975-03-14', nationality: 'xxa' }, list)[0]
    const other = screenParty({ partyId: 'p', names: ['Khalid bin Demo Al Rashid'], dateOfBirth: '1990-01-01', nationality: 'XXZ' }, list)[0]
    const sameYear = screenParty({ partyId: 'p', names: ['Khalid bin Demo Al Rashid'], dateOfBirth: '1975-04-13' }, list)[0]
    const unreadable = screenParty({ partyId: 'p', names: ['Khalid bin Demo Al Rashid'], dateOfBirth: '14/03/1975' }, list)[0]
    expect(same?.reasons.map((r) => r.code)).toEqual(['name_exact', 'dob_match', 'nationality_match'])
    expect(other?.reasons.map((r) => r.code)).toEqual(['name_exact', 'dob_mismatch', 'nationality_mismatch'])
    expect(other?.score).toBeLessThan(same?.score ?? 0)
    expect(other?.band).toBe('possible')
    expect(sameYear?.reasons.map((r) => r.code)).toContain('dob_year_match')
    expect(unreadable?.reasons.map((r) => r.code)).toContain('dob_not_compared')
  })

  it('never outputs a decision', () => {
    const results = screenParty({ partyId: 'p', names: ['Khalid bin Demo Al Rashid', 'Demo'], dateOfBirth: '1975-03-14' }, list)
    expect(results.length).toBeGreaterThan(0)
    const allowed = ['partyId', 'listId', 'listVersionHash', 'listEntryRef', 'listEntryHash', 'score', 'nameScore', 'band', 'matchedPartyName', 'matchedEntryName', 'reasons']
    for (const result of results) {
      expect(Object.keys(result).sort()).toEqual([...allowed].sort())
      expect(['possible', 'strong']).toContain(result.band)
      expect(JSON.stringify(result)).not.toMatch(/decision|approved|rejected|cleared|blocked|confirmed|false_positive|proceed|decline/i)
    }
  })

  it('refuses to call a party with no usable name screened', () => {
    for (const names of [[], [''], ['  ', '--']]) {
      expect(() => screenParty({ partyId: 'p', names }, list)).toThrow(ScreeningInputError)
    }
    expect(screenParty({ partyId: 'p', names: [''], aliases: ['Nobody Demo Here'] }, list)).toEqual([])
  })

  it('handles single-token names on both sides', () => {
    expect(screenParty({ partyId: 'p', names: ['Demo'] }, list).map((m) => m.listEntryRef)).toEqual(['DEMO-2'])
    expect(screenParty({ partyId: 'p', names: ['Khalid'] }, list)).toEqual([])
  })

  it('screens a very long name against a long list entry without stalling', () => {
    const long = Array.from({ length: 20_000 }, (_, i) => `Demo${i % 97}name`).join(' ')
    const started = Date.now()
    screenParty({ partyId: 'p', names: [long, 'x'.repeat(100_000)] }, [...list, { ref: 'DEMO-L', kind: 'entity', names: [long, 'y'.repeat(100_000)] }])
    expect(Date.now() - started).toBeLessThan(2000)
  })

  it('does not let a call with an unreadable time hide a dated one', () => {
    const base = { partyId: 'p', listEntryRef: 'DEMO-1', reason: 'r', decidedBy: 'u' }
    const dated = { ...base, decision: 'confirmed' as const, decidedAt: '2026-12-01T00:00:00.000Z' }
    const broken = { ...base, decision: 'false_positive' as const, decidedAt: 'not a date' }
    expect([...latestDecisions([broken, dated]).values()][0]?.decision).toBe('confirmed')
    expect([...latestDecisions([dated, broken]).values()][0]?.decision).toBe('confirmed')
  })
})

/* links */

describe('review: links', () => {
  const now = Date.parse('2026-12-08T09:00:00.000Z')
  const issued = issueLink({ partyId: 'party-1', purpose: 'identity_check', ttlMs: 60_000, now })

  it('expires exactly at the expiry time', () => {
    expect(checkLink(issued.record, issued.token, 'identity_check', now + 59_999).ok).toBe(true)
    expect(checkLink(issued.record, issued.token, 'identity_check', now + 60_000)).toEqual({ ok: false, reason: 'expired' })
    expect(checkLink(issued.record, issued.token, 'identity_check', Number.NaN).ok).toBe(false)
    expect(checkLink({ ...issued.record, expiresAt: 'never' }, issued.token, 'identity_check', now).ok).toBe(false)
  })

  it('refuses reuse and does not overwrite the first use', () => {
    const used = markLinkUsed(issued.record, now + 1000)
    expect(checkLink(used, issued.token, 'identity_check', now + 2000)).toEqual({ ok: false, reason: 'used' })
    expect(() => markLinkUsed(used, now + 3000)).toThrow(LinkAlreadyUsedError)
    expect(issued.record.usedAt).toBeNull()
  })

  it('refuses another token, another purpose and tokens that are not text', () => {
    const other = issueLink({ partyId: 'party-1', purpose: 'identity_check', ttlMs: 60_000, now })
    expect(other.token).not.toBe(issued.token)
    expect(checkLink(issued.record, other.token, 'identity_check', now).ok).toBe(false)
    expect(checkLink(issued.record, issued.token, 'source_of_funds', now)).toEqual({ ok: false, reason: 'wrong_purpose' })
    for (const token of ['', undefined, null, 7, 'x'.repeat(10_000), issued.record.tokenHash]) {
      expect(checkLink(issued.record, token as unknown as string, 'identity_check', now)).toEqual({ ok: false, reason: 'not_found' })
    }
    expect(checkLink({ ...issued.record, tokenHash: undefined as unknown as string }, issued.token, 'identity_check', now).ok).toBe(false)
    expect(JSON.stringify(issued.record)).not.toContain(issued.token)
  })

  it('fixed window: counts per window and resets on the boundary', () => {
    let time = 0
    const limiter = createFixedWindowRateLimiter({ limit: 2, windowMs: 1000, now: () => time })
    time = 998
    expect(limiter.hit('k').allowed).toBe(true)
    time = 999
    expect(limiter.hit('k')).toMatchObject({ allowed: true, remaining: 0, resetAt: 1000 })
    expect(limiter.hit('k').allowed).toBe(false)
    time = 1000
    expect(limiter.hit('k').allowed).toBe(true)
  })

  it('sliding window: no double burst across a window edge', () => {
    let time = 999
    const limiter = createSlidingWindowRateLimiter({ limit: 2, windowMs: 1000, now: () => time })
    expect(limiter.hit('k').allowed).toBe(true)
    expect(limiter.hit('k')).toMatchObject({ allowed: true, remaining: 0, resetAt: 1999 })
    time = 1000
    expect(limiter.hit('k').allowed).toBe(false)
    time = 1998
    expect(limiter.hit('k').allowed).toBe(false)
    time = 1999
    expect(limiter.hit('k').allowed).toBe(true)
    expect(limiter.hit('other').allowed).toBe(true)
    /* The clock steps back: the request counted at 1999 stays counted. */
    time = 500
    expect(limiter.hit('k').allowed).toBe(true)
    expect(limiter.hit('k').allowed).toBe(false)
  })

  it('caps the number of keys so made-up keys cannot fill memory', () => {
    let time = 0
    for (const make of [createFixedWindowRateLimiter, createSlidingWindowRateLimiter]) {
      time = 0
      const limiter = make({ limit: 1, windowMs: 1000, now: () => time, maxKeys: 3 })
      for (const key of ['a', 'b', 'c']) expect(limiter.hit(key).allowed).toBe(true)
      expect(limiter.hit('d').allowed).toBe(false)
      expect(limiter.size()).toBe(3)
      time = 1000
      expect(limiter.hit('d').allowed).toBe(true)
      expect(limiter.size()).toBeLessThanOrEqual(3)
    }
  })
})

/* store */

const ORG_A = 'org-a'
const ORG_B = 'org-b'
const DEV = 'org-dev'
const MANAGED = 'org-managed'
const who = (userId: string, orgId: string, role: Caller['role'], orgType: Caller['orgType'] = 'brokerage'): Caller => ({ userId, orgId, role, orgType })
const officerA = who('officer-a', ORG_A, 'officer')
const ownerA = who('owner-a', ORG_A, 'owner')
const adminA = who('admin-a', ORG_A, 'admin')
const agentA = who('agent-a', ORG_A, 'agent')
const viewerA = who('viewer-a', ORG_A, 'viewer')
const officerB = who('officer-b', ORG_B, 'officer')
const agentB = who('agent-b', ORG_B, 'agent')
const devOfficer = who('dev-officer', DEV, 'officer', 'developer')
const managed = who('managed-officer', MANAGED, 'officer', 'managed_service')

const draft: NewStoreRow<ReportRow> = {
  type: 'STR',
  dealId: null,
  partyId: 'party-a',
  status: 'draft',
  triggerRuleId: null,
  dueAt: null,
  holdUntil: null,
  goamlReference: null,
  filedBy: null,
  filedAt: null,
  payload: { narrative: 'Demo narrative' },
}

const party = (id: string, displayName: string) => ({
  id,
  kind: 'individual' as const,
  displayName,
  residenceCountry: null,
  nationalityCountry: null,
  sumsubApplicantId: null,
  riskRating: null,
  status: 'open',
})

async function world(): Promise<Store> {
  const store = await createLocalStore()
  for (const [id, type] of [[ORG_A, 'brokerage'], [ORG_B, 'brokerage'], [DEV, 'developer'], [MANAGED, 'managed_service']] as const) {
    await store.organisations.insert({ id, type, name: `Demo ${id}`, slug: id, tradeLicenceNumber: null, licensingAuthority: null, jurisdictionKind: null, goamlOrgReference: null, branding: {}, sectorPackIds: [], plan: null })
  }
  for (const caller of [officerA, ownerA, adminA, agentA, viewerA, officerB, agentB, devOfficer, managed]) {
    await store.memberships.insert(caller.orgId, { userId: caller.userId, role: caller.role, mfaRequired: true })
  }
  /* Accepted officer approvals naming each brokerage's officer: who decides is core decidersOf (writes pass). */
  for (const caller of [officerA, officerB]) {
    await store.officerApprovals.append(caller.orgId, { userId: caller.userId, kind: 'officer', outsourced: false, moetApprovalReference: 'DEMO-APPROVAL', documentPath: null, approvedAt: '2026-12-01T00:00:00.000Z' })
  }
  await store.parties.insert(ORG_A, party('party-a', 'Demo Buyer A'))
  await store.parties.insert(ORG_B, party('party-b', 'Demo Buyer B'))
  return store
}

describe('review: reports through every method, as every blocked caller', () => {
  it('gives agent, viewer, admin, developer and outsiders nothing, and changes nothing', async () => {
    const store = await world()
    const report = await store.reports.insert(officerA, ORG_A, draft)
    await store.events.append(ORG_A, { subjectType: 'report', subjectId: report.id, kind: 'report.drafted', actor: officerA.userId, summary: 'Draft started', payloadHash, officerOnly: true })
    const impostors = [
      { ...agentA, role: 'officer' as const },
      { ...agentA, role: 'owner' as const },
      { ...agentB, orgId: ORG_A, role: 'officer' as const },
      { ...devOfficer, orgType: 'brokerage' as const, orgId: ORG_A },
      { ...devOfficer, orgType: 'managed_service' as const },
      who('nobody', ORG_A, 'officer'),
    ]
    for (const caller of [agentA, viewerA, adminA, devOfficer, officerB, agentB, managed, ...impostors]) {
      for (const raw of [store, scopeStoreToCaller(store, caller)]) {
        expect(await raw.reports.get(caller, ORG_A, report.id)).toBeNull()
        expect(await raw.reports.list(caller, ORG_A)).toEqual([])
        expect(await raw.reports.list(caller, ORG_A, { id: report.id })).toEqual([])
        expect(await raw.reportFilings.list(caller, ORG_A)).toEqual([])
        await expect(raw.reports.insert(caller, ORG_A, draft)).rejects.toBeInstanceOf(ReportAccessError)
        await expect(raw.reports.update(caller, ORG_A, report.id, { status: 'ready' })).rejects.toBeInstanceOf(ReportAccessError)
        await expect(raw.reports.update(caller, ORG_A, 'missing', { status: 'ready' })).rejects.toBeInstanceOf(ReportAccessError)
        await expect(raw.reportFilings.append(caller, ORG_A, { reportId: report.id, goamlReference: null, filedAt: '2026-12-08T10:00:00.000Z' })).rejects.toBeInstanceOf(ReportAccessError)
        await expect(raw.reportFilings.append(caller, ORG_A, { reportId: 'missing', goamlReference: null, filedAt: '2026-12-08T10:00:00.000Z' })).rejects.toBeInstanceOf(ReportAccessError)
        const seen = await raw.events.list(caller, ORG_A)
        expect(JSON.stringify(seen)).not.toMatch(/report|Draft|"seq"|"hash"/)
        expect(await raw.events.list(caller, ORG_A, { officerOnly: true })).toEqual([])
        expect(await raw.events.list(caller, ORG_A, { subjectType: 'report' })).toEqual([])
      }
    }
    expect(await store.reports.list(officerA, ORG_A)).toEqual([report])
    expect(await store.reportFilings.list(officerA, ORG_A)).toEqual([])
  })

  it('a scoped store ignores a borrowed caller argument', async () => {
    const store = await world()
    const report = await store.reports.insert(officerA, ORG_A, draft)
    const asAgent = scopeStoreToCaller(store, agentA)
    expect(await asAgent.reports.get(officerA, ORG_A, report.id)).toBeNull()
    expect(await asAgent.reports.list(officerA, ORG_A)).toEqual([])
    await expect(asAgent.decisions.append(officerA, ORG_A, { subjectType: 'party', subjectId: 'party-a', decision: 'proceed', reason: 'ok' })).rejects.toBeInstanceOf(DecisionRefusedError)
    expect(JSON.stringify(await asAgent.events.list(officerA, ORG_A))).not.toContain('seq')
  })

  it('files a report only through an officer recording a filing', async () => {
    const store = await world()
    const report = await store.reports.insert(officerA, ORG_A, draft)
    await expect(store.reports.insert(officerA, ORG_A, { ...draft, status: 'filed' })).rejects.toBeInstanceOf(ReportFiledError)
    await expect(store.reports.update(officerA, ORG_A, report.id, { status: 'filed' })).rejects.toBeInstanceOf(ReportFiledError)
    await expect(store.reports.update(ownerA, ORG_A, report.id, { filedBy: 'owner-a', filedAt: '2026-12-08T10:00:00.000Z' })).rejects.toBeInstanceOf(ReportFiledError)
    await expect(store.reportFilings.append(ownerA, ORG_A, { reportId: report.id, goamlReference: 'DEMO-REF', filedAt: '2026-12-08T10:00:00.000Z' })).rejects.toBeInstanceOf(ReportFiledError)
    expect((await store.reports.get(officerA, ORG_A, report.id))?.status).toBe('draft')
    const filing = await store.reportFilings.append(officerA, ORG_A, { reportId: report.id, goamlReference: 'DEMO-REF', filedAt: '2026-12-08T10:00:00.000Z', filedBy: 'someone-else' } as never)
    expect(filing.filedBy).toBe(officerA.userId)
    /* filed_at is the store's clock at the filing, never the time sent (parity pass, as the database's app.stamp_filed_at). */
    expect(await store.reports.get(ownerA, ORG_A, report.id)).toMatchObject({ status: 'filed', filedBy: officerA.userId, goamlReference: 'DEMO-REF', filedAt: filing.filedAt })
    expect(filing.filedAt).toBe(filing.createdAt)
    await expect(store.reports.update(officerA, ORG_A, report.id, { payload: {} })).rejects.toBeInstanceOf(ReportFiledError)
  })
})

describe('review: decisions', () => {
  const proceed = { subjectType: 'party' as const, subjectId: 'party-a', decision: 'proceed' as const, reason: 'Checks complete' }

  it('refuses everyone who is not an officer of that organisation', async () => {
    const store = await world()
    const impostors = [{ ...agentA, role: 'officer' as const }, { ...officerB, orgId: ORG_A }, { ...devOfficer, orgId: ORG_A }, who('nobody', ORG_A, 'deputy_officer')]
    for (const caller of [ownerA, adminA, agentA, viewerA, officerB, devOfficer, managed, ...impostors]) {
      await expect(store.decisions.append(caller, ORG_A, proceed)).rejects.toBeInstanceOf(DecisionRefusedError)
      await expect(scopeStoreToCaller(store, caller).decisions.append(caller, ORG_A, proceed)).rejects.toBeInstanceOf(DecisionRefusedError)
    }
    expect(await store.decisions.list(ORG_A)).toEqual([])
  })

  it('refuses a developer officer deciding in the developer organisation, an unknown decision and a subject of another organisation', async () => {
    const store = await world()
    await store.parties.insert(DEV, party('party-dev', 'Demo Dev Party'))
    await expect(store.decisions.append(devOfficer, DEV, { ...proceed, subjectId: 'party-dev' })).rejects.toBeInstanceOf(DecisionRefusedError)
    await expect(store.decisions.append(officerA, ORG_A, { ...proceed, decision: 'approve' as never })).rejects.toBeInstanceOf(DecisionRefusedError)
    await expect(store.decisions.append(officerA, ORG_A, { ...proceed, subjectId: 'party-b' })).rejects.toBeInstanceOf(DecisionRefusedError)
    await expect(store.decisions.append(officerA, ORG_A, { ...proceed, subjectType: 'constructor' as never })).rejects.toBeInstanceOf(DecisionRefusedError)
    expect((await store.decisions.append(officerA, ORG_A, proceed)).officerUserId).toBe(officerA.userId)
  })

  it('a role taken away in the store stops the next decision', async () => {
    const store = await world()
    const [membership] = await store.memberships.list(ORG_A, { userId: officerA.userId })
    await store.memberships.update(ORG_A, membership?.id ?? '', { role: 'agent' })
    await expect(store.decisions.append(officerA, ORG_A, proceed)).rejects.toBeInstanceOf(DecisionRefusedError)
    expect(await store.reports.list(officerA, ORG_A)).toEqual([])
  })
})

describe('review: append-only rows cannot be changed through a reference', () => {
  it('copies rows on the way in and on the way out, in every append-only collection', async () => {
    const store = await world()
    const given = { ...party('party-x', 'Demo X') }
    await store.parties.insert(ORG_A, given)
    given.displayName = 'Changed after insert'
    expect((await store.parties.get(ORG_A, 'party-x'))?.displayName).toBe('Demo X')

    const factors = [{ weight: 1, reason: 'Demo reason', evidenceEventId: null }]
    const risk = await store.riskAssessments.append(ORG_A, { subjectType: 'party', subjectId: 'party-a', score: 1, rating: 'low', factors, engineVersion: '1', packVersion: '1' })
    factors[0]!.weight = 99
    risk.factors[0]!.weight = 50
    risk.rating = 'high'
    const listed = await store.riskAssessments.list(ORG_A)
    listed[0]!.factors.push({ weight: 7, reason: 'x', evidenceEventId: null })
    expect(await store.riskAssessments.get(ORG_A, risk.id)).toMatchObject({ rating: 'low', factors: [{ weight: 1 }] })

    const decision = await store.decisions.append(officerA, ORG_A, { subjectType: 'party', subjectId: 'party-a', decision: 'decline', reason: 'Demo reason' })
    decision.decision = 'proceed'
    decision.officerUserId = 'someone-else'
    expect((await store.decisions.list(ORG_A))[0]).toMatchObject({ decision: 'decline', officerUserId: officerA.userId })

    const report = await store.reports.insert(officerA, ORG_A, draft)
    const filing = await store.reportFilings.append(officerA, ORG_A, { reportId: report.id, goamlReference: 'DEMO-REF', filedAt: '2026-12-08T10:00:00.000Z' })
    filing.goamlReference = 'CHANGED'
    expect((await store.reportFilings.list(officerA, ORG_A))[0]?.goamlReference).toBe('DEMO-REF')

    const event = await store.events.append(ORG_A, { subjectType: 'party', subjectId: 'party-a', kind: 'note.added', actor: 'u', summary: 'Note added', payloadHash, officerOnly: false })
    expect(Object.isFrozen(event)).toBe(true)
    expect(() => {
      ;(event as { summary: string }).summary = 'Edited'
    }).toThrow()
    const events = await store.events.list(officerA, ORG_A)
    ;(events[0] as { summary: string }).summary = 'Edited'
    ;(events[0] as { officerOnly: boolean }).officerOnly = true
    expect((await store.events.list(officerA, ORG_A))[0]).toMatchObject({ summary: 'Note added', officerOnly: false })
    expect((await store.events.verify(ORG_A)).ok).toBe(true)

    const log = await store.accessLog.append(ORG_A, { fileId: 'f', viewerUserId: 'u', viewerOrgId: ORG_A, at: '2026-12-08T10:00:00.000Z' })
    log.viewerUserId = 'other'
    expect((await store.accessLog.get(ORG_A, log.id))?.viewerUserId).toBe('u')
    for (const name of ['decisions', 'reportFilings', 'events', 'files', 'shares', 'accessLog', 'matchDecisions', 'riskAssessments', 'officerApprovals'] as const) {
      const collection = store[name] as unknown as Record<string, unknown>
      for (const method of ['update', 'remove', 'delete', 'insert', 'set', 'clear']) expect(collection[method], `${name}.${method}`).toBeUndefined()
    }
  })

  it('does not let a row move organisation or take a chosen creation time', async () => {
    const store = await world()
    const row = await store.parties.insert(ORG_A, { ...party('party-y', 'Demo Y'), orgId: ORG_B, createdAt: '2000-01-01T00:00:00.000Z' } as never)
    expect(row.orgId).toBe(ORG_A)
    expect(row.createdAt).not.toBe('2000-01-01T00:00:00.000Z')
    const patched = await store.parties.update(ORG_A, 'party-y', { orgId: ORG_B, id: 'other', displayName: undefined, status: 'closed' } as never)
    expect(patched).toMatchObject({ id: 'party-y', orgId: ORG_A, displayName: 'Demo Y', status: 'closed' })
    expect(await store.parties.get(ORG_B, 'party-y')).toBeNull()
  })
})

describe('review: one organisation reading another', () => {
  it('a scoped store shows another organisation as empty and refuses writes to it', async () => {
    const store = await world()
    /* The bare store reads whatever it is asked for, which is why callers are given a scoped one. */
    expect(await store.parties.list(ORG_B)).toHaveLength(1)
    for (const caller of [agentA, officerA, ownerA, adminA, viewerA, devOfficer, who('nobody', ORG_B, 'owner'), { ...agentA, orgType: 'managed_service' as const }]) {
      const scoped = scopeStoreToCaller(store, caller)
      expect(await scoped.parties.list(ORG_B)).toEqual([])
      expect(await scoped.parties.get(ORG_B, 'party-b')).toBeNull()
      expect(await scoped.memberships.list(ORG_B)).toEqual([])
      expect(await scoped.decisions.list(ORG_B)).toEqual([])
      expect(await scoped.events.list(caller, ORG_B)).toEqual([])
      expect(await scoped.organisations.get(ORG_B)).toBeNull()
      expect((await scoped.organisations.list()).map((org) => org.id)).not.toContain(ORG_B)
      await expect(scoped.parties.insert(ORG_B, party('p2', 'Demo P2'))).rejects.toBeInstanceOf(OrgAccessError)
      await expect(scoped.parties.update(ORG_B, 'party-b', { status: 'closed' })).rejects.toBeInstanceOf(OrgAccessError)
      await expect(scoped.parties.update(ORG_B, 'missing', { status: 'closed' })).rejects.toBeInstanceOf(OrgAccessError)
      await expect(scoped.parties.remove(ORG_B, 'party-b')).rejects.toBeInstanceOf(OrgAccessError)
      await expect(scoped.events.append(ORG_B, { subjectType: 'party', subjectId: 'party-b', kind: 'note.added', actor: 'u', summary: 'Note', payloadHash, officerOnly: false })).rejects.toBeInstanceOf(OrgAccessError)
      await expect(scoped.events.verify(ORG_B)).rejects.toBeInstanceOf(OrgAccessError)
    }
    expect((await store.parties.get(ORG_B, 'party-b'))?.status).toBe('open')
    expect(await scopeStoreToCaller(store, agentA).parties.list(ORG_A)).toHaveLength(1)
  })

  it('keeps viewers read-only and role changes with owners and admins', async () => {
    const store = await world()
    await expect(scopeStoreToCaller(store, viewerA).parties.insert(ORG_A, party('p3', 'Demo P3'))).rejects.toBeInstanceOf(OrgAccessError)
    expect(await scopeStoreToCaller(store, viewerA).parties.list(ORG_A)).toHaveLength(1)
    const asAgent = scopeStoreToCaller(store, agentA)
    const [own] = await store.memberships.list(ORG_A, { userId: agentA.userId })
    await expect(asAgent.memberships.update(ORG_A, own?.id ?? '', { role: 'officer' })).rejects.toBeInstanceOf(OrgAccessError)
    await expect(asAgent.memberships.insert(ORG_A, { userId: agentA.userId, role: 'officer', mfaRequired: true })).rejects.toBeInstanceOf(OrgAccessError)
    await expect(asAgent.organisations.update(ORG_A, { type: 'managed_service' })).rejects.toBeInstanceOf(OrgAccessError)
    await expect(asAgent.matchDecisions.append(ORG_A, { partyId: 'party-a', listEntryReference: 'DEMO-1', screeningId: null, decision: 'false_positive', reason: 'r', decidedBy: 'officer-a', decidedAt: '2026-12-08T10:00:00.000Z', listEntryHash: null })).rejects.toBeInstanceOf(OrgAccessError)
    const call = await scopeStoreToCaller(store, officerA).matchDecisions.append(ORG_A, { partyId: 'party-a', listEntryReference: 'DEMO-1', screeningId: null, decision: 'false_positive', reason: 'r', decidedBy: 'someone-else', decidedAt: '2026-12-08T10:00:00.000Z', listEntryHash: null })
    expect(call.decidedBy).toBe(officerA.userId)
    /*
     * Changed by the review of the team polish pass: an admin no longer inserts
     * an agent directly. People join by invitation (open question 153), as the
     * database's memberships_insert policy has said since
     * 20261210281000_team_invitations_polish.sql. An admin still changes an agent.
     */
    await expect(scopeStoreToCaller(store, adminA).memberships.insert(ORG_A, { userId: 'new-agent', role: 'agent', mfaRequired: false })).rejects.toBeInstanceOf(OrgAccessError)
    expect((await scopeStoreToCaller(store, adminA).memberships.update(ORG_A, own?.id ?? '', { role: 'viewer' })).role).toBe('viewer')
  })

  it('lets a managed officer into an assigned client only, and a developer into a shared file only', async () => {
    const store = await world()
    const asManaged = scopeStoreToCaller(store, managed)
    expect(await asManaged.parties.list(ORG_A)).toEqual([])
    await store.managedAssignments.insert(MANAGED, { clientOrgId: ORG_A, userId: managed.userId, namedAsOfficer: false })
    expect(await asManaged.parties.list(ORG_A)).toHaveLength(1)
    expect(await asManaged.parties.list(ORG_B)).toEqual([])
    await expect(asManaged.memberships.insert(ORG_A, { userId: managed.userId, role: 'owner', mfaRequired: true })).rejects.toBeInstanceOf(OrgAccessError)

    const manifest = buildManifest([{ path: 'summary.json', bytes: bytes('{}') }])
    const file = await store.files.append(officerA, ORG_A, { kind: 'buyer_file', subjectId: 'party-a', manifest, rootHash: manifest.rootHash, storagePath: 'files/demo', retainUntil: null })
    const other = await store.files.append(officerA, ORG_A, { kind: 'buyer_file', subjectId: 'party-a', manifest, rootHash: manifest.rootHash, storagePath: 'files/demo-2', retainUntil: null })
    const asDev = scopeStoreToCaller(store, devOfficer)
    expect(await asDev.files.get(ORG_A, file.id)).toBeNull()
    await expect(asDev.accessLog.append(ORG_A, { fileId: file.id, viewerUserId: 'x', viewerOrgId: 'x', at: '2026-12-08T10:00:00.000Z' })).rejects.toBeInstanceOf(OrgAccessError)
    /* A share names the buyer's consent, an event of the brokerage (the local store keeps the database's share rules since the shares pass). */
    const consent = await store.events.append(ORG_A, { subjectType: 'party', subjectId: 'party-a', kind: 'consent.share_with_developer', actor: 'link:demo-review', summary: 'Demo consent', payloadHash: hashCanonical({ consent: true }), officerOnly: false })
    const share = await store.shares.append(officerA, ORG_A, { fileId: file.id, toOrgId: DEV, consentEventId: consent.hash })
    expect((await asDev.files.get(ORG_A, file.id))?.id).toBe(file.id)
    expect(await asDev.files.get(ORG_A, other.id)).toBeNull()
    expect(await asDev.files.list(ORG_A)).toEqual([])
    expect(await asDev.parties.list(ORG_A)).toEqual([])
    const log = await asDev.accessLog.append(ORG_A, { fileId: file.id, viewerUserId: 'x', viewerOrgId: 'x', at: '2026-12-08T10:00:00.000Z' })
    expect(log).toMatchObject({ viewerUserId: devOfficer.userId, viewerOrgId: DEV })
    expect(await scopeStoreToCaller(store, agentB).files.get(ORG_A, file.id)).toBeNull()

    /* A withdrawn share opens nothing, as in the database (20261209150200_withdrawn_shares.sql): withdrawBuyerFileShare appends this event. */
    await store.events.append(ORG_A, { subjectType: 'share', subjectId: share.id, kind: 'file.share_withdrawn', actor: officerA.userId, summary: 'Sharing of a buyer file withdrawn', payloadHash: '0'.repeat(64), officerOnly: false })
    expect(await asDev.files.get(ORG_A, file.id)).toBeNull()
    await expect(asDev.accessLog.append(ORG_A, { fileId: file.id, viewerUserId: 'x', viewerOrgId: 'x', at: '2026-12-08T10:00:00.000Z' })).rejects.toBeInstanceOf(OrgAccessError)
    expect((await scopeStoreToCaller(store, officerA).files.get(ORG_A, file.id))?.id).toBe(file.id)
  })
})

/* sumsub */

describe('review: Sumsub', () => {
  const secretKey = 'demo-webhook-secret'
  const body = JSON.stringify({ type: 'applicantReviewed', applicantId: 'demo-applicant', reviewStatus: 'completed' })
  const sign = (text: string, key = secretKey, alg = 'sha256') => createHmac(alg, key).update(text).digest('hex')
  const headers = (digest: string, alg = 'HMAC_SHA256_HEX') => ({ 'X-Payload-Digest': digest, 'X-Payload-Digest-Alg': alg })

  it('refuses to check a webhook with no secret, so an empty key can never match', async () => {
    const forged = headers(sign(body, ''))
    expect(() => verifySumsubWebhook({ rawBody: body, headers: forged, secretKey: '' })).toThrow(/secret/)
    await expect(receiveSumsubWebhook({ rawBody: body, headers: forged, secretKey: '', seenStore: createMemorySeenStore() })).rejects.toThrow(/secret/)
  })

  it('refuses algorithm names that are object fields, and near misses of the digest', () => {
    for (const alg of ['constructor', 'toString', '__proto__', 'hasOwnProperty', 'hmac_sha256_hex', 'sha256']) {
      expect(verifySumsubWebhook({ rawBody: body, headers: headers(sign(body), alg), secretKey })).toEqual({ valid: false, reason: 'unsupported_algorithm' })
    }
    const good = sign(body)
    const flipped = (good[0] === 'a' ? 'b' : 'a') + good.slice(1)
    for (const digest of [flipped, good.slice(0, -1), `${good}0`, sign(`${body} `), sign(body, 'other')]) {
      expect(verifySumsubWebhook({ rawBody: body, headers: headers(digest), secretKey })).toEqual({ valid: false, reason: 'digest_mismatch' })
    }
    expect(verifySumsubWebhook({ rawBody: new TextEncoder().encode(body), headers: headers(good), secretKey }).valid).toBe(true)
  })

  it('remembers nothing for a forged webhook and drops a replay of a real one', async () => {
    const seenStore = createMemorySeenStore()
    expect((await receiveSumsubWebhook({ rawBody: body, headers: headers(sign(body, 'wrong')), secretKey, seenStore })).status).toBe('rejected')
    expect(seenStore.size()).toBe(0)
    expect((await receiveSumsubWebhook({ rawBody: body, headers: headers(sign(body)), secretKey, seenStore })).status).toBe('accepted')
    expect((await receiveSumsubWebhook({ rawBody: body, headers: headers(sign(body)), secretKey, seenStore })).status).toBe('duplicate')
  })

  it('keeps secrets and Sumsub error descriptions out of error text and logged fields', async () => {
    const appToken = 'demo-app-token-value'
    const apiSecret = 'demo-api-secret-value'
    const description = 'Applicant with email demo.person@example.test already exists'
    const client = createSumsubClient({
      appToken,
      secretKey: apiSecret,
      now: () => 1_800_000_000_000,
      fetch: async () => ({ ok: false, status: 409, text: async () => JSON.stringify({ description, code: 409, correlationId: 'corr-1\nline', errorCode: 4100, errorName: 'x'.repeat(500) }) }),
    })
    const error = (await client.createApplicant({ levelName: 'demo-level', externalUserId: 'party-1', email: 'demo.person@example.test' }).catch((e: unknown) => e)) as SumsubApiError
    expect(error).toBeInstanceOf(SumsubApiError)
    expect(error.description).toBe(description)
    const logged = `${error.message}\n${String(error.stack)}\n${JSON.stringify(error)}\n${JSON.stringify({ ...error })}\n${Object.keys(error).join(',')}`
    for (const secret of [appToken, apiSecret, description, 'example.test']) expect(logged).not.toContain(secret)
    expect(error.message.length).toBeLessThan(400)
    expect(error.message).not.toContain('\n')
  })

  it('signs exactly ts + method + path with query + body and sends the documented headers', async () => {
    const calls: Array<{ url: string; init: { method: string; headers: Record<string, string>; body?: string } }> = []
    const client = createSumsubClient({
      appToken: 'demo-app-token',
      secretKey: 'demo-secret',
      now: () => 1_607_551_635_999,
      fetch: async (url, init) => {
        calls.push({ url, init })
        return { ok: true, status: 200, text: async () => JSON.stringify({ url: 'https://example.test/link', token: 't', id: 'a', reviewStatus: 'init' }) }
      },
    })
    await client.generateWebSdkLink({ levelName: 'demo level', ttlInSecs: 1800, userId: 'party-1', lang: 'ar' })
    await client.getApplicantReviewStatus('abc/../def?x=1')
    const [post, get] = calls as [(typeof calls)[number], (typeof calls)[number]]
    expect(post.url).toBe('https://api.sumsub.com/resources/sdkIntegrations/levels/-/websdkLink?lang=ar')
    expect(post.init.headers['X-App-Access-Ts']).toBe('1607551635')
    expect(post.init.headers['X-App-Token']).toBe('demo-app-token')
    const expected = createHmac('sha256', 'demo-secret').update(`1607551635POST/resources/sdkIntegrations/levels/-/websdkLink?lang=ar${post.init.body ?? ''}`).digest('hex')
    expect(post.init.headers['X-App-Access-Sig']).toBe(expected)
    expect(get.url).toBe('https://api.sumsub.com/resources/applicants/abc%2F..%2Fdef%3Fx%3D1/status')
    expect(get.init.body).toBeUndefined()
    expect(get.init.headers['X-App-Access-Sig']).toBe(createHmac('sha256', 'demo-secret').update('1607551635GET/resources/applicants/abc%2F..%2Fdef%3Fx%3D1/status').digest('hex'))
    await expect(client.generateAccessToken({ userId: 'u', levelName: 'l', ttlInSecs: -5 })).rejects.toThrow(/ttlInSecs/)
    expect(calls).toHaveLength(2)
  })
})
