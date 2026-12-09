import { describe, expect, it } from 'vitest'
import { aeRealEstate } from '../sectors/ae-real-estate'
import { aeCsp } from '../sectors/stubs'
import { cddCompleteness } from './cdd'
import { cleanIndividual, company, owns, person } from './fixtures'
import { traceOwnership } from './ownership'
import type { PartyGraph } from './types'

const pack = aeRealEstate
const texts = (graph: PartyGraph): string[] => cddCompleteness(graph, pack).missing.map((item) => item.text)
const funded = { sourceOfFunds: { verified: true } }

describe('cddCompleteness: individuals', () => {
  it('is complete for a verified, screened individual with verified source of funds', () => {
    const result = cddCompleteness(cleanIndividual(), pack)
    expect(result.complete).toBe(true)
    expect(result.missing).toEqual([])
    expect(result.ownership).toBeNull()
  })

  it('lists identity, screening and source of funds in plain English, each with its source', () => {
    const graph: PartyGraph = {
      rootId: 'b',
      parties: [person('b', { displayName: 'Demo Buyer', identityVerified: false, screening: undefined })],
      links: [],
    }
    const result = cddCompleteness(graph, pack)
    expect(result.complete).toBe(false)
    expect(result.missing.map((item) => item.text)).toEqual([
      'Verify the identity of Demo Buyer.',
      'Screen Demo Buyer, the customer, against the UAE terrorist lists and the UN Security Council consolidated sanctions list.',
      'Verify the source of funds of Demo Buyer.',
    ])
    expect(result.missing.map((item) => item.checkId)).toEqual(['identity', 'screening', 'source_of_funds'])
    for (const item of result.missing) expect(item.source.kind).toBe('guidance')
  })

  it('names only the list that is missing', () => {
    const graph: PartyGraph = {
      rootId: 'b',
      parties: [person('b', { ...funded, displayName: 'Demo Buyer', screening: { listsCovered: ['unsc_consolidated'] } })],
      links: [],
    }
    expect(texts(graph)).toEqual(['Screen Demo Buyer, the customer, against the UAE terrorist lists.'])
  })

  it('asks for source of wealth only for a high-risk customer or a politically exposed person', () => {
    const base = (overrides: object): PartyGraph => ({
      rootId: 'b',
      parties: [person('b', { ...funded, displayName: 'Demo Buyer', ...overrides })],
      links: [],
    })
    expect(texts(base({}))).toEqual([])
    expect(texts(base({ highRisk: true }))).toEqual(['Verify the source of wealth of Demo Buyer, because the customer is high risk.'])
    expect(texts(base({ pep: { category: 'foreign' } }))).toEqual([
      'Verify the source of wealth of Demo Buyer, because a politically exposed person is involved.',
    ])
    expect(texts(base({ highRisk: true, sourceOfWealth: { verified: true } }))).toEqual([])
  })

  it('requires anyone acting for the party to be verified and screened', () => {
    const graph: PartyGraph = {
      rootId: 'b',
      parties: [
        person('b', { ...funded, displayName: 'Demo Buyer' }),
        person('rep', { displayName: 'Demo Agent', identityVerified: false, screening: undefined }),
      ],
      links: [{ id: 'l1', entityId: 'b', holderId: 'rep', role: 'representative' }],
    }
    const result = texts(graph)
    expect(result).toContain('Verify the identity of Demo Agent, acting for Demo Buyer.')
    expect(result.some((text) => text.startsWith('Screen Demo Agent, acting for Demo Buyer'))).toBe(true)
  })
})

