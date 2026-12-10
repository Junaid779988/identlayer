import { describe, expect, it } from 'vitest'
import { AE_REAL_ESTATE_DEFAULT_WEIGHTS, aeRealEstate } from '../sectors/ae-real-estate'
import type { AeRealEstateRiskFactorId } from '../sectors/ae-real-estate'
import { aeAuditors } from '../sectors/ae-auditors'
import { cleanIndividual, company, DEMO_COUNTRY_LIST, owns, payment, person } from './fixtures'
import { assessRisk, ratingForScore, reasonsVisibleToAll, riskEvidenceOf, RISK_RATING_THRESHOLDS, RISK_SCORE_CAP } from './risk'
import type { RiskSubject } from './risk'
import type { PartyGraph } from './types'

const pack = aeRealEstate
const W = AE_REAL_ESTATE_DEFAULT_WEIGHTS

function subject(overrides: Partial<RiskSubject> = {}): RiskSubject {
  return {
    subjectType: 'deal',
    subjectId: 'deal-1',
    parties: [cleanIndividual()],
    payments: [payment()],
    highRiskCountries: DEMO_COUNTRY_LIST,
    ...overrides,
  }
}

const one = (graphOverrides: Parameters<typeof person>[1]): PartyGraph => ({
  rootId: 'buyer',
  parties: [person('buyer', graphOverrides)],
  links: [],
})

const layered: PartyGraph = {
  rootId: 'top',
  parties: [company('top'), company('mid'), person('p')],
  links: [owns('mid', 'top', 100), owns('p', 'mid', 100)],
}

const nominee: PartyGraph = {
  rootId: 'co',
  parties: [company('co'), person('nom'), person('real')],
  links: [owns('nom', 'co', 100, { id: 'nominee-link', isNominee: true, nomineeForId: 'real' })],
}

/** One minimal subject per factor: it must make that factor apply, and no other. */
const CASES: Record<AeRealEstateRiskFactorId, { input: RiskSubject; evidence: string }> = {
  're.financial_profile_mismatch': {
    input: subject({ observations: [{ code: 'financial_profile_mismatch', evidenceRefs: ['event:1'] }] }),
    evidence: 'event:1',
  },
  're.complex_or_offshore_structure': { input: subject({ parties: [layered] }), evidence: 'party:top' },
  're.pep': { input: subject({ parties: [one({ pep: { category: 'foreign', evidenceRefs: ['event:pep'] } })] }), evidence: 'event:pep' },
  're.pep_domestic_or_former': { input: subject({ parties: [one({ pep: { category: 'domestic' } })] }), evidence: 'party:buyer' },
  're.high_risk_jurisdiction': { input: subject({ parties: [one({ nationalityCountry: 'XX' })] }), evidence: 'party:buyer' },
  're.nominee_or_third_party': { input: subject({ parties: [nominee] }), evidence: 'link:nominee-link' },
  're.foreign_legal_person': {
    input: subject({ parties: [{ rootId: 'co', parties: [company('co', { incorporationCountry: 'QQ' }), person('p')], links: [owns('p', 'co', 100)] }] }),
    evidence: 'party:co',
  },
  're.non_resident': { input: subject({ parties: [one({ residenceCountry: 'QQ' })] }), evidence: 'party:buyer' },
  're.urgency_or_funding_pattern': {
    input: subject({ observations: [{ code: 'unusual_urgency_or_funding_pattern', evidenceRefs: ['event:2'] }] }),
    evidence: 'event:2',
  },
  're.unusually_high_value': {
    input: subject({ observations: [{ code: 'unusually_high_value', evidenceRefs: ['event:3'] }] }),
    evidence: 'event:3',
  },
  're.cash_payment': { input: subject({ payments: [payment({ id: 'cash-1', method: 'cash', amountAed: 1000 })] }), evidence: 'payment:cash-1' },
  're.third_party_payer': { input: subject({ payments: [payment({ id: 'tp-1', thirdPartyPayer: true })] }), evidence: 'payment:tp-1' },
  're.virtual_asset': { input: subject({ payments: [payment({ id: 'va-1', method: 'virtual_asset' })] }), evidence: 'payment:va-1' },
  're.funds_not_traceable': {
    input: subject({ observations: [{ code: 'funds_not_traceable', evidenceRefs: ['event:4'] }] }),
    evidence: 'event:4',
  },
  're.funds_from_unconnected_jurisdiction': {
    input: subject({ observations: [{ code: 'funds_from_unconnected_jurisdiction', evidenceRefs: ['event:5'] }] }),
    evidence: 'event:5',
  },
  're.payment_high_risk_country': { input: subject({ payments: [payment({ id: 'hr-1', originCountry: 'ZZ' })] }), evidence: 'payment:hr-1' },
  're.non_face_to_face': { input: subject({ parties: [one({ onboardingChannel: 'non_face_to_face' })] }), evidence: 'party:buyer' },
  're.introducer_or_intermediary': {
    input: subject({ observations: [{ code: 'introduced_by_intermediary', evidenceRefs: ['event:6'] }] }),
    evidence: 'event:6',
  },
  're.partial_sanctions_match': {
    input: subject({ sanctionsDecisions: [{ kind: 'sanctions_match', id: 'md-1', partyId: 'buyer', decision: 'partial' }] }),
    evidence: 'match_decision:md-1',
  },
  're.red_flags_recorded': {
    input: subject({ redFlags: [{ flagId: 're.flag.timing.3', evidenceRefs: ['event:7'] }] }),
    evidence: 'red_flag:re.flag.timing.3',
  },
  're.suspicion_reported': { input: subject({ suspicionReported: { evidenceRefs: ['event:8'] } }), evidence: 'event:8' },
}

