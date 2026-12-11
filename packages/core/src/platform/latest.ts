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
