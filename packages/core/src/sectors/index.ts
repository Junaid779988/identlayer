import { aeRealEstate } from './ae-real-estate'
import { aeAuditors, aeCsp, aeDpms } from './stubs'
import type { SectorPack, SectorPackId } from './types'

export * from './types'
export {
  aeRealEstate,
  AE_MANDATORY_SCREENING_LISTS,
  AE_REAL_ESTATE_DEFAULT_WEIGHTS,
  BENEFICIAL_OWNER_THRESHOLD_PERCENT,
  REAR_CASH_THRESHOLD_AED,
  RISK_METHODOLOGY_APPROVAL_SOURCE,
} from './ae-real-estate'
export type { AeRealEstateRiskFactorId } from './ae-real-estate'
export { aeAuditors, aeCsp, aeDpms } from './stubs'
export { GUIDANCE_DOCUMENTS, GUIDANCE_ROWS, guidance } from './guidance-rows'
export type { GuidanceDocumentId, GuidanceRow } from './guidance-rows'

/** Every sector pack, by id. */
export const SECTOR_PACKS: Record<SectorPackId, SectorPack> = {
  'ae.real_estate': aeRealEstate,
  'ae.dpms': aeDpms,
  'ae.csp': aeCsp,
  'ae.auditors': aeAuditors,
}

export const SECTOR_PACK_IDS = Object.keys(SECTOR_PACKS) as SectorPackId[]

export function getSectorPack(id: SectorPackId): SectorPack {
  return SECTOR_PACKS[id]
}

/** Packs with rules in them. A pack that is not built must not be offered to a tenant. */
export function builtSectorPacks(): SectorPack[] {
  return SECTOR_PACK_IDS.map((id) => SECTOR_PACKS[id]).filter((pack) => pack.status === 'built')
}
