// Ownership tracing. Walks a party graph from the customer to the natural
// persons behind it, through every layer.
//
// Method, stated plainly because the guidance does not give the arithmetic:
// an indirect stake is the product of the stakes along the chain, and stakes
// that reach the same person by different chains are added up. Shares and
// voting rights held by one holder in one entity are not added together: the
// larger of the two is used. A stake held by a nominee is traced on to the
// person the nominee holds for. A loop in the records stops that branch and is
// reported, so a loop can never hang the walk.
//
// A party of a trust or similar arrangement (trustee, settlor, beneficiary,
// protector) holds no stake: the arrangement is traced to each of them as
// control by other means, with no percentage. The sources ask for every one
// of them to be identified and verified, with "the powers and authorities
// granted ultimate effective control over the arrangement" (DG-204, ER-058),
// and for the beneficial owner of a legal person that is a party to the
// arrangement (ER-059), which the walk on through a company trustee gives.

import { isArrangementRole } from '../sectors/types'
import type { PartyGraph, PartyLink, PartyNode } from './types'

export interface TracedOwner {
  partyId: string
  /** Effective stake in the customer held through shares or voting rights, as a percentage. */
  effectivePercent: number
  /** Stake in the customer the person directs through control by other means, as a percentage. */
  controlledPercent: number
  /** True when control by other means, not the person's own stake, reaches the threshold. */
  byControl: boolean
  /** Each chain from the customer to the person, as party ids. */
  paths: string[][]
}

export interface TracedNominee {
  nomineeId: string
  /** The party the nominee holds for. Null when it is not recorded. */
  ownerId: string | null
  entityId: string
}

export type TraceProblem =
  | { kind: 'no_owners_recorded'; entityId: string }
  | { kind: 'unrecorded_stake'; entityId: string; unrecordedPercent: number; effectivePercent: number }
  | { kind: 'percent_missing'; entityId: string; holderId: string }
  /** A recorded percentage that is not a number from 0 to 100. It is not counted. */
  | { kind: 'percent_invalid'; entityId: string; holderId: string }
  /** The recorded shares of one entity add up to more than 100%. */
  | { kind: 'shares_over_100'; entityId: string; recordedPercent: number }
  | { kind: 'unknown_party'; entityId: string; partyId: string }
  | { kind: 'ownership_loop'; entityId: string; path: string[] }
  | { kind: 'nominee_owner_missing'; entityId: string; nomineeId: string }

export interface OwnershipTrace {
  /** Natural persons at or above the threshold, or with control by other means. */
  beneficialOwners: TracedOwner[]
  /** Natural persons found below the threshold. */
  belowThreshold: TracedOwner[]
  nominees: TracedNominee[]
  /** Entity layers from the customer down, the customer included. 0 for an individual. */
  layers: number
  /**
   * Set when nobody below the threshold reaches it alone but together they do.
   * The guidance asks for common ownership or control to be assessed in
   * aggregate (DG-202). The engine cannot know who acts together, so it adds
   * nobody to the owners: the officer assesses it.
   */
  aggregateBelowThreshold: { partyIds: string[]; totalPercent: number } | null
  problems: TraceProblem[]
}

const EPSILON = 1e-9

function isOwnershipLink(link: PartyLink): boolean {
  if (link.controlBasis === 'senior_managing_official') return false
  if (link.controlBasis !== undefined) return true
  if (isArrangementRole(link.role)) return true
  // An owner or shareholder with no percentage recorded is still an owner.
  // It is kept so the missing percentage is reported, not dropped in silence.
  return link.role === 'owner' || link.role === 'shareholder'
}

function validPercent(value: number): boolean {
  return Number.isFinite(value) && value >= 0 && value <= 100
}

interface Holding {
  holderId: string
  nominee: boolean
  nomineeForId?: string
  shares: number
  voting: number
  control: boolean
  percentMissing: boolean
  percentInvalid: boolean
}

function holdingsOf(links: PartyLink[]): Holding[] {
  const byKey = new Map<string, Holding>()
  for (const link of links) {
    const key = `${link.holderId}|${link.isNominee ? `n:${link.nomineeForId ?? ''}` : ''}`
    const holding = byKey.get(key) ?? {
      holderId: link.holderId,
      nominee: link.isNominee === true,
      nomineeForId: link.nomineeForId,
      shares: 0,
      voting: 0,
      control: false,
      percentMissing: false,
      percentInvalid: false,
    }
    if (link.controlBasis === 'other_control' || (link.controlBasis === undefined && isArrangementRole(link.role))) {
      holding.control = true
    } else if (link.ownershipPercent === undefined) {
      holding.percentMissing = true
    } else if (!validPercent(link.ownershipPercent)) {
      holding.percentInvalid = true
    } else if (link.controlBasis === 'voting_rights') {
      holding.voting += link.ownershipPercent
    } else {
      holding.shares += link.ownershipPercent
    }
    byKey.set(key, holding)
  }
  return [...byKey.values()]
}

