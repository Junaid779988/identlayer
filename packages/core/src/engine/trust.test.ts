// A trust reaching proceed (trusts pass, 11 December 2026).
//
// Every pack's legal_arrangement checks ask for the trustee, the settlor and
// the beneficiaries or a class of them, and verify a protector when one is
// recorded (arrangement_parties, ER-058, DG-204). Before this pass no stored
// party link could carry those roles, so a trust could never be cleared.
// Here the graph is the one the app's partyGraph() builds from stored rows:
// the trust's parties linked with their arrangement role and no share or
// control basis, and the class of beneficiaries as a flag on the trust.

import { describe, expect, it } from 'vitest'
import { aeRealEstate } from '../sectors/ae-real-estate'
import { aeAuditors, aeCsp, aeDpms } from '../sectors/stubs'
import { isArrangementRole, type SectorPack } from '../sectors/types'
import { cddCompleteness } from './cdd'
import { payment, person } from './fixtures'
import { traceOwnership } from './ownership'
import { canProceed } from './proceed'
import type { PartyGraph, PartyLink, PartyNode } from './types'

function listsOf(pack: SectorPack): string[] {
  const check = pack.requiredChecks.legal_arrangement.find((item) => item.spec.kind === 'sanctions_screening')
  return check?.spec.kind === 'sanctions_screening' ? check.spec.requiredLists.map((list) => list.id) : []
}

function trustGraph(pack: SectorPack, links: PartyLink[], extra: Partial<PartyNode> = {}, people: PartyNode[] = []): PartyGraph {
  const screening = { listsCovered: listsOf(pack) }
  const trust: PartyNode = {
    id: 'trust',
    kind: 'legal_arrangement',
    displayName: 'Demo Avon Family Trust',
    identityVerified: true,
    screening,
    sourceOfFunds: { verified: true },
    sourceOfWealth: { verified: true },
    ...extra,
  }
  const named = (id: string, name: string, verified = true): PartyNode => ({ ...person(id, { displayName: name, identityVerified: verified }), screening })
  return {
    rootId: 'trust',
    parties: [trust, named('trustee', 'Demo Trustee Lindqvist'), named('settlor', 'Demo Settlor Moreau'), named('ben', 'Demo Beneficiary Okafor'), ...people],
    links,
  }
}

const link = (holderId: string, role: PartyLink['role']): PartyLink => ({ id: `l-${holderId}`, entityId: 'trust', holderId, role, isNominee: false })

const PACKS: SectorPack[] = [aeRealEstate, aeDpms, aeCsp, aeAuditors]

describe.each(PACKS.map((pack) => [pack.id, pack] as const))('a trust in %s', (_id, pack) => {
  const proceedWith = (graph: PartyGraph) =>
    canProceed({ rating: 'low', enhancedChecksRecorded: 0, cdd: [cddCompleteness(graph, pack)], payments: [payment()] }, pack)

  it('is blocked while only the trust itself is on record', () => {
    const result = cddCompleteness(trustGraph(pack, []), pack)
    const texts = result.missing.map((item) => item.text)
    expect(texts).toContain('Record the trustee of Demo Avon Family Trust.')
    expect(texts).toContain('Record the settlor of Demo Avon Family Trust.')
    expect(texts).toContain('Record the beneficiaries, or the class of beneficiaries, of Demo Avon Family Trust.')
    expect(proceedWith(trustGraph(pack, [])).officerMayChoose).not.toContain('proceed')
  })

  it('reaches proceed once its trustee, settlor and beneficiary are recorded by role and verified, with no share recorded', () => {
    const graph = trustGraph(pack, [link('trustee', 'trustee'), link('settlor', 'settlor'), link('ben', 'beneficiary')])
    const result = cddCompleteness(graph, pack)
    expect(result.missing).toEqual([])
    expect(result.complete).toBe(true)
    const options = proceedWith(graph)
    expect(options.blockers).toEqual([])
    expect(options.officerMayChoose).toContain('proceed')
  })

  it('reaches proceed with a class of beneficiaries in place of named ones', () => {
    const graph = trustGraph(pack, [link('trustee', 'trustee'), link('settlor', 'settlor')], { beneficiaryClassRecorded: true })
    expect(cddCompleteness(graph, pack)).toMatchObject({ complete: true, missing: [] })
    expect(proceedWith(graph).officerMayChoose).toContain('proceed')
  })

  it('asks once, by role, for a party who is not verified, and verifies a protector when one is recorded', () => {
    const protector = { ...person('prot', { displayName: 'Demo Protector Haas', identityVerified: false }), screening: { listsCovered: listsOf(pack) } }
    const graph = trustGraph(pack, [link('trustee', 'trustee'), link('settlor', 'settlor'), link('ben', 'beneficiary'), link('prot', 'protector')], {}, [protector])
    const texts = cddCompleteness(graph, pack).missing.map((item) => item.text)
    expect(texts).toEqual(['Verify the identity of Demo Protector Haas, protector of Demo Avon Family Trust.'])
    expect(proceedWith(graph).officerMayChoose).not.toContain('proceed')
  })
})

