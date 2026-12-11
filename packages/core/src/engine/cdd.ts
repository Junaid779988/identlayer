// cddCompleteness: what is still missing from a party's customer checks,
// in plain English, each item with the rule it comes from.

import { isArrangementRole } from '../sectors/types'
import type { RequiredCheck, RuleSource, SectorPack } from '../sectors/types'
import { assertBuilt } from './guard'
import { traceOwnership } from './ownership'
import type { OwnershipTrace, TraceProblem } from './ownership'
import type { PartyGraph, PartyNode } from './types'

export interface MissingItem {
  /** Id of the required check in the pack. */
  checkId: string
  /** The party the item is about. */
  partyId: string
  /** Plain English, ready to show. */
  text: string
  source: RuleSource
}

export interface CddCompleteness {
  partyId: string
  complete: boolean
  missing: MissingItem[]
  /**
   * Points for the officer to assess. They do not make the checks incomplete,
   * because the engine cannot settle them from the records.
   */
  toAssess: MissingItem[]
  /** The ownership trace, for a company or an arrangement. Null for an individual. */
  ownership: OwnershipTrace | null
}

function percent(value: number): string {
  return `${Number(value.toFixed(2))}%`
}

/**
 * Lists what is missing for one party under the pack's required checks.
 * Walks the ownership tree through every layer. Loops in the records are
 * reported as missing items and never hang the walk.
 */
