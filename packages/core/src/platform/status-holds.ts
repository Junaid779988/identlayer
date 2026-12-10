/**
 * A hold kept off the status column, in the `local` data mode.
 *
 * The database keeps an officer's hold in its own table (public.status_holds,
 * supabase/migrations/20261210200000_hold_kept_from_status.sql) and never
 * stores `on_hold` as a deal's or party's status, so an agent who reads their
 * own deal never learns that compliance holds it (CLAUDE.md rule 3). The local
 * store (./local-store.ts) keeps the same separate record, and
 * scopeStoreToCaller (./scoped-store.ts) applies the same rules for the
 * person it serves:
 *
 *  1. Writing `on_hold` records a hold and leaves the visible status as it
 *     was. When it was an outcome (approved, completed, cleared, declined,
 *     exited) it becomes `with_compliance`, so a held deal never reads as
 *     cleared (app.keep_hold_off_status).
 *  2. Writing any other status ends the hold only when the server or someone
 *     who may decide writes it. Anyone else changes the word they read and
 *     the hold stands.
 *  3. Only someone who may decide, or the server, places a hold. The refusal
 *     does not depend on whether a hold exists.
 *  4. `exited` written by someone who may not decide is refused, as the
 *     database refuses it (IL003), whatever the decisions are.
 *  5. Those who read the organisation's decisions (app.can_read_org) read
 *     `on_hold`; everyone else reads the stored word (app.status_as_seen).
 *     A filter on status works on the word the reader sees.
 *
 * The bare local store is the server's view: it reads `on_hold` and its
 * writes end holds, as the service role does in the database.
 */
import type { DealRow, MutableCollection, PartyRow, ReadableCollection, Store } from './store'

/** One deal or party on hold. Officer-only: read by those who read decisions. */
export interface StatusHoldRow {
  id: string
  orgId: string
  subjectType: 'deal' | 'party'
  subjectId: string
  createdAt: string
}

/** Who writes, for the hold rules: the server, someone who may decide for the organisation, or anyone else. */
export type HoldWriter = 'server' | 'decider' | 'other'

export interface LocalStatusHolds {
  /** Deals and parties as stored: the visible word, never `on_hold`. */
  stored: { parties: ReadableCollection<PartyRow>; deals: ReadableCollection<DealRow> }
  /**
   * Writes under the hold rules for this writer. Rows come back as that
   * writer sees them: `other` gets the stored word.
   */
  writes(writer: HoldWriter): { parties: MutableCollection<PartyRow>; deals: MutableCollection<DealRow> }
  /** The holds of one organisation, for tests and the server. */
  list(orgId: string): Promise<StatusHoldRow[]>
}

/** Thrown when someone who may not decide places a hold, or writes `exited`. Says nothing about whether a hold exists. */
export class HoldRefusedError extends Error {
  constructor() {
    super('Not permitted')
    this.name = 'HoldRefusedError'
  }
}

const HOLDS = new WeakMap<Store, LocalStatusHolds>()

/** The local store's hold record, or null for any other store (the database keeps its own). */
export function localStatusHolds(store: Store): LocalStatusHolds | null {
  return HOLDS.get(store) ?? null
}

/** Used by ./local-store.ts only. */
export function registerLocalStatusHolds(store: Store, holds: LocalStatusHolds): void {
  HOLDS.set(store, holds)
}

/** Stored words a hold replaces with `with_compliance`, so a held record never reads as an outcome. */
export const HELD_OUTCOMES: readonly string[] = ['approved', 'completed', 'cleared', 'declined', 'exited', 'on_hold']
