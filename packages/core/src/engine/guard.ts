import type { SectorPack } from '../sectors/types'

/** A pack with no rules cannot answer anything. Failing loudly is safer than saying "nothing is missing". */
export function assertBuilt(pack: SectorPack): void {
  if (pack.status !== 'built') {
    throw new Error(`Sector pack ${pack.id} is not built. It holds no rules, so the engine cannot evaluate it.`)
  }
}
