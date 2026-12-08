// Typed stubs for the later packs. They prove the SectorPack interface against
// more than one sector. They hold no rules: each pack is filled only after its
// own sources are read. The supervisor line is the one fact already sourced,
// from the row of the DNFBP Guidelines that names every sector MoET supervises.

import { guidance, GUIDANCE_DOCUMENTS } from './guidance-rows'
import type { ColourToken, SectorPack, SectorPackId } from './types'

function stub(id: SectorPackId, colourToken: ColourToken): SectorPack {
  return {
    id,
    status: 'not_built',
    jurisdiction: 'AE',
    supervisor: {
      name: 'Ministry of Economy and Tourism',
      shortName: 'MoET',
      scope: 'Mainland and commercial free zones only.',
      source: guidance('DG-001'),
    },
    version: '0.0.0',
    effectiveDate: null,
    colourToken,
    sources: [GUIDANCE_DOCUMENTS['dnfbp-guidelines']],
    requiredChecks: { individual: [], company: [], legal_arrangement: [] },
    reportTypes: [],
    triggers: [],
    sanctionsRules: [],
    proceedRules: [],
    riskFactors: [],
    redFlags: [],
    retention: null,
    gaps: [],
  }
}

/** Dealers in precious metals and stones. Phase 3. */
export const aeDpms: SectorPack = stub('ae.dpms', 'saffron')

/** Trust and company service providers. Phase 4. */
export const aeCsp: SectorPack = stub('ae.csp', 'iris')

/** Auditors and accountants. Phase 4. */
export const aeAuditors: SectorPack = stub('ae.auditors', 'rose')
