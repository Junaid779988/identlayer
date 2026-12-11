/**
 * A store whose caller-taking report and event methods record the caller the
 * system hands them, for tests that hold who the system reads and writes as
 * (writer pass, 11 December 2026: never the owner for a report write).
 */
import type { Caller, Store } from '@identlayer/core'

/** Every caller the system hands the store for a report or an event read, by method. */
export interface Seen {
  method: string
  caller: Caller
}

/** The store with its caller-taking report and event methods watched. Nothing else changes. */
export function watched(store: Store, seen: Seen[]): Store {
  const wrap = <T extends object>(name: string, target: T, methods: readonly string[]): T =>
    new Proxy(target, {
      get(object, key, receiver) {
        const value: unknown = Reflect.get(object, key, receiver)
        if (typeof value !== 'function') return value
        if (!methods.includes(String(key))) return (value as (...args: unknown[]) => unknown).bind(object)
        return (caller: Caller, ...rest: unknown[]) => {
          seen.push({ method: `${name}.${String(key)}`, caller })
          return (value as (...args: unknown[]) => unknown).call(object, caller, ...rest)
        }
      },
    })
  return { ...store, reports: wrap('reports', store.reports, ['get', 'list', 'insert', 'update']), events: wrap('events', store.events, ['list']) }
}