describe('traceOwnership through a trust', () => {
  it('reaches each party of the trust as control by other means, with no share', () => {
    const graph = trustGraph(aeRealEstate, [link('trustee', 'trustee'), link('settlor', 'settlor'), link('ben', 'beneficiary')])
    const trace = traceOwnership(graph, 25)
    expect(trace.problems).toEqual([])
    expect(trace.beneficialOwners.map((owner) => [owner.partyId, owner.byControl, owner.effectivePercent]).sort()).toEqual([
      ['ben', true, 0],
      ['settlor', true, 0],
      ['trustee', true, 0],
    ])
  })

  it('walks on through a company trustee to the people behind it (ER-059)', () => {
    const company: PartyNode = { id: 'co', kind: 'company', displayName: 'Demo Trustee Services Limited', identityVerified: true }
    const graph = trustGraph(
      aeRealEstate,
      [link('co', 'trustee'), { id: 'l-owner', entityId: 'co', holderId: 'trustee', role: 'owner', ownershipPercent: 100, controlBasis: 'shares' }],
      {},
      [company],
    )
    const trace = traceOwnership(graph, 25)
    expect(trace.beneficialOwners.map((owner) => owner.partyId)).toEqual(['trustee'])
  })

  it('knows the four roles, and nothing else, as the parties of an arrangement', () => {
    expect(['trustee', 'settlor', 'beneficiary', 'protector'].every(isArrangementRole)).toBe(true)
    expect(['owner', 'director', 'shareholder', 'signatory', 'representative'].some(isArrangementRole)).toBe(false)
  })
})

// Adversarial review (11 December 2026): a party of a trust is left out of
// the beneficial owner list only because the arrangement_parties check
// verifies them by role. A role that check does not verify must still be
// verified as a beneficial owner through control, or nobody verifies it.
describe('a trust party in a role the arrangement check does not verify', () => {
  it('is still asked to be verified as a beneficial owner', () => {
    const narrowed: SectorPack = {
      ...aeRealEstate,
      requiredChecks: {
        ...aeRealEstate.requiredChecks,
        legal_arrangement: aeRealEstate.requiredChecks.legal_arrangement.map((check) =>
          check.spec.kind === 'arrangement_parties' ? { ...check, spec: { ...check.spec, verifiedIfRecorded: [] } } : check,
        ),
      },
    }
    const protector = { ...person('prot', { displayName: 'Demo Protector Haas', identityVerified: false }), screening: { listsCovered: listsOf(aeRealEstate) } }
    const graph = trustGraph(narrowed, [link('trustee', 'trustee'), link('settlor', 'settlor'), link('ben', 'beneficiary'), link('prot', 'protector')], {}, [protector])
    const result = cddCompleteness(graph, narrowed)
    expect(result.complete).toBe(false)
    expect(result.missing.some((item) => item.partyId === 'prot')).toBe(true)
  })
})

