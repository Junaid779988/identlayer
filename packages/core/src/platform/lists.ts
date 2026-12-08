/**
 * List snapshots for our own screening.
 *
 * This module holds only generic types, the version hash and the acceptance
 * rule. It contains no list address and no parser for any real list: the
 * official sources and formats of the UAE Local Terrorist List, the UN
 * Consolidated List and the country lists are not confirmed
 * (docs/OPEN_QUESTIONS.md items 7, 12 and 13). The only list shipped is the
 * synthetic demo list below.
 */
import { hashCanonical } from './hash'

export interface ListEntry {
  /** The entry's stable reference within its list. Match decisions are keyed on it. */
  ref: string
  kind: 'individual' | 'entity'
  /** Primary names, in any script. */
  names: string[]
  aliases?: string[]
  /** Each `YYYY-MM-DD`, or `YYYY` when only the year is listed. */
  datesOfBirth?: string[]
  /** Country codes as the list gives them. Compared without regard to case. */
  nationalities?: string[]
}

export interface ListSnapshot {
  listId: string
  /** Where the list was fetched from. Null only for the synthetic demo list. */
  sourceUrl: string | null
  /** ISO 8601 UTC time of the download. */
  fetchedAt: string
  /** Sorted by ref. */
  entries: ListEntry[]
  /** SHA-256 over the canonical JSON of the sorted entries. Stored with every screening. */
  versionHash: string
}

export class ListSnapshotError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ListSnapshotError'
  }
}

/** A download with fewer than this share of the previous entry count is refused (brief, section 12). */
export const MIN_ENTRY_RATIO = 0.8

/**
 * True when `nextCount` is under 80% of `previousCount`. Exactly 80% is
 * accepted. Whole-number arithmetic (next * 5 < previous * 4), so the boundary
 * never depends on how a fraction rounds.
 */
export function isBelowMinEntryRatio(previousCount: number, nextCount: number): boolean {
  return nextCount * 5 < previousCount * 4
}

function cleanEntry(entry: ListEntry): ListEntry {
  const clean: ListEntry = { ref: entry.ref, kind: entry.kind, names: [...entry.names] }
  if (entry.aliases !== undefined && entry.aliases.length > 0) clean.aliases = [...entry.aliases]
  if (entry.datesOfBirth !== undefined && entry.datesOfBirth.length > 0) clean.datesOfBirth = [...entry.datesOfBirth]
  if (entry.nationalities !== undefined && entry.nationalities.length > 0) clean.nationalities = [...entry.nationalities]
  return clean
}

function sortEntries(entries: readonly ListEntry[]): ListEntry[] {
  return entries.map(cleanEntry).sort((a, b) => (a.ref < b.ref ? -1 : a.ref > b.ref ? 1 : 0))
}

/** Hash of one entry, so a changed entry can be told from an unchanged one. */
export function hashListEntry(entry: ListEntry): string {
  return hashCanonical(cleanEntry(entry))
}

/** Version hash over the entries, independent of their order. */
export function computeVersionHash(entries: readonly ListEntry[]): string {
  return hashCanonical(sortEntries(entries))
}

export function buildSnapshot(input: {
  listId: string
  sourceUrl: string | null
  fetchedAt: string
  entries: readonly ListEntry[]
}): ListSnapshot {
  if (input.listId.length === 0) throw new ListSnapshotError('A list needs an id')
  if (Number.isNaN(Date.parse(input.fetchedAt))) throw new ListSnapshotError('The fetch time is not a valid date')
  const seen = new Set<string>()
  for (const entry of input.entries) {
    if (entry.ref.length === 0) throw new ListSnapshotError('A list entry has no reference')
    if (seen.has(entry.ref)) throw new ListSnapshotError(`List entry "${entry.ref}" appears twice`)
    seen.add(entry.ref)
    if (entry.names.every((name) => name.trim().length === 0)) {
      throw new ListSnapshotError(`List entry "${entry.ref}" has no name`)
    }
  }
  const entries = sortEntries(input.entries)
  return {
    listId: input.listId,
    sourceUrl: input.sourceUrl,
    fetchedAt: input.fetchedAt,
    entries,
    versionHash: hashCanonical(entries),
  }
}

