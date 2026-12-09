import { SECTOR_PACKS, type SectorPackId } from '@identlayer/core'
import type { Sector } from '@identlayer/ui'

/** Message keys cannot hold a dot, so `ae.real_estate` is looked up as `ae_real_estate`. */
export type SectorMessageKey = { [Id in SectorPackId]: Id extends `${infer A}.${infer B}` ? `${A}_${B}` : Id }[SectorPackId]
export const sectorKey = (id: SectorPackId) => id.replace('.', '_') as SectorMessageKey

/** A pack names its colour family. Anything unexpected falls back to cobalt, the colour of a file with no sector. */
export function sectorColour(token: string): Sector {
  return token === 'lagoon' || token === 'saffron' || token === 'iris' || token === 'rose' ? token : 'cobalt'
}

/**
 * Where a sector stands, as the public site says it. Read from the packs at
 * build time, so a page changes when a pack changes:
 *
 * - `open`: the pack is built and a firm can choose it when it signs up.
 * - `written`: the pack is built (its rules exist and each cites its source),
 *   but sign-up does not offer it yet. The site says "Coming next".
 * - `not_built`: the pack has no rules.
 *
 * Which built packs sign-up offers is decided in onboarding
 * (`BROKERAGE_SECTOR` in src/server/usecases/onboarding.ts). That module
 * reaches the store, so it is not imported into static pages: keep this list
 * equal to what onboarding lets a firm select.
 */
export const OPEN_FOR_SIGN_UP: readonly SectorPackId[] = ['ae.real_estate']

export type SectorStage = 'open' | 'written' | 'not_built'

export function sectorStage(id: SectorPackId): SectorStage {
  if (SECTOR_PACKS[id].status !== 'built') return 'not_built'
  return OPEN_FOR_SIGN_UP.includes(id) ? 'open' : 'written'
}

/** The three sector pages under /sectors/. Real estate has its own page at /real-estate. */
export const SECTOR_SLUGS = {
  'precious-metals-and-stones': 'ae.dpms',
  'corporate-service-providers': 'ae.csp',
  'auditors-and-accountants': 'ae.auditors',
} as const satisfies Record<string, SectorPackId>

export type SectorSlug = keyof typeof SECTOR_SLUGS
