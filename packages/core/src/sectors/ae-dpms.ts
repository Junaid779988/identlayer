// ae.dpms: dealers in precious metals and stones supervised by the Ministry of
// Economy and Tourism. Not built yet: status is 'not_built' and every rule
// list is empty, so the engine refuses to run it (assertBuilt).
//
// For the builder of this pack:
// - Rows to read first, in docs/REGULATORY_MAP.md: Part B (law and Executive
//   Regulations, ER-016 is the scope rule), Part C (sanctions), Part F (the
//   DPMS red flag rows of the STR/SAR guidance) and Part H (DP rows: the 2026
//   guidance, Circular 8 of 2021 on the DPMSR, Circular 2 of 2023; GS rows:
//   responsible gold sourcing).
// - Cite a row by its id through row('DP-031'), then run
//   node scripts/regulatory/sync-pack-rows.mjs. It copies the row into
//   rows/ae-dpms.rows.ts. Never type a quote by hand.
// - Cite the law or the Executive Regulations as `source` wherever they state
//   the rule, and put guidance rows in `supportingSources`.
// - The report type code 'DPMSR' and the trigger condition
//   'payment_total_at_least' exist in types.ts for this pack. The engine does
//   not evaluate that condition yet: add the case to evaluateTriggers().
// - `scope` takes the AED 55,000 rule of Article 3(3) (ER-016).
// - No source read gives a DPMSR deadline: keep `deadline: null` and a gap.
// - This is the only sector file you need to edit. Shared files (types.ts,
//   guidance-rows.ts, index.ts) already know this pack.

import { GUIDANCE_DOCUMENTS } from './guidance-rows'
import { row } from './rows/ae-dpms.rows'
import type { SectorPack } from './types'

/** Dealers in precious metals and stones. Phase 3. */
export const aeDpms: SectorPack = {
  id: 'ae.dpms',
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
  colourToken: 'saffron',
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
