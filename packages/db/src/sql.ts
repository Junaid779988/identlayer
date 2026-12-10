/**
 * The smallest database client the Postgres store needs: run some statements
 * in one transaction. Two implementations: postgres.js against a real
 * database (./driver.ts) and PGlite in tests (./testing/pglite.ts).
 *
 * Every parameter is sent as text (or null) and every statement casts it on
 * the server, so the two drivers cannot disagree about types. Every column is
 * read back as text for the same reason (./tables.ts decodes it).
 */

import { AsyncLocalStorage } from 'node:async_hooks'

export type SqlParam = string | null

export interface SqlTx {
  query(text: string, params?: readonly SqlParam[]): Promise<Array<Record<string, unknown>>>
  /**
   * Runs `fn` in a savepoint: a failure inside is rolled back to it and
   * thrown, and the transaction goes on. A driver that tracks failed
   * statements itself (postgres.js fails the whole transaction on any failed
   * query, caught or not) provides it; otherwise plain SAVEPOINT statements
   * are used.
   */
  savepoint?<T>(fn: (tx: SqlTx) => Promise<T>): Promise<T>
}

export interface SqlClient {
  /** Runs `fn` in one transaction. Settings made with `set_config(..., true)` end with it. */
  transaction<T>(fn: (tx: SqlTx) => Promise<T>): Promise<T>
  /** Closes the connection or the in-process database. */
  close(): Promise<void>
  /**
   * Runs `fn` with every `transaction` on this client inside one database
   * transaction (see withAmbientTransactions). Present on both drivers.
   */
  atomically?<T>(fn: () => Promise<T>): Promise<T>
}

/**
 * Runs `fn` so that every statement any store on `client` makes during it
 * joins one database transaction: all of it commits, or none of it does. A
 * client without the capability runs `fn` as it is.
 */
export function atomically<T>(client: SqlClient, fn: () => Promise<T>): Promise<T> {
  return client.atomically === undefined ? fn() : client.atomically(fn)
}

interface Ambient {
  tx: SqlTx
  /** Calls started together inside run one after another on the one connection. */
  queue: Promise<unknown>
  savepoints: number
}

/**
 * Gives a client `atomically`. The store runs each statement in its own
 * transaction (`client.transaction`). Inside `atomically(fn)` those calls join
 * the one open transaction instead, each in a savepoint of its own: a
 * statement that fails is taken back to its savepoint, so a caller that
 * catches the failure carries on as it would have outside, and the whole
 * transaction still commits or rolls back as one. The role and claims a call
 * sets with `set_config(..., true)` last to the next call, which sets its own.
 *
 * The transaction is found through AsyncLocalStorage, so stores wrapped in
 * any number of scoping layers join it without knowing. Nested `atomically`
 * calls join the outer one.
 */
export function withAmbientTransactions(client: SqlClient): SqlClient {
  const ambient = new AsyncLocalStorage<{ state: Ambient; inside: boolean }>()
  return {
    transaction<T>(fn: (tx: SqlTx) => Promise<T>): Promise<T> {
      const current = ambient.getStore()
      if (current === undefined) return client.transaction(fn)
      const { state } = current
      /* Already inside a call's savepoint (a call made from within another): run on the same transaction. */
      if (current.inside) return fn(state.tx)
      const run = async (): Promise<T> => {
        const inside = (tx: SqlTx) => ambient.run({ state: { ...state, tx }, inside: true }, () => fn(tx))
        if (state.tx.savepoint !== undefined) return state.tx.savepoint(inside)
        state.savepoints += 1
        const name = `il_step_${state.savepoints}`
        await state.tx.query(`savepoint ${name}`)
        try {
          const result = await inside(state.tx)
          await state.tx.query(`release savepoint ${name}`)
          return result
        } catch (error) {
          await state.tx.query(`rollback to savepoint ${name}`).catch(() => undefined)
          throw error
        }
      }
      const next = state.queue.then(run, run)
      state.queue = next.catch(() => undefined)
      return next
    },
    atomically<T>(fn: () => Promise<T>): Promise<T> {
      if (ambient.getStore() !== undefined) return fn()
      return client.transaction((tx) => ambient.run({ state: { tx, queue: Promise.resolve(), savepoints: 0 }, inside: false }, fn))
    },
    close: () => client.close(),
  }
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
