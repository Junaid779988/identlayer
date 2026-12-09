import type { SectorPackId } from '@identlayer/core'
import type { Sector } from '@identlayer/ui'

/** Message keys cannot hold a dot, so `ae.real_estate` is looked up as `ae_real_estate`. */
export type SectorMessageKey = { [Id in SectorPackId]: Id extends `${infer A}.${infer B}` ? `${A}_${B}` : Id }[SectorPackId]
export const sectorKey = (id: SectorPackId) => id.replace('.', '_') as SectorMessageKey

/** A pack names its colour family. Anything unexpected falls back to cobalt, the colour of a file with no sector. */
export function sectorColour(token: string): Sector {
  return token === 'lagoon' || token === 'saffron' || token === 'iris' || token === 'rose' ? token : 'cobalt'
}
