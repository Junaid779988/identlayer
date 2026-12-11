import { aeRealEstate } from './ae-real-estate'
import { aeAuditors } from './ae-auditors'
import { aeCsp } from './ae-csp'
import { aeDpms } from './ae-dpms'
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
export { aeAuditors } from './ae-auditors'
export { aeCsp } from './ae-csp'
export {
  AE_DPMS_BENEFICIAL_OWNER_THRESHOLD_PERCENT,
  AE_DPMS_DATA_DISCLOSURE_NOTICE,
  AE_DPMS_DEFAULT_WEIGHTS,
  AE_DPMS_RISK_METHODOLOGY_APPROVAL_SOURCE,
  AE_DPMS_RISK_METHODOLOGY_SECTOR_SOURCE,
  AE_DPMS_RULE_CONTEXT,
  AE_DPMS_SUPPLY_CHAIN,
  aeDpms,
  DPMSR_THRESHOLD_AED,
  listAeDpmsExtraSources,
} from './ae-dpms'
export type { AeDpmsRiskFactorId, AeDpmsSupplyChain, DpmsPartyContext, DpmsSourcedItem, DpmsSupplierRiskFactorGroup } from './ae-dpms'
export {
  AE_HIGH_RISK_COUNTRIES,
  AE_HIGH_RISK_COUNTRIES_CIRCULAR,
  AE_HIGH_RISK_COUNTRIES_LIMITS,
  AE_HIGH_RISK_COUNTRIES_LIMIT_SOURCES,
  aeHighRiskCountryList,
} from './data/ae-high-risk-countries'
export type { HighRiskCountry, HighRiskCountryCategory } from './data/ae-high-risk-countries'
export { GUIDANCE_DOCUMENTS, GUIDANCE_ROWS, guidance, rowLookup, sourceFromRow } from './guidance-rows'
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