describe('cddCompleteness: ownership tracing', () => {
  it('is complete for a company with one verified owner', () => {
    const graph: PartyGraph = {
      rootId: 'co',
      parties: [company('co', funded), person('p')],
      links: [owns('p', 'co', 100)],
    }
    const result = cddCompleteness(graph, pack)
    expect(result.missing).toEqual([])
    expect(result.ownership?.beneficialOwners.map((owner) => owner.partyId)).toEqual(['p'])
    expect(result.ownership?.layers).toBe(1)
  })

  it('treats exactly 25% as a beneficial owner and 24.99% as below the threshold', () => {
    const graph: PartyGraph = {
      rootId: 'co',
      parties: [company('co', funded), person('a'), person('b'), person('c'), person('d')],
      links: [owns('a', 'co', 25), owns('b', 'co', 24.99), owns('c', 'co', 25.01), owns('d', 'co', 25)],
    }
    const trace = traceOwnership(graph, 25)
    expect(trace.beneficialOwners.map((owner) => owner.partyId).sort()).toEqual(['a', 'c', 'd'])
    expect(trace.belowThreshold.map((owner) => owner.partyId)).toEqual(['b'])
  })

  it('looks through layers and multiplies the stakes', () => {
    // p1 holds 60% of Mid, which holds 50% of Top: 30%. p2 holds 40% of Mid: 20%. p3 holds 50% of Top directly.
    const graph: PartyGraph = {
      rootId: 'top',
      parties: [company('top', funded), company('mid'), person('p1'), person('p2'), person('p3', { identityVerified: false, displayName: 'Demo Owner Three' })],
      links: [owns('mid', 'top', 50), owns('p3', 'top', 50), owns('p1', 'mid', 60), owns('p2', 'mid', 40)],
    }
    const result = cddCompleteness(graph, pack)
    const owners = result.ownership!.beneficialOwners
    expect(owners.map((owner) => [owner.partyId, Math.round(owner.effectivePercent)])).toEqual([
      ['p3', 50],
      ['p1', 30],
    ])
    expect(owners.find((owner) => owner.partyId === 'p1')?.paths).toEqual([['top', 'mid', 'p1']])
    expect(result.ownership!.belowThreshold.map((owner) => owner.partyId)).toEqual(['p2'])
    expect(result.ownership!.layers).toBe(2)
    expect(result.missing.map((item) => item.text)).toEqual([
      'Verify the identity of Demo Owner Three, a beneficial owner with 50%.',
    ])
  })

  it('adds up stakes that reach one person by two chains', () => {
    // p holds 20% directly and 100% of Mid, which holds 10%: 30% in all.
    const graph: PartyGraph = {
      rootId: 'top',
      parties: [company('top', funded), company('mid'), person('p'), person('q')],
      links: [owns('p', 'top', 20), owns('mid', 'top', 10), owns('q', 'top', 70), owns('p', 'mid', 100)],
    }
    const trace = traceOwnership(graph, 25)
    const p = trace.beneficialOwners.find((owner) => owner.partyId === 'p')
    expect(p?.effectivePercent).toBeCloseTo(30)
    expect(p?.paths).toHaveLength(2)
  })

  it('walks three layers down', () => {
    const graph: PartyGraph = {
      rootId: 'a',
      parties: [company('a', funded), company('b'), company('c'), person('p')],
      links: [owns('b', 'a', 100), owns('c', 'b', 100), owns('p', 'c', 100)],
    }
    const result = cddCompleteness(graph, pack)
    expect(result.complete).toBe(true)
    expect(result.ownership?.layers).toBe(3)
    expect(result.ownership?.beneficialOwners[0]?.paths).toEqual([['a', 'b', 'c', 'p']])
  })

  it('reports a layer with no recorded owners', () => {
    const graph: PartyGraph = {
      rootId: 'top',
      parties: [company('top', { ...funded, displayName: 'Demo Top Ltd' }), company('mid', { displayName: 'Demo Mid Ltd' })],
      links: [owns('mid', 'top', 100)],
    }
    expect(texts(graph)).toContain(
      'No owners are recorded for Demo Mid Ltd. Record who owns or controls it, down to natural persons.',
    )
  })

  it('reports a stake with no recorded owner that could hide a beneficial owner', () => {
    const graph: PartyGraph = {
      rootId: 'co',
      parties: [company('co', { ...funded, displayName: 'Demo Co' }), person('p')],
      links: [owns('p', 'co', 60)],
    }
    expect(texts(graph)).toEqual([
      '40% of Demo Co has no recorded owner. That is enough to hide someone who holds 25% or more of the customer. Record the remaining owners.',
    ])
  })

  it('does not report an unrecorded stake too small to matter', () => {
    const graph: PartyGraph = {
      rootId: 'co',
      parties: [company('co', funded), person('p')],
      links: [owns('p', 'co', 80)],
    }
    expect(texts(graph)).toEqual([])
  })

  it('asks for the senior managing official when nobody meets the threshold', () => {
    const owners = ['a', 'b', 'c', 'd', 'e']
    const graph: PartyGraph = {
      rootId: 'co',
      parties: [company('co', { ...funded, displayName: 'Demo Widely Held Ltd' }), ...owners.map((id) => person(id))],
      links: owners.map((id) => owns(id, 'co', 20)),
    }
    const result = cddCompleteness(graph, pack)
    expect(result.ownership?.beneficialOwners).toEqual([])
    expect(result.ownership?.belowThreshold).toHaveLength(5)
    expect(result.missing.map((item) => [item.checkId, item.text])).toEqual([
      [
        'senior_managing_official',
        'Nobody recorded holds 25% or more of Demo Widely Held Ltd or controls it. Record and verify its senior managing official.',
      ],
    ])

    const withOfficial: PartyGraph = {
      ...graph,
      parties: [...graph.parties, person('ceo', { displayName: 'Demo Chief', identityVerified: false })],
      links: [
        ...graph.links,
        { id: 'smo', entityId: 'co', holderId: 'ceo', role: 'senior_managing_official', controlBasis: 'senior_managing_official' },
      ],
    }
    expect(texts(withOfficial)).toEqual(['Verify the identity of Demo Chief, senior managing official of Demo Widely Held Ltd.'])
    withOfficial.parties[withOfficial.parties.length - 1] = person('ceo')
    expect(cddCompleteness(withOfficial, pack).complete).toBe(true)
  })

  it('does not ask for the senior managing official when an owner meets the threshold', () => {
    const graph: PartyGraph = {
      rootId: 'co',
      parties: [company('co', funded), person('p')],
      links: [owns('p', 'co', 100)],
    }
    expect(cddCompleteness(graph, pack).missing.some((item) => item.checkId === 'senior_managing_official')).toBe(false)
  })

  it('counts control by other means as beneficial ownership', () => {
    const graph: PartyGraph = {
      rootId: 'co',
      parties: [company('co', funded), person('a'), person('ctrl', { displayName: 'Demo Controller', identityVerified: false })],
      links: [
        owns('a', 'co', 100),
        { id: 'c1', entityId: 'co', holderId: 'ctrl', role: 'director', controlBasis: 'other_control' },
      ],
    }
    const result = cddCompleteness(graph, pack)
    const controller = result.ownership?.beneficialOwners.find((owner) => owner.partyId === 'ctrl')
    expect(controller?.byControl).toBe(true)
    expect(result.missing.map((item) => item.text)).toEqual([
      'Verify the identity of Demo Controller, a beneficial owner through control.',
    ])
  })

  it('counts voting rights, and does not add them to shares held by the same person', () => {
    const graph: PartyGraph = {
      rootId: 'co',
      parties: [company('co', funded), person('a'), person('b')],
      links: [
        owns('a', 'co', 15),
        owns('a', 'co', 20, { controlBasis: 'voting_rights' }),
        owns('b', 'co', 85),
        owns('b', 'co', 30, { controlBasis: 'voting_rights' }),
      ],
    }
    const trace = traceOwnership(graph, 25)
    expect(trace.belowThreshold.map((owner) => [owner.partyId, owner.effectivePercent])).toEqual([['a', 20]])
    expect(trace.beneficialOwners.map((owner) => [owner.partyId, owner.effectivePercent])).toEqual([['b', 85]])
  })

  it('identifies both the nominee and the owner behind them', () => {
    const graph: PartyGraph = {
      rootId: 'co',
      parties: [
        company('co', { ...funded, displayName: 'Demo Co' }),
        person('nom', { displayName: 'Demo Nominee', identityVerified: false }),
        person('real', { displayName: 'Demo Real Owner', identityVerified: false, screening: undefined }),
      ],
      links: [owns('nom', 'co', 100, { isNominee: true, nomineeForId: 'real' })],
    }
    const result = cddCompleteness(graph, pack)
    expect(result.ownership?.nominees).toEqual([{ nomineeId: 'nom', ownerId: 'real', entityId: 'co' }])
    expect(result.ownership?.beneficialOwners.map((owner) => owner.partyId)).toEqual(['real'])
    const all = result.missing.map((item) => item.text)
    expect(all).toContain('Verify the identity of Demo Real Owner, a beneficial owner with 100%.')
    expect(all).toContain('Verify the identity of Demo Nominee, a nominee in Demo Co.')
    expect(all.some((text) => text.startsWith('Screen Demo Real Owner'))).toBe(true)

    for (const node of graph.parties) {
      node.identityVerified = true
      node.screening = { listsCovered: ['ae_terrorist_lists', 'unsc_consolidated'] }
    }
    expect(cddCompleteness(graph, pack).complete).toBe(true)
  })

  it('reports a nominee with no owner recorded behind them', () => {
    const graph: PartyGraph = {
      rootId: 'co',
      parties: [company('co', { ...funded, displayName: 'Demo Co' }), person('nom', { displayName: 'Demo Nominee' })],
      links: [owns('nom', 'co', 100, { isNominee: true })],
    }
    const result = cddCompleteness(graph, pack)
    expect(result.missing.map((item) => [item.checkId, item.text])).toContainEqual([
      'nominees',
      'Demo Nominee holds a stake in Demo Co as a nominee. Record and verify the owner behind them.',
    ])
    // The nominee is not taken to be the owner.
    expect(result.ownership?.beneficialOwners).toEqual([])
  })

  it('traces through a nominee company to the person behind it', () => {
    const graph: PartyGraph = {
      rootId: 'co',
      parties: [company('co', funded), company('nomco'), company('holdco'), person('p')],
      links: [owns('nomco', 'co', 100, { isNominee: true, nomineeForId: 'holdco' }), owns('p', 'holdco', 100)],
    }
    const trace = traceOwnership(graph, 25)
    expect(trace.beneficialOwners.map((owner) => owner.partyId)).toEqual(['p'])
    expect(trace.beneficialOwners[0]?.paths).toEqual([['co', 'holdco', 'p']])
  })

  it('does not hang on a loop, and reports it', () => {
    const graph: PartyGraph = {
      rootId: 'a',
      parties: [company('a', { ...funded, displayName: 'Demo A' }), company('b', { displayName: 'Demo B' })],
      links: [owns('b', 'a', 100), owns('a', 'b', 100)],
    }
    const result = cddCompleteness(graph, pack)
    expect(result.ownership?.problems).toContainEqual({ kind: 'ownership_loop', entityId: 'a', path: ['a', 'b', 'a'] })
    expect(result.missing.map((item) => item.text)).toContain(
      'The recorded ownership loops back to Demo A, so it cannot be traced to a natural person. Correct the ownership records.',
    )
    expect(result.complete).toBe(false)
  })

  it('does not hang on a company that owns itself, or on a longer loop with a way out', () => {
    const self: PartyGraph = {
      rootId: 'a',
      parties: [company('a', funded)],
      links: [owns('a', 'a', 100)],
    }
    expect(traceOwnership(self, 25).problems).toContainEqual({ kind: 'ownership_loop', entityId: 'a', path: ['a', 'a'] })

    const graph: PartyGraph = {
      rootId: 'a',
      parties: [company('a', funded), company('b'), company('c'), person('p')],
      links: [owns('b', 'a', 100), owns('c', 'b', 50), owns('p', 'b', 50), owns('a', 'c', 100)],
    }
    const trace = traceOwnership(graph, 25)
    expect(trace.beneficialOwners.map((owner) => owner.partyId)).toEqual(['p'])
    expect(trace.problems.some((problem) => problem.kind === 'ownership_loop')).toBe(true)
  })

  it('reports an owner with no record and a stake with no percentage', () => {
    const graph: PartyGraph = {
      rootId: 'co',
      parties: [company('co', { ...funded, displayName: 'Demo Co' }), person('p', { displayName: 'Demo Holder' })],
      links: [owns('ghost', 'co', 50), { id: 'x', entityId: 'co', holderId: 'p', role: 'shareholder', controlBasis: 'shares' }],
    }
    const all = texts(graph)
    expect(all).toContain('ghost is named as an owner of Demo Co but has no record. Add the party.')
    expect(all).toContain('The stake Demo Holder holds in Demo Co is not recorded. Record the percentage.')
  })

  it('asks for source of wealth when a beneficial owner is a politically exposed person', () => {
    const graph: PartyGraph = {
      rootId: 'co',
      parties: [company('co', { ...funded, displayName: 'Demo Co' }), person('p', { pep: { category: 'foreign' } })],
      links: [owns('p', 'co', 100)],
    }
    expect(texts(graph)).toEqual(['Verify the source of wealth of Demo Co, because a politically exposed person is involved.'])
  })
})

