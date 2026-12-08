/** The list snapshots our own screening runs against. */
import { demoListSnapshot } from '@identlayer/core'
import type { ListsGateway } from './types'

/** Local mode: the synthetic demo list only. Every entry on it is invented. */
export function createDemoListsGateway(): ListsGateway {
  return { snapshots: async () => [demoListSnapshot()] }
}

/**
 * Production: no list at all until an official source and format are
 * confirmed (docs/OPEN_QUESTIONS.md items 7, 12 and 13). An empty answer means
 * "our own check did not run", and runScreening records it that way.
 */
export function createConfirmedListsGateway(): ListsGateway {
  return { snapshots: async () => [] }
}
