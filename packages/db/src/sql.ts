/**
 * The smallest database client the Postgres store needs: run some statements
 * in one transaction. Two implementations: postgres.js against a real
 * database (./driver.ts) and PGlite in tests (./testing/pglite.ts).
 *
 * Every parameter is sent as text (or null) and every statement casts it on
 * the server, so the two drivers cannot disagree about types. Every column is
 * read back as text for the same reason (./tables.ts decodes it).
 */

export type SqlParam = string | null

export interface SqlTx {
  query(text: string, params?: readonly SqlParam[]): Promise<Array<Record<string, unknown>>>
}

export interface SqlClient {
  /** Runs `fn` in one transaction. Settings made with `set_config(..., true)` end with it. */
  transaction<T>(fn: (tx: SqlTx) => Promise<T>): Promise<T>
  /** Closes the connection or the in-process database. */
  close(): Promise<void>
}

/** A database error as both drivers report it: a SQLSTATE in `code`. */
export function sqlState(error: unknown): string | null {
  if (typeof error !== 'object' || error === null) return null
  const code = (error as { code?: unknown }).code
  return typeof code === 'string' ? code : null
}

export function constraintName(error: unknown): string | null {
  if (typeof error !== 'object' || error === null) return null
  const name = (error as { constraint?: unknown; constraint_name?: unknown }).constraint ?? (error as { constraint_name?: unknown }).constraint_name
  return typeof name === 'string' ? name : null
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export function isUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID.test(value)
}
