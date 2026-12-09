import { describe, expect, it } from 'vitest'
import { aeAuditors, aeCsp, aeDpms, aeRealEstate } from './index'

/**
 * Risk factors whose presence shows that a report, a sanctions match or a
 * suspicion is being weighed must never be shown to agents, buyers, sellers or
 * developers. Disclosing that is tipping off (Federal Decree-Law No. 10 of
 * 2025, Art. 29(1)).
 */
const OFFICER_ONLY_KINDS = ['partial_sanctions_match', 'red_flags_recorded', 'suspicion_reported']

describe('officer-only risk factors in every pack', () => {
  for (const pack of [aeRealEstate, aeDpms, aeCsp, aeAuditors]) {
    it(`${pack.id} keeps match, red flag and suspicion factors officer only`, () => {
      const sensitive = pack.riskFactors.filter((factor) => OFFICER_ONLY_KINDS.includes(factor.condition.kind))
      expect(sensitive.length).toBeGreaterThan(0)
      for (const factor of sensitive) expect({ id: factor.id, visibility: factor.visibility }).toEqual({ id: factor.id, visibility: 'officer_only' })
    })
  }
})