describe('assessRisk: baseline', () => {
  it('scores a clean file as zero and low, with no reasons', () => {
    const result = assessRisk(subject(), pack)
    expect(result.score).toBe(0)
    expect(result.rating).toBe('low')
    expect(result.reasons).toEqual([])
    expect(result.gaps).toEqual([])
    expect(result).toMatchObject({ packId: 'ae.real_estate', packVersion: pack.version, subjectId: 'deal-1' })
  })
})

describe('assessRisk: every risk factor', () => {
  it('has a test case for every factor in the pack', () => {
    expect(Object.keys(CASES).sort()).toEqual(pack.riskFactors.map((factor) => factor.id).sort())
  })

  for (const factor of aeRealEstate.riskFactors) {
    it(`${factor.id} applies alone, with its weight, reason, evidence and source`, () => {
      const testCase = CASES[factor.id as AeRealEstateRiskFactorId]
      const result = assessRisk(testCase.input, pack)
      expect(result.reasons.map((reason) => reason.factorId)).toEqual([factor.id])
      const reason = result.reasons[0]!
      expect(reason.weight).toBe(W[factor.id as AeRealEstateRiskFactorId])
      expect(reason.reason).toBe(factor.reason)
      expect(reason.reason.length).toBeGreaterThan(10)
      expect(reason.evidenceRefs).toContain(testCase.evidence)
      expect(reason.source).toEqual(factor.source)
      expect(result.score).toBe(Math.min(RISK_SCORE_CAP, factor.weight))
      const expected = factor.minimumRating ? 'high' : ratingForScore(factor.weight)
      expect(result.rating).toBe(expected)
    })
  }
})

/**
 * The one record each factor's reason links to, from the same minimal cases.
 * Null means the reason links to its factor row: the facts name no single record.
 */
