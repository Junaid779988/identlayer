/**
 * Which stored row is the latest (ratings pass, 11 December 2026).
 *
 * Every reader of "the newest rating" (the officer queue, the party, customer,
 * supplier and engagement pages, the deal facts, the inspection pack) asks
 * this one helper, so a tie of two rows written in the same millisecond can
 * never pick one row on one page and the other row on the next.
 *
 * The order is `createdAt`, and on a tie the row the store lists last. That is
 * the order rows were appended in, the same order the database itself uses:
 *  - the Postgres store lists every table by `created_at` and then by its
 *    append order (`risk_assessments.append_seq`, packages/db/src/tables.ts
 *    `appendOrder`; else `id`, packages/db/src/postgres-store.ts);
 *  - the party rating guard reads the latest assessment by
 *    `created_at desc, append_seq desc`
 *    (supabase/migrations/20261209110000_append_order.sql, section 4), which
 *    says why the random id must not break the tie: `created_at` is the start
 *    of the writing transaction, so two rows can share it, and an id tie-break
 *    "could put an earlier check after a later one";
 *  - the local store keeps rows in the order they were added.
 * So the rows must be given as the store listed them (or filtered from that
 * list, which keeps the order). Nothing here sorts by id.
 */

/** The latest row: the greatest `createdAt`, and among equal ones the one listed last. Undefined for no rows. */
export function latestOf<T extends { createdAt: string }>(rows: readonly T[]): T | undefined {
  let latest: T | undefined
  for (const row of rows) {
    if (latest === undefined || row.createdAt >= latest.createdAt) latest = row
  }
  return latest
}

/**
 * The rows newest first, in the same order latestOf reads: by `createdAt`
 * descending, and among equal ones the one listed last first. So
 * `newestFirstOf(rows)[0] === latestOf(rows)` always.
 */
export function newestFirstOf<T extends { createdAt: string }>(rows: readonly T[]): T[] {
  return rows
    .map((row, index) => ({ row, index }))
    .sort((a, b) => (a.row.createdAt < b.row.createdAt ? 1 : a.row.createdAt > b.row.createdAt ? -1 : b.index - a.index))
    .map((item) => item.row)
}

/**
 * Rows read from more than one list (stale pass, 11 December 2026). Append
 * order only holds within one store list: two rows from two lists (two
 * tables, two subjects' lists, two organisations) that share a `createdAt`
 * have no append order between them, so latestOf alone would pick whichever
 * list the caller happened to read last. Each list is given with a stable
 * source key (a table name, a subject id; never a position in a loop), and
 * the order is:
 *  1. `createdAt`, newest first;
 *  2. across sources, the greater source key first;
 *  3. within one source, the row its list holds last first (append order, as
 *     latestOf reads it, so one source alone gives latestOf's answer);
 *  4. the greater `id` first, for rows of two sources given the same key:
 *     their lists say nothing about each other, so the rows of a key given
 *     more than once are ordered by id alone (never part by position, part
 *     by id, which could order three rows in a circle).
 * The same rows give the same order whatever order the sources are given in.
 * The source key is ours, not a time: it says nothing about which row was
 * written first, only that the answer never changes between two reads.
 */
export interface RowSource<T> {
  key: string
  rows: readonly T[]
}

export function newestFirstAcross<T extends { createdAt: string; id: string }>(sources: readonly RowSource<T>[]): T[] {
  const given = new Map<string, number>()
  for (const source of sources) given.set(source.key, (given.get(source.key) ?? 0) + 1)
  const tagged = sources.flatMap((source) => source.rows.map((row, index) => ({ row, index, key: source.key, byId: (given.get(source.key) ?? 0) > 1 })))
  return tagged
    .sort((a, b) => {
      if (a.row.createdAt !== b.row.createdAt) return a.row.createdAt < b.row.createdAt ? 1 : -1
      if (a.key !== b.key) return a.key < b.key ? 1 : -1
      if (!a.byId && a.index !== b.index) return b.index - a.index
      if (a.row.id !== b.row.id) return a.row.id < b.row.id ? 1 : -1
      return 0
    })
    .map((item) => item.row)
}

/** The latest row across several lists: `newestFirstAcross(sources)[0]`. Undefined for no rows. */
export function latestAcross<T extends { createdAt: string; id: string }>(sources: readonly RowSource<T>[]): T | undefined {
  return newestFirstAcross(sources)[0]
}