export function traceOwnership(graph: PartyGraph, thresholdPercent: number): OwnershipTrace {
  const nodes = new Map<string, PartyNode>(graph.parties.map((party) => [party.id, party]))
  const linksByEntity = new Map<string, PartyLink[]>()
  for (const link of graph.links) {
    if (!isOwnershipLink(link)) continue
    const list = linksByEntity.get(link.entityId) ?? []
    list.push(link)
    linksByEntity.set(link.entityId, list)
  }

  const people = new Map<string, TracedOwner>()
  const nominees: TracedNominee[] = []
  const problems: TraceProblem[] = []
  const seenProblems = new Set<string>()
  let layers = 0

  function report(problem: TraceProblem): void {
    const key = JSON.stringify(problem.kind === 'ownership_loop' ? { kind: problem.kind, entityId: problem.entityId } : problem)
    if (seenProblems.has(key)) return
    seenProblems.add(key)
    problems.push(problem)
  }

  function reach(personId: string, fraction: number, viaControl: boolean, path: string[]): void {
    const person = people.get(personId) ?? {
      partyId: personId,
      effectivePercent: 0,
      controlledPercent: 0,
      byControl: false,
      paths: [],
    }
    if (viaControl) person.controlledPercent += fraction * 100
    else person.effectivePercent += fraction * 100
    person.paths.push(path)
    people.set(personId, person)
  }

  function walk(entityId: string, fraction: number, viaControl: boolean, path: string[]): void {
    layers = Math.max(layers, path.length)
    const holdings = holdingsOf(linksByEntity.get(entityId) ?? [])
    if (holdings.length === 0) {
      report({ kind: 'no_owners_recorded', entityId })
      return
    }
    const recordedShares = holdings.reduce((sum, holding) => sum + holding.shares, 0)
    const unrecorded = 100 - recordedShares
    if (recordedShares > 100 + EPSILON) report({ kind: 'shares_over_100', entityId, recordedPercent: recordedShares })
    if (recordedShares > 0 && (fraction * unrecorded) + EPSILON >= thresholdPercent) {
      report({ kind: 'unrecorded_stake', entityId, unrecordedPercent: unrecorded, effectivePercent: fraction * unrecorded })
    }
    for (const holding of holdings) {
      if (holding.percentMissing) report({ kind: 'percent_missing', entityId, holderId: holding.holderId })
      if (holding.percentInvalid) report({ kind: 'percent_invalid', entityId, holderId: holding.holderId })
      if (!nodes.has(holding.holderId)) {
        report({ kind: 'unknown_party', entityId, partyId: holding.holderId })
        continue
      }
      let targetId = holding.holderId
      if (holding.nominee) {
        if (!nominees.some((n) => n.nomineeId === holding.holderId && n.entityId === entityId && n.ownerId === (holding.nomineeForId ?? null))) {
          nominees.push({ nomineeId: holding.holderId, ownerId: holding.nomineeForId ?? null, entityId })
        }
        if (holding.nomineeForId === undefined) {
          report({ kind: 'nominee_owner_missing', entityId, nomineeId: holding.holderId })
          continue
        }
        targetId = holding.nomineeForId
      }
      const target = nodes.get(targetId)
      if (!target) {
        report({ kind: 'unknown_party', entityId, partyId: targetId })
        continue
      }
      // Capped at the whole entity, so bad records cannot inflate a stake.
      const stake = Math.min(100, Math.max(holding.shares, holding.voting)) / 100
      // A holder can reach the customer two ways through one entity: by its
      // stake, and by control through other means. Control of an entity
      // carries the whole of that entity's stake, because the controller
      // directs it.
      const routes: { fraction: number; viaControl: boolean }[] = []
      if (stake > 0) routes.push({ fraction: fraction * stake, viaControl })
      if (holding.control) routes.push({ fraction, viaControl: true })
      for (const route of routes) {
        if (target.kind === 'individual') {
          reach(target.id, route.fraction, route.viaControl, [...path, target.id])
        } else if (path.includes(target.id)) {
          report({ kind: 'ownership_loop', entityId: target.id, path: [...path, target.id] })
        } else {
          walk(target.id, route.fraction, route.viaControl, [...path, target.id])
        }
      }
    }
  }

  const root = nodes.get(graph.rootId)
  if (!root) report({ kind: 'unknown_party', entityId: graph.rootId, partyId: graph.rootId })
  else if (root.kind !== 'individual') walk(root.id, 1, false, [root.id])

  const all = [...people.values()].sort(
    (a, b) =>
      Math.max(b.effectivePercent, b.controlledPercent) - Math.max(a.effectivePercent, a.controlledPercent) ||
      (a.partyId < b.partyId ? -1 : a.partyId > b.partyId ? 1 : 0),
  )
  for (const person of all) person.byControl = person.controlledPercent + EPSILON >= thresholdPercent
  const isOwner = (person: TracedOwner): boolean =>
    person.byControl || person.effectivePercent + EPSILON >= thresholdPercent
  const below = all.filter((person) => !isOwner(person))
  const belowTotal = below.reduce((sum, person) => sum + person.effectivePercent, 0)
  return {
    beneficialOwners: all.filter(isOwner),
    belowThreshold: below,
    nominees,
    layers,
    aggregateBelowThreshold:
      below.length > 1 && belowTotal + EPSILON >= thresholdPercent
        ? { partyIds: below.map((person) => person.partyId), totalPercent: belowTotal }
        : null,
    problems,
  }
}