const EVIDENCE: Record<AeRealEstateRiskFactorId, { kind: string; id: string } | null> = {
  're.financial_profile_mismatch': { kind: 'event', id: '1' },
  /* The layered structure is the root party's ownership chain: its answers, not one link. */
  're.complex_or_offshore_structure': { kind: 'answer', id: 'top' },
  /* The party and the event recorded as the PEP's evidence are two records: no single one. */
  're.pep': null,
  're.pep_domestic_or_former': { kind: 'answer', id: 'buyer' },
  're.high_risk_jurisdiction': { kind: 'answer', id: 'buyer' },
  're.nominee_or_third_party': { kind: 'ownership', id: 'nominee-link' },
  're.foreign_legal_person': { kind: 'answer', id: 'co' },
  're.non_resident': { kind: 'answer', id: 'buyer' },
  're.urgency_or_funding_pattern': { kind: 'event', id: '2' },
  're.unusually_high_value': { kind: 'event', id: '3' },
  're.cash_payment': { kind: 'payment', id: 'cash-1' },
  're.third_party_payer': { kind: 'payment', id: 'tp-1' },
  're.virtual_asset': { kind: 'payment', id: 'va-1' },
  're.funds_not_traceable': { kind: 'event', id: '4' },
  're.funds_from_unconnected_jurisdiction': { kind: 'event', id: '5' },
  're.payment_high_risk_country': { kind: 'payment', id: 'hr-1' },
  're.non_face_to_face': { kind: 'answer', id: 'buyer' },
  're.introducer_or_intermediary': { kind: 'event', id: '6' },
  're.partial_sanctions_match': { kind: 'screening', id: 'md-1' },
  're.red_flags_recorded': { kind: 'event', id: '7' },
  're.suspicion_reported': { kind: 'event', id: '8' },
}

describe('assessRisk: the evidence each reason links to', () => {
  for (const factor of aeRealEstate.riskFactors) {
    it(`${factor.id} carries the record its facts name, or none`, () => {
      const id = factor.id as AeRealEstateRiskFactorId
      const reason = assessRisk(CASES[id].input, pack).reasons[0]!
      const expected = EVIDENCE[id]
      if (expected === null) {
        expect(reason.evidence).toBeNull()
      } else {
        expect(reason.evidence).toMatchObject(expected)
        /* Never invented: the reference is one the engine wrote from the facts. */
        expect(reason.evidenceRefs).toContain(reason.evidence!.ref)
      }
    })
  }

  it('links to the factor row when several payments make the factor', () => {
    const result = assessRisk(
      subject({ payments: [payment({ id: 'cash-a', method: 'cash', amountAed: 1000 }), payment({ id: 'cash-b', method: 'cash', amountAed: 2000 })] }),
      pack,
    )
    const cash = result.reasons.find((reason) => reason.factorId === 're.cash_payment')!
    expect(cash.evidenceRefs).toEqual(['payment:cash-a', 'payment:cash-b'])
    expect(cash.evidence).toBeNull()
  })

  it('links to the factor row when an observation points at no record', () => {
    const result = assessRisk(subject({ observations: [{ code: 'funds_not_traceable', evidenceRefs: [] }] }), pack)
    expect(result.reasons[0]!.evidenceRefs).toEqual(['observation:funds_not_traceable'])
    expect(result.reasons[0]!.evidence).toBeNull()
  })

  it('links to the factor row when two people give the same reason', () => {
    const both: PartyGraph = {
      rootId: 'co',
      parties: [company('co'), person('p', { onboardingChannel: 'non_face_to_face' }), person('q', { onboardingChannel: 'non_face_to_face' })],
      links: [owns('p', 'co', 50), owns('q', 'co', 50)],
    }
    const reason = assessRisk(subject({ parties: [both] }), pack).reasons.find((item) => item.factorId === 're.non_face_to_face')!
    expect(reason.evidence).toBeNull()
  })
})

