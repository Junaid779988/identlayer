/**
 * Cursor pagination for API lists. Items are ordered newest first by
 * `createdAt`, then by `id`, so the order is total and a page boundary never
 * skips or repeats an item when new ones are added at the top.
 *
 * The cursor is opaque to clients: base64url of the last item's `createdAt`
 * and `id`. It carries no record content.
 */

export const API_PAGE_DEFAULT_LIMIT = 20
export const API_PAGE_MAX_LIMIT = 100

export interface Pageable {
  id: string
  createdAt: string
}

export interface Page<T> {
  data: T[]
  /** Pass as `cursor` to get the next page. Null on the last page. */
  nextCursor: string | null
  hasMore: boolean
}

export class InvalidCursorError extends Error {
  constructor() {
    super('The cursor is not valid')
    this.name = 'InvalidCursorError'
  }
}

export function encodeCursor(item: Pageable): string {
  return Buffer.from(JSON.stringify([item.createdAt, item.id]), 'utf8').toString('base64url')
}

export function decodeCursor(cursor: string): Pageable {
  if (cursor.length === 0 || cursor.length > 512 || !/^[A-Za-z0-9_-]+$/.test(cursor)) throw new InvalidCursorError()
  let parsed: unknown
  try {
    parsed = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'))
  } catch {
    throw new InvalidCursorError()
  }
  if (!Array.isArray(parsed) || parsed.length !== 2 || typeof parsed[0] !== 'string' || typeof parsed[1] !== 'string') throw new InvalidCursorError()
  return { createdAt: parsed[0], id: parsed[1] }
}

/** Newest first; ties broken by id, descending. */
export function compareNewestFirst(a: Pageable, b: Pageable): number {
  if (a.createdAt !== b.createdAt) return a.createdAt < b.createdAt ? 1 : -1
  if (a.id !== b.id) return a.id < b.id ? 1 : -1
  return 0
}

/** Clamp a requested page size to 1..API_PAGE_MAX_LIMIT, with the default when none is given. */
export function pageLimit(requested: number | null | undefined): number {
  if (requested === null || requested === undefined || !Number.isFinite(requested)) return API_PAGE_DEFAULT_LIMIT
  return Math.min(API_PAGE_MAX_LIMIT, Math.max(1, Math.floor(requested)))
}

/** One page of `items`, after the item the cursor names. `items` need not be sorted. */
export function paginate<T extends Pageable>(items: readonly T[], options: { limit?: number | null; cursor?: string | null }): Page<T> {
  const limit = pageLimit(options.limit)
  const sorted = [...items].sort(compareNewestFirst)
  let start = 0
  if (options.cursor !== null && options.cursor !== undefined && options.cursor !== '') {
    const after = decodeCursor(options.cursor)
    start = sorted.findIndex((item) => compareNewestFirst(item, after) > 0)
    if (start === -1) start = sorted.length
  }
  const data = sorted.slice(start, start + limit)
  const hasMore = start + limit < sorted.length
  const last = data[data.length - 1]
  return { data, hasMore, nextCursor: hasMore && last !== undefined ? encodeCursor(last) : null }
}
