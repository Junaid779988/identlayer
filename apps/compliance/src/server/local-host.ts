/**
 * The local store with a clock and an id source that can be pinned. The seed
 * pins both so the same seed clock always gives the same data, then releases
 * them so real use gets the real time and random ids.
 */
import { createLocalStore, type Store } from '@identlayer/core'
import { randomUUID } from 'node:crypto'

export interface LocalHost {
  store: Store
  /** Pin the store's clock, or pass null to use the system clock again. */
  setNow(date: Date | null): void
  /** Pin the id source, or pass null to use random ids again. */
  setIdSource(next: (() => string) | null): void
}

export async function createLocalHost(options: { path?: string } = {}): Promise<LocalHost> {
  let pinnedNow: Date | null = null
  let pinnedIds: (() => string) | null = null
  const store = await createLocalStore({
    ...(options.path !== undefined ? { path: options.path } : {}),
    now: () => (pinnedNow === null ? new Date() : new Date(pinnedNow.getTime())),
    newId: () => (pinnedIds === null ? randomUUID() : pinnedIds()),
  })
  return {
    store,
    setNow(date) {
      pinnedNow = date
    },
    setIdSource(next) {
      pinnedIds = next
    },
  }
}