describe('riskEvidenceOf', () => {
  it('reads each kind of reference the engine writes', () => {
    expect(riskEvidenceOf(['payment:p1'])).toEqual({ kind: 'payment', id: 'p1', ref: 'payment:p1' })
    expect(riskEvidenceOf(['match_decision:undecided:party-1:UN:1'])).toEqual({ kind: 'screening', id: 'undecided:party-1:UN:1', ref: 'match_decision:undecided:party-1:UN:1' })
    expect(riskEvidenceOf(['party:a'])).toMatchObject({ kind: 'answer', id: 'a' })
    expect(riskEvidenceOf(['link:l1'])).toMatchObject({ kind: 'ownership', id: 'l1' })
    expect(riskEvidenceOf(['red_flag:f1', 'record:r1'])).toMatchObject({ kind: 'record', id: 'r1' })
    expect(riskEvidenceOf(['suspicion_reported', 'report:s1'])).toMatchObject({ kind: 'report', id: 's1' })
    expect(riskEvidenceOf(['observation:x', 'event:e1'])).toMatchObject({ kind: 'event', id: 'e1' })
    expect(riskEvidenceOf(['observation:x', 'a'.repeat(64)])).toMatchObject({ kind: 'event', id: 'a'.repeat(64) })
  })

  it('counts the same reference once', () => {
    expect(riskEvidenceOf(['payment:p1', 'payment:p1'])).toMatchObject({ kind: 'payment', id: 'p1' })
  })

  it('names nothing for labels, context, several records or a reference it does not know', () => {
    expect(riskEvidenceOf([])).toBeNull()
    expect(riskEvidenceOf(['observation:x', 'red_flag:y', 'suspicion_reported', 'deal:d1'])).toBeNull()
    expect(riskEvidenceOf(['payment:p1', 'payment:p2'])).toBeNull()
    expect(riskEvidenceOf(['payment:p1', 'party:a'])).toBeNull()
    expect(riskEvidenceOf(['something:else'])).toBeNull()
    expect(riskEvidenceOf(['payment:'])).toBeNull()
    /* An unknown reference beside a known one still makes two records: no guess. */
    expect(riskEvidenceOf(['payment:p1', 'something:else'])).toBeNull()
  })
})

describe('assessRisk: rating', () => {
  it('documents its thresholds', () => {
    expect(RISK_RATING_THRESHOLDS).toEqual({ medium: 30, high: 60 })
    expect(ratingForScore(0)).toBe('low')
    expect(ratingForScore(29)).toBe('low')
    expect(ratingForScore(30)).toBe('medium')
    expect(ratingForScore(59)).toBe('medium')
    expect(ratingForScore(60)).toBe('high')
    expect(ratingForScore(100)).toBe('high')
  })

  it('adds weights and sorts reasons heaviest first', () => {
    const result = assessRisk(
      subject({
        payments: [payment({ method: 'cash', amountAed: 20_000, thirdPartyPayer: true })],
        observations: [
          { code: 'financial_profile_mismatch', evidenceRefs: ['e1'] },
          { code: 'introduced_by_intermediary', evidenceRefs: ['e2'] },
        ],
      }),
      pack,
    )
    expect(result.reasons.map((reason) => reason.factorId)).toEqual([
      're.financial_profile_mismatch',
      're.cash_payment',
      're.third_party_payer',
      're.introducer_or_intermediary',
    ])
    const weights = result.reasons.map((reason) => reason.weight)
    expect(weights).toEqual([...weights].sort((a, b) => b - a))
    expect(result.score).toBe(30 + 20 + 20 + 10)
    expect(result.rating).toBe('high')
    expect(result.floors).toEqual([])
  })

  it('reaches medium on score alone', () => {
    const result = assessRisk(subject({ payments: [payment({ method: 'cash', thirdPartyPayer: true })] }), pack)
    expect(result.score).toBe(40)
    expect(result.rating).toBe('medium')
  })

  it('caps the score at 100', () => {
    const everything = subject({
      parties: [layered, nominee, one({ pep: { category: 'foreign' }, nationalityCountry: 'XX', residenceCountry: 'XX' })],
      payments: [payment({ method: 'cash', thirdPartyPayer: true }), payment({ method: 'virtual_asset', originCountry: 'ZZ' })],
      observations: [{ code: 'financial_profile_mismatch', evidenceRefs: [] }],
    })
    const result = assessRisk(everything, pack)
    expect(result.reasons.reduce((sum, reason) => sum + reason.weight, 0)).toBeGreaterThan(100)
    expect(result.score).toBe(100)
    expect(result.rating).toBe('high')
  })

  it('rates a foreign politically exposed person high whatever the score, and says why', () => {
    const result = assessRisk(subject({ parties: [one({ pep: { category: 'foreign' } })] }), pack)
    expect(result.score).toBe(40)
    expect(result.ratingFromScore).toBe('medium')
    expect(result.rating).toBe('high')
    expect(result.floors).toEqual([
      expect.objectContaining({ factorId: 're.pep', rating: 'high', source: expect.objectContaining({ requirementId: 'DG-226' }) }),
    ])
  })

  it('does not force high for a domestic or former politically exposed person', () => {
    for (const category of ['domestic', 'former'] as const) {
      const result = assessRisk(subject({ parties: [one({ pep: { category } })] }), pack)
      expect(result.rating).toBe('medium')
      expect(result.floors).toEqual([])
    }
  })

  it('finds a politically exposed person among the owners, not only the customer', () => {
    const graph: PartyGraph = {
      rootId: 'co',
      parties: [company('co'), person('owner', { pep: { category: 'family_or_close_associate' } })],
      links: [owns('owner', 'co', 100)],
    }
    const result = assessRisk(subject({ parties: [graph] }), pack)
    expect(result.reasons[0]).toMatchObject({ factorId: 're.pep', evidenceRefs: ['party:owner'] })
  })

  it('treats an undecided sanctions match as open, and a false positive as nothing', () => {
    const base = { kind: 'sanctions_match', id: 'm', partyId: 'buyer' } as const
    expect(assessRisk(subject({ sanctionsDecisions: [{ ...base, decision: 'undecided' }] }), pack).reasons).toHaveLength(1)
    expect(assessRisk(subject({ sanctionsDecisions: [{ ...base, decision: 'false_positive' }] }), pack).reasons).toEqual([])
  })

  it('does not count one layer of ownership as complex', () => {
    const graph: PartyGraph = { rootId: 'co', parties: [company('co'), person('p')], links: [owns('p', 'co', 100)] }
    expect(assessRisk(subject({ parties: [graph] }), pack).reasons).toEqual([])
  })
})