export function cddCompleteness(party: PartyGraph, pack: SectorPack): CddCompleteness {
  assertBuilt(pack)
  const nodes = new Map<string, PartyNode>(party.parties.map((node) => [node.id, node]))
  const root = nodes.get(party.rootId)
  if (!root) throw new Error(`Party ${party.rootId} is not in the graph`)

  const name = (id: string): string => nodes.get(id)?.displayName ?? id
  const checks = pack.requiredChecks[root.kind]
  const missing: MissingItem[] = []
  const seen = new Set<string>()
  const add = (check: RequiredCheck, partyId: string, text: string): void => {
    const key = `${check.id}|${partyId}|${text}`
    if (seen.has(key)) return
    seen.add(key)
    missing.push({ checkId: check.id, partyId, text, source: check.source })
  }
  const requireVerified = (check: RequiredCheck, partyId: string, role: string): void => {
    const node = nodes.get(partyId)
    if (!node) add(check, partyId, `${partyId} is named as ${role} but has no record. Add the party.`)
    else if (!node.identityVerified) add(check, partyId, `Verify the identity of ${name(partyId)}, ${role}.`)
  }

  const ownershipCheck = checks.find((check) => check.spec.kind === 'beneficial_ownership')
  const threshold = ownershipCheck?.spec.kind === 'beneficial_ownership' ? ownershipCheck.spec.thresholdPercent : null
  const ownership = root.kind !== 'individual' && threshold !== null ? traceOwnership(party, threshold) : null

  // Everyone who must be screened: the customer and the people found behind it.
  const toScreen = new Map<string, string>([[root.id, 'the customer']])

  const representatives = party.links.filter((link) => link.role === 'representative' || link.role === 'signatory')
  const officials = party.links.filter(
    (link) =>
      link.entityId === root.id &&
      (link.role === 'senior_managing_official' || link.controlBasis === 'senior_managing_official'),
  )

  // The parties of an arrangement, recorded directly beneath it. The
  // arrangement_parties check asks for each by role (ER-058), so the trace
  // reaching them through control does not ask for them a second time.
  // Only the roles that check verifies are left out here: a party in a role
  // it does not name stays a beneficial owner through control, so someone
  // still verifies them (adversarial review, 11 December 2026).
  //
  // Every arrangement behind the customer is asked, not only the customer
  // itself (trusts on every surface pass, 11 December 2026): a trust that
  // holds a company is still a trust, and ER-058 (Executive Regulations,
  // Article 10(2)(a)) asks for its trustee, settlor and beneficiaries or
  // class of beneficiaries, read in the regulatory map as "including through
  // a chain of ownership or control" (open question 380). A company's own
  // checks carry no arrangement_parties check, so a trust beneath a company
  // is asked under the pack's legal_arrangement check, with its source.
  const arrangementCheck = (root.kind === 'legal_arrangement' ? checks : pack.requiredChecks.legal_arrangement).find(
    (check) => check.spec.kind === 'arrangement_parties',
  )
  const arrangementSpec = arrangementCheck?.spec.kind === 'arrangement_parties' ? arrangementCheck.spec : null
  const arrangements = arrangementsBehind(party, nodes)
  const arrangementIds = new Set(arrangements.map((node) => node.id))
  const arrangementVerified = new Set<string>(arrangementSpec ? [...arrangementSpec.requiredRoles, ...arrangementSpec.verifiedIfRecorded] : [])
  const arrangementHolders = new Set(
    party.links
      .filter((link) => arrangementIds.has(link.entityId) && isArrangementRole(link.role) && arrangementVerified.has(link.role))
      .map((link) => link.holderId),
  )
  const checkArrangement = (check: RequiredCheck, trust: PartyNode): void => {
    if (check.spec.kind !== 'arrangement_parties') return
    const spec = check.spec
    const own = party.links.filter((link) => link.entityId === trust.id)
    for (const role of spec.requiredRoles) {
      const holders = own.filter((link) => link.role === role)
      if (holders.length === 0) {
        if (role === 'beneficiary' && trust.beneficiaryClassRecorded) continue
        const what = role === 'beneficiary' ? 'beneficiaries, or the class of beneficiaries,' : role
        add(check, trust.id, `Record the ${what} of ${name(trust.id)}.`)
      }
    }
    for (const link of own) {
      const role = link.role
      if ((spec.requiredRoles as string[]).includes(role) || (spec.verifiedIfRecorded as string[]).includes(role)) {
        requireVerified(check, link.holderId, `${role} of ${name(trust.id)}`)
        toScreen.set(link.holderId, `${role} of ${name(trust.id)}`)
      }
    }
  }

  for (const check of checks) {
    const spec = check.spec
    switch (spec.kind) {
      case 'identity_verification': {
        if (!root.identityVerified) add(check, root.id, `Verify the identity of ${name(root.id)}.`)
        break
      }
      case 'representative_verification': {
        for (const link of representatives) {
          requireVerified(check, link.holderId, `acting for ${name(link.entityId)}`)
          toScreen.set(link.holderId, `acting for ${name(link.entityId)}`)
        }
        break
      }
      case 'beneficial_ownership': {
        if (!ownership) break
        for (const problem of ownership.problems) {
          // A nominee with no recorded owner is reported by the nominee check.
          if (problem.kind === 'nominee_owner_missing' && checks.some((c) => c.spec.kind === 'nominee_disclosure')) continue
          add(check, problemParty(problem), problemText(problem, name, spec.thresholdPercent))
        }
        for (const owner of ownership.beneficialOwners) {
          if (arrangementHolders.has(owner.partyId)) continue
          const basis = owner.byControl && owner.effectivePercent < spec.thresholdPercent
            ? 'a beneficial owner through control'
            : `a beneficial owner with ${percent(owner.effectivePercent)}`
          requireVerified(check, owner.partyId, basis)
          toScreen.set(owner.partyId, 'a beneficial owner')
        }
        break
      }
      case 'senior_managing_official': {
        if (!ownership || ownership.beneficialOwners.length > 0) break
        const people = officials.filter((link) => nodes.get(link.holderId)?.kind === 'individual')
        if (people.length === 0) {
          add(
            check,
            root.id,
            `Nobody recorded holds ${percent(threshold ?? 0)} or more of ${name(root.id)} or controls it. Record and verify its senior managing official.`,
          )
        }
        for (const link of people) {
          requireVerified(check, link.holderId, `senior managing official of ${name(root.id)}`)
          toScreen.set(link.holderId, 'the senior managing official')
        }
        break
      }
      case 'nominee_disclosure': {
        if (!ownership) break
        for (const nominee of ownership.nominees) {
          requireVerified(check, nominee.nomineeId, `a nominee in ${name(nominee.entityId)}`)
          toScreen.set(nominee.nomineeId, 'a nominee')
          if (nominee.ownerId === null) {
            add(
              check,
              nominee.nomineeId,
              `${name(nominee.nomineeId)} holds a stake in ${name(nominee.entityId)} as a nominee. Record and verify the owner behind them.`,
            )
          } else {
            requireVerified(check, nominee.ownerId, `the owner behind nominee ${name(nominee.nomineeId)}`)
            toScreen.set(nominee.ownerId, 'the owner behind a nominee')
          }
        }
        break
      }
      case 'arrangement_parties': {
        for (const trust of arrangements) checkArrangement(check, trust)
        break
      }
      case 'sanctions_screening':
      case 'source_of_funds':
      case 'source_of_wealth':
        // Handled below, once everyone behind the customer is known.
        break
    }
  }

  // A customer that is not itself an arrangement has no arrangement_parties
  // check of its own; the arrangements behind it are asked here.
  if (root.kind !== 'legal_arrangement' && arrangementCheck) {
    for (const trust of arrangements) checkArrangement(arrangementCheck, trust)
  }

  for (const check of checks) {
    const spec = check.spec
    if (spec.kind === 'sanctions_screening') {
      for (const [partyId, role] of toScreen) {
        const node = nodes.get(partyId)
        if (!node) continue
        const covered = new Set(node.screening?.listsCovered ?? [])
        const lacking = spec.requiredLists.filter((list) => !covered.has(list.id))
        if (lacking.length > 0) {
          const lists = lacking.map((list) => list.name).join(' and the ')
          add(check, partyId, `Screen ${name(partyId)}, ${role}, against the ${lists}.`)
        }
      }
    } else if (spec.kind === 'source_of_funds') {
      if (!root.sourceOfFunds?.verified) add(check, root.id, `Verify the source of funds of ${name(root.id)}.`)
    } else if (spec.kind === 'source_of_wealth') {
      // Only the categories the pack names make the check apply on their own.
      // For the others it applies once the customer is rated high.
      const pepInvolved = [...toScreen.keys()].some((id) => {
        const category = nodes.get(id)?.pep?.category
        return category !== undefined && spec.pepCategories.includes(category)
      })
      const applies = check.appliesWhen === 'always' || root.highRisk === true || pepInvolved
      if (applies && !root.sourceOfWealth?.verified) {
        const why = pepInvolved ? 'a politically exposed person is involved' : 'the customer is high risk'
        add(check, root.id, `Verify the source of wealth of ${name(root.id)}, because ${why}.`)
      }
    }
  }

  const toAssess: MissingItem[] = []
  const together = ownership?.aggregateBelowThreshold
  if (together && ownershipCheck && threshold !== null) {
    toAssess.push({
      checkId: ownershipCheck.id,
      partyId: root.id,
      text: `${together.partyIds.length} people each hold less than ${percent(threshold)} of ${name(root.id)} but ${percent(together.totalPercent)} between them: ${together.partyIds.map(name).join(', ')}. Assess whether any of them own or control it together, for example as a family.`,
      source: ownershipCheck.source,
    })
  }

  return { partyId: root.id, complete: missing.length === 0, missing, toAssess, ownership }
}

