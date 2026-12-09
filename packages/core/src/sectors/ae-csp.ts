// ae.csp: trust and company service providers supervised by the Ministry of
// Economy and Tourism. Not built yet: status is 'not_built' and every rule
// list is empty, so the engine refuses to run it (assertBuilt).
//
// For the builder of this pack:
// - Rows to read first, in docs/REGULATORY_MAP.md: Part B (law and Executive
//   Regulations, ER-019 is the scope rule and Article 10 the ownership
//   rules), Part C (sanctions), Part F (the TCSP red flag rows of the STR/SAR
//   guidance) and Part I (TC rows: the 2026 supplemental guidance).
// - Cite a row by its id through row('TC-038'), then run
//   node scripts/regulatory/sync-pack-rows.mjs. It copies the row into
//   rows/ae-csp.rows.ts. Never type a quote by hand.
// - Cite the law or the Executive Regulations as `source` wherever they state
//   the rule, and put guidance rows in `supportingSources`.
// - `scope` takes the five activities of Article 3(5) (ER-019), one
//   ScopeActivity each, with no threshold.
// - The guidance names no sector report and no AED amount. Do not add one.
// - This is the only sector file you need to edit. Shared files (types.ts,
//   guidance-rows.ts, index.ts) already know this pack.

import { GUIDANCE_DOCUMENTS } from './guidance-rows'
import { row } from './rows/ae-csp.rows'
import type { SectorPack } from './types'

/** Trust and company service providers. Phase 4. */
export const aeCsp: SectorPack = {
  id: 'ae.csp',
  status: 'not_built',
  jurisdiction: 'AE',
  // The one fact already sourced: the row of the DNFBP Guidelines that names
  // every sector the Ministry supervises.
  supervisor: {
    name: 'Ministry of Economy and Tourism',
    shortName: 'MoET',
    scope: 'Mainland and commercial free zones only.',
    source: row('DG-001'),
  },
  scope: [],
  complianceOfficer: null,
  version: '0.0.0',
  effectiveDate: null,
  colourToken: 'iris',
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