describe('assessRisk: country list', () => {
  it('returns a gap and skips the country factors when no list is supplied', () => {
    const result = assessRisk(
      subject({ highRiskCountries: undefined, parties: [one({ nationalityCountry: 'XX' })], payments: [payment({ originCountry: 'ZZ' })] }),
      pack,
    )
    expect(result.reasons).toEqual([])
    expect(result.gaps).toEqual([expect.objectContaining({ code: 'high_risk_country_list_missing', openQuestion: 12 })])
  })

  it('matches country codes whatever their case', () => {
    const result = assessRisk(subject({ parties: [one({ residenceCountry: 'ae', nationalityCountry: 'xx' })] }), pack)
    expect(result.reasons.map((reason) => reason.factorId)).toEqual(['re.high_risk_jurisdiction'])
  })
})

describe('assessRisk: tipping off', () => {
  it('marks the reported-suspicion reason as officer only, and can strip it', () => {
    const result = assessRisk(subject({ suspicionReported: { evidenceRefs: [] }, payments: [payment({ method: 'cash' })] }), pack)
    expect(result.rating).toBe('high')
    expect(result.reasons.find((reason) => reason.factorId === 're.suspicion_reported')?.visibility).toBe('officer_only')
    expect(reasonsVisibleToAll(result).map((reason) => reason.factorId)).toEqual(['re.cash_payment'])
  })

  it('pins the officer-only factors in the pack', () => {
    expect(pack.riskFactors.filter((factor) => factor.visibility === 'officer_only').map((factor) => factor.id)).toEqual([
      're.partial_sanctions_match',
      're.red_flags_recorded',
      're.suspicion_reported',
    ])
  })
})

describe('assessRisk: guards', () => {
  it('refuses a pack that is not built', () => {
    // Every pack is built since 9 December 2026, so the test marks a copy as not built.
    expect(() => assessRisk(subject(), { ...aeAuditors, status: 'not_built' })).toThrow('not built')
  })

  it('gives the same answer for the same input', () => {
    const input = subject({ payments: [payment({ id: 'same', method: 'cash' })] })
    expect(assessRisk(input, pack)).toEqual(assessRisk(input, pack))
  })
})