export type SnapshotDecision =
  | { accepted: true; snapshot: ListSnapshot; changed: boolean }
  | { accepted: false; reason: string; previousCount: number | null; nextCount: number }

/**
 * Decide whether a new download may replace the snapshot in use.
 * Refuses when:
 *  - the download is empty;
 *  - its version hash does not match its entries;
 *  - it is for a different list;
 *  - it has fewer than 80% of the previous entry count, which is what a
 *    truncated or failed download looks like. A real shrink of that size needs
 *    a person to look and accept it by passing `previous` as null.
 * The previous snapshot stays in use whenever the answer is a refusal.
 */
export function acceptSnapshot(previous: ListSnapshot | null, next: ListSnapshot): SnapshotDecision {
  const nextCount = next.entries.length
  const previousCount = previous === null ? null : previous.entries.length
  const refuse = (reason: string): SnapshotDecision => ({ accepted: false, reason, previousCount, nextCount })
  if (nextCount === 0) return refuse('The download has no entries')
  let nextHash: string
  try {
    nextHash = computeVersionHash(next.entries)
  } catch {
    return refuse('The download has an entry that cannot be read')
  }
  if (nextHash !== next.versionHash) return refuse('The version hash does not match the entries')
  if (new Set(next.entries.map((entry) => entry.ref)).size !== nextCount) {
    /* Repeated entries would pad a truncated download back over the 80% line. */
    return refuse('The download lists an entry more than once')
  }
  if (previous === null) return { accepted: true, snapshot: next, changed: true }
  if (previous.listId !== next.listId) return refuse('The download is for a different list')
  if (isBelowMinEntryRatio(previous.entries.length, nextCount)) {
    return refuse(
      `The download has ${nextCount} entries, fewer than 80% of the previous ${previous.entries.length}. The previous list stays in use.`,
    )
  }
  return { accepted: true, snapshot: next, changed: next.versionHash !== previous.versionHash }
}

/**
 * Synthetic demo list. Every entry is invented, every name contains "Demo",
 * and it has no source address because it does not come from anywhere.
 */
export const DEMO_LIST_ID = 'demo-list'

export const DEMO_LIST_ENTRIES: readonly ListEntry[] = [
  {
    ref: 'DEMO-LIST-0001',
    kind: 'individual',
    names: ['Khalid bin Demo Al Rashid'],
    aliases: ['Khaled Demo Alrashid'],
    datesOfBirth: ['1975-03-14'],
    nationalities: ['XXA'],
  },
  {
    ref: 'DEMO-LIST-0002',
    kind: 'individual',
    names: ['Abdul Rahman Demo Karimov'],
    aliases: ['Abd al-Rahman Demo Karimov'],
    datesOfBirth: ['1982'],
    nationalities: ['XXB'],
  },
  {
    ref: 'DEMO-LIST-0003',
    kind: 'individual',
    names: ['Maria Demo Fernández'],
    aliases: ['Maria Demo Fernandez Ortiz'],
    datesOfBirth: ['1990-11-02'],
    nationalities: ['XXC'],
  },
  {
    ref: 'DEMO-LIST-0004',
    kind: 'entity',
    names: ['Demo Horizon Trading LLC'],
    aliases: ['Demo Horizon General Trading'],
  },
  {
    ref: 'DEMO-LIST-0005',
    kind: 'individual',
    names: ['Viktor Demo Petrov'],
    datesOfBirth: ['1968-07-21', '1968-07-12'],
    nationalities: ['XXA', 'XXB'],
  },
  {
    ref: 'DEMO-LIST-0006',
    kind: 'entity',
    names: ['Demo Falcon Holdings Limited'],
  },
]

/** The demo snapshot at a fixed time, so its version hash is stable. */
export function demoListSnapshot(fetchedAt = '2026-12-08T00:00:00.000Z'): ListSnapshot {
  return buildSnapshot({ listId: DEMO_LIST_ID, sourceUrl: null, fetchedAt, entries: DEMO_LIST_ENTRIES })
}