// Trusts on every surface pass (11 December 2026): a trust held beneath a
// company is still a trust. ER-058 asks for its trustee, settlor and
// beneficiaries or class of beneficiaries, though the company's own checks
// carry no arrangement_parties check. Before this pass cddCompleteness read
// only the customer's own links, so such a trust was never asked for its
// beneficiaries and its recorded class was never read.
describe.each(PACKS.map((pack) => [pack.id, pack] as const))('a trust held beneath a company in %s', (_id, pack) => {
  function companyOverTrust(links: PartyLink[], trustExtra: Partial<PartyNode> = {}, trusteeVerified = true): PartyGraph {
    const screening = { listsCovered: listsOf(pack) }
    const inner = trustGraph(pack, links, trustExtra)
    const parties = inner.parties.map((node) =>
      node.id === 'trustee' ? { ...node, identityVerified: trusteeVerified } : node,
    )
    const company: PartyNode = {
      id: 'co',
      kind: 'company',
      displayName: 'Demo Severn Holdings Limited',
      identityVerified: true,
      screening,
      sourceOfFunds: { verified: true },
      sourceOfWealth: { verified: true },
    }
    return {
      rootId: 'co',
      parties: [company, ...parties],
      links: [{ id: 'l-co-trust', entityId: 'co', holderId: 'trust', role: 'owner', ownershipPercent: 100, controlBasis: 'shares', isNominee: false }, ...links],
    }
  }
  const arrangementSource = pack.requiredChecks.legal_arrangement.find((check) => check.spec.kind === 'arrangement_parties')?.source

  it('asks for the beneficiaries of the trust, citing the arrangement check', () => {
    const result = cddCompleteness(companyOverTrust([link('trustee', 'trustee'), link('settlor', 'settlor')]), pack)
    const item = result.missing.find((entry) => entry.text === 'Record the beneficiaries, or the class of beneficiaries, of Demo Avon Family Trust.')
    expect(item).toMatchObject({ checkId: 'arrangement_parties', partyId: 'trust' })
    expect(item?.source).toEqual(arrangementSource)
    expect(result.complete).toBe(false)
  })

  it('asks for every missing role of the trust', () => {
    const texts = cddCompleteness(companyOverTrust([link('trustee', 'trustee')]), pack).missing.map((entry) => entry.text)
    expect(texts).toContain('Record the settlor of Demo Avon Family Trust.')
    expect(texts).not.toContain('Record the trustee of Demo Avon Family Trust.')
  })

  it('reads the class of beneficiaries recorded on the trust', () => {
    const graph = companyOverTrust([link('trustee', 'trustee'), link('settlor', 'settlor')], { beneficiaryClassRecorded: true })
    expect(cddCompleteness(graph, pack)).toMatchObject({ complete: true, missing: [] })
  })

  it('verifies each party once, by their role in the trust', () => {
    const graph = companyOverTrust([link('trustee', 'trustee'), link('settlor', 'settlor'), link('ben', 'beneficiary')], {}, false)
    const texts = cddCompleteness(graph, pack).missing.map((entry) => entry.text)
    expect(texts).toEqual(['Verify the identity of Demo Trustee Lindqvist, trustee of Demo Avon Family Trust.'])
  })

  it('finds a trust two layers down', () => {
    const base = companyOverTrust([link('trustee', 'trustee'), link('settlor', 'settlor')])
    const middle: PartyNode = { id: 'mid', kind: 'company', displayName: 'Demo Mersey Trading Limited', identityVerified: true }
    const graph: PartyGraph = {
      ...base,
      parties: [...base.parties, middle],
      links: [
        { id: 'l-co-mid', entityId: 'co', holderId: 'mid', role: 'owner', ownershipPercent: 100, controlBasis: 'shares', isNominee: false },
        { id: 'l-mid-trust', entityId: 'mid', holderId: 'trust', role: 'owner', ownershipPercent: 100, controlBasis: 'shares', isNominee: false },
        ...base.links.filter((entry) => entry.id !== 'l-co-trust'),
      ],
    }
    const texts = cddCompleteness(graph, pack).missing.map((entry) => entry.text)
    expect(texts).toContain('Record the beneficiaries, or the class of beneficiaries, of Demo Avon Family Trust.')
  })
})