describe('cddCompleteness: legal arrangements', () => {
  const trust = (links: PartyGraph['links'], extra: object = {}): PartyGraph => ({
    rootId: 't',
    parties: [
      { id: 't', kind: 'legal_arrangement', displayName: 'Demo Family Trust', identityVerified: true, screening: { listsCovered: ['ae_terrorist_lists', 'unsc_consolidated'] }, sourceOfFunds: { verified: true }, ...extra },
      person('trustee'),
      person('settlor'),
      person('ben'),
      person('prot', { displayName: 'Demo Protector', identityVerified: false }),
    ],
    links,
  })

  it('asks for the trustee, settlor and beneficiaries', () => {
    const all = texts(trust([]))
    expect(all).toContain('Record the trustee of Demo Family Trust.')
    expect(all).toContain('Record the settlor of Demo Family Trust.')
    expect(all).toContain('Record the beneficiaries, or the class of beneficiaries, of Demo Family Trust.')
  })

  it('is complete once the parties are recorded and verified, with control traced to the trustee', () => {
    const links: PartyGraph['links'] = [
      { id: '1', entityId: 't', holderId: 'trustee', role: 'trustee', controlBasis: 'other_control' },
      { id: '2', entityId: 't', holderId: 'settlor', role: 'settlor' },
      { id: '3', entityId: 't', holderId: 'ben', role: 'beneficiary' },
    ]
    expect(texts(trust(links))).toEqual([])
    const withProtector = trust([...links, { id: '4', entityId: 't', holderId: 'prot', role: 'protector' }])
    expect(texts(withProtector)).toContain('Verify the identity of Demo Protector, protector of Demo Family Trust.')
  })

  it('accepts a recorded class of beneficiaries', () => {
    const graph = trust(
      [
        { id: '1', entityId: 't', holderId: 'trustee', role: 'trustee', controlBasis: 'other_control' },
        { id: '2', entityId: 't', holderId: 'settlor', role: 'settlor' },
      ],
      { beneficiaryClassRecorded: true },
    )
    expect(texts(graph)).toEqual([])
  })
})

describe('cddCompleteness: guards', () => {
  it('refuses a pack that is not built', () => {
    // Any pack marked not built is refused, whatever it holds.
    expect(() => cddCompleteness(cleanIndividual(), { ...aeCsp, status: 'not_built' })).toThrow('not built')
  })

  it('throws when the root party is not in the graph', () => {
    expect(() => cddCompleteness({ rootId: 'nobody', parties: [], links: [] }, pack)).toThrow('not in the graph')
  })
})