/**
 * Every legal arrangement reachable from the customer through recorded
 * links, the customer first when it is one. Loops are walked once.
 */
function arrangementsBehind(graph: PartyGraph, nodes: Map<string, PartyNode>): PartyNode[] {
  const found: PartyNode[] = []
  const visited = new Set<string>()
  const queue = [graph.rootId]
  while (queue.length > 0) {
    const id = queue.shift() as string
    if (visited.has(id)) continue
    visited.add(id)
    const node = nodes.get(id)
    if (node?.kind === 'legal_arrangement') found.push(node)
    for (const link of graph.links) {
      if (link.entityId === id && !visited.has(link.holderId)) queue.push(link.holderId)
      if (link.entityId === id && link.nomineeForId !== undefined && !visited.has(link.nomineeForId)) queue.push(link.nomineeForId)
    }
  }
  return found
}

function problemParty(problem: TraceProblem): string {
  return problem.kind === 'nominee_owner_missing' ? problem.nomineeId : problem.entityId
}

function problemText(problem: TraceProblem, name: (id: string) => string, threshold: number): string {
  switch (problem.kind) {
    case 'no_owners_recorded':
      return `No owners are recorded for ${name(problem.entityId)}. Record who owns or controls it, down to natural persons.`
    case 'unrecorded_stake':
      return `${percent(problem.unrecordedPercent)} of ${name(problem.entityId)} has no recorded owner. That is enough to hide someone who holds ${percent(threshold)} or more of the customer. Record the remaining owners.`
    case 'percent_missing':
      return `The stake ${name(problem.holderId)} holds in ${name(problem.entityId)} is not recorded. Record the percentage.`
    case 'percent_invalid':
      return `The stake recorded for ${name(problem.holderId)} in ${name(problem.entityId)} is not a percentage from 0 to 100, so it was not counted. Correct the percentage.`
    case 'shares_over_100':
      return `The shares recorded for ${name(problem.entityId)} add up to ${percent(problem.recordedPercent)}, which is more than the whole. Correct the ownership records.`
    case 'unknown_party':
      return `${problem.partyId} is named as an owner of ${name(problem.entityId)} but has no record. Add the party.`
    case 'ownership_loop':
      return `The recorded ownership loops back to ${name(problem.entityId)}, so it cannot be traced to a natural person. Correct the ownership records.`
    case 'nominee_owner_missing':
      return `${name(problem.nomineeId)} holds a stake in ${name(problem.entityId)} as a nominee and the owner behind them is not recorded. Record the owner.`
  }
}
