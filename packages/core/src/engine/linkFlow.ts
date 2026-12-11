// The party link flow as pure rules: which steps a link holder walks, which
// one comes next, and what is still to declare about who owns a company.
//
// Nothing here is a regulatory rule of its own. The steps follow the brief
// (section 7.3). The ownership threshold and the fallback to a senior
// managing official are passed in from the sector pack's required checks, so
// this file states no number.

import type { ArrangementRole } from '../sectors/types'
import { traceOwnership } from './ownership'
import type { OwnershipTrace } from './ownership'
import type { PartyGraph } from './types'

/**
 * Who the link holder is on the record, in words every sector shares
 * (country limits pass, 11 December 2026): `customer` is the business's own
 * customer or client (the deal side `buyer` in the data model, which a
 * dealer's sale and an engagement also record), `seller` the other side of a
 * real estate deal, and `owner` someone a company named through its own link.
 * It reaches the link page's payload, so it carries no sector's word.
 */
export type LinkFlowRole = 'customer' | 'seller' | 'owner'

export const LINK_FLOW_STEPS = ['consent', 'identity', 'owners', 'funds', 'review'] as const
export type LinkFlowStepId = (typeof LINK_FLOW_STEPS)[number]

export interface LinkFlowShape {
  role: LinkFlowRole
  /** True for a company or an arrangement whose pack asks for its owners. */
  ownershipRequired: boolean
  /** True when the pack asks this kind of party for its source of funds. */
  fundsRequired: boolean
}

/**
 * The steps in order (brief 7.3): consent, identity, owners for a company,
 * source of funds, then review. Someone named as an owner proves who they
 * are and nothing else: the funds belong to the customer, not to them.
 */
export function linkFlowSteps(shape: LinkFlowShape): LinkFlowStepId[] {
  const steps: LinkFlowStepId[] = ['consent', 'identity']
  if (shape.ownershipRequired) steps.push('owners')
  if (shape.fundsRequired && shape.role !== 'owner') steps.push('funds')
  steps.push('review')
  return steps
}

/**
 * Where an identity check stands for the person doing it.
 * - `open`: not started.
 * - `pending`: with the provider. The person can carry on.
 * - `retry`: it did not pass and the provider lets them try again.
 * - `failed`: it did not pass and trying again will not help. The person can
 *   still finish the other steps, so the flow never dead-ends.
 * - `passed`
 */
export type LinkIdentityState = 'open' | 'pending' | 'retry' | 'failed' | 'passed'

export interface LinkVerification {
  status: string
  reviewAnswer: string | null
  /** The provider's word on a check that did not pass: `RETRY` or `FINAL`. Absent when it gave none. */
  rejectType?: string | null | undefined
  createdAt: string
}

/** The newest row. Rows written in the same instant keep the order they were stored in, so the later one wins. */
export function latestVerification<T extends { createdAt: string }>(rows: readonly T[]): T | undefined {
  let latest: T | undefined
  for (const row of rows) if (latest === undefined || row.createdAt >= latest.createdAt) latest = row
  return latest
}

export function linkIdentityState(verifications: readonly LinkVerification[]): LinkIdentityState {
  if (verifications.some((row) => row.status === 'completed' && row.reviewAnswer === 'GREEN')) return 'passed'
  const latest = latestVerification(verifications)
  if (latest === undefined) return 'open'
  if (latest.status !== 'completed') return 'pending'
  if (latest.reviewAnswer === 'RED') return latest.rejectType === 'FINAL' ? 'failed' : 'retry'
  return 'pending'
}

export interface LinkFlowProgress {
  consent: boolean
  identity: LinkIdentityState
  /** Ignored when the flow has no owners step. */
  ownersComplete: boolean
  /** How many sources of funds the party has declared. Ignored when the flow has no funds step. */
  fundsDeclared: number
}

/** True when the person has nothing more to do on a step. `review` is never done: submitting closes the link. */
export function linkStepDone(step: LinkFlowStepId, progress: LinkFlowProgress): boolean {
  switch (step) {
    case 'consent':
      return progress.consent
    case 'identity':
      return progress.identity === 'passed' || progress.identity === 'pending' || progress.identity === 'failed'
    case 'owners':
      return progress.ownersComplete
    case 'funds':
      return progress.fundsDeclared > 0
    case 'review':
      return false
  }
}

/** The first step still open, in order. `review` once everything before it is done. */
export function nextLinkStep(steps: readonly LinkFlowStepId[], progress: LinkFlowProgress): LinkFlowStepId {
  return steps.find((step) => !linkStepDone(step, progress)) ?? 'review'
}

/** A link can be submitted only from the review step: every step before it is done. */
export function canSubmitLink(steps: readonly LinkFlowStepId[], progress: LinkFlowProgress): boolean {
  return nextLinkStep(steps, progress) === 'review'
}

export type OwnershipNeed =
  /** A company in the tree has no owners listed. */
  | { kind: 'owners_missing'; entityId: string }
  /** Nobody listed reaches the threshold, so the person who runs the customer is asked for. */
  | { kind: 'managing_official_missing'; entityId: string }
  /** Part of a company has no owner listed. Shown as a prompt: the holders may all be below the threshold. */
  | { kind: 'stake_unrecorded'; entityId: string; unrecordedPercent: number }
  /** The records disagree with themselves. The link holder cannot correct them, so it never blocks. */
  | { kind: 'records_need_correcting'; entityId: string }

export interface OwnershipToDeclare {
  /** True when nothing in `blocking` is left. */
  complete: boolean
  /** What the link holder must add before the owners step is done. */
  blocking: OwnershipNeed[]
  /** Prompts that do not hold the step up. */
  notes: OwnershipNeed[]
  trace: OwnershipTrace
}

/**
 * What the holder of a company's link still has to tell us about who owns it.
 *
 * The step is done when every company in the tree has owners listed, down to
 * people, and either somebody reaches the threshold or, where the pack asks
 * for one, a senior managing official of the customer is named. A customer
 * with no owners listed and an official named is also done: the holder has
 * said nobody reaches the threshold. The officer still sees the full
 * cddCompleteness() answer, which is stricter.
 */
export function ownershipToDeclare(
  graph: PartyGraph,
  thresholdPercent: number,
  options: { managingOfficialAccepted: boolean },
): OwnershipToDeclare {
  const trace = traceOwnership(graph, thresholdPercent)
  const kinds = new Map(graph.parties.map((party) => [party.id, party.kind]))
  const officialNamed = graph.links.some(
    (link) => link.entityId === graph.rootId && link.controlBasis === 'senior_managing_official' && kinds.get(link.holderId) === 'individual',
  )
  const blocking: OwnershipNeed[] = []
  const notes: OwnershipNeed[] = []
  for (const problem of trace.problems) {
    switch (problem.kind) {
      case 'no_owners_recorded':
        if (problem.entityId === graph.rootId && options.managingOfficialAccepted && officialNamed) break
        blocking.push({ kind: 'owners_missing', entityId: problem.entityId })
        break
      case 'unrecorded_stake':
        notes.push({ kind: 'stake_unrecorded', entityId: problem.entityId, unrecordedPercent: problem.unrecordedPercent })
        break
      default:
        if (!notes.some((note) => note.kind === 'records_need_correcting' && note.entityId === problem.entityId)) {
          notes.push({ kind: 'records_need_correcting', entityId: problem.entityId })
        }
    }
  }
  if (blocking.length === 0 && trace.beneficialOwners.length === 0 && options.managingOfficialAccepted && !officialNamed) {
    blocking.push({ kind: 'managing_official_missing', entityId: graph.rootId })
  }
  return { complete: blocking.length === 0, blocking, notes, trace }
}

/**
 * What the holder of a trust's link still has to tell us about the people
 * behind it (trusts pass, 11 December 2026): each role the pack's
 * arrangement_parties check requires (ER-058, DG-204) with nobody recorded
 * in it directly beneath the trust. Beneficiaries are also met by a class of
 * beneficiaries recorded on the trust (`beneficiaryClassRecorded`). The roles
 * come from the pack, so this file names none as required.
 */
export interface ArrangementToDeclare {
  complete: boolean
  /** Required roles with nobody recorded, in the pack's order. */
  missingRoles: ArrangementRole[]
}

export function arrangementToDeclare(graph: PartyGraph, requiredRoles: readonly ArrangementRole[]): ArrangementToDeclare {
  const root = graph.parties.find((party) => party.id === graph.rootId)
  const recorded = new Set(graph.links.filter((link) => link.entityId === graph.rootId).map((link) => link.role))
  const missingRoles = requiredRoles.filter((role) => !recorded.has(role) && !(role === 'beneficiary' && root?.beneficiaryClassRecorded === true))
  return { complete: missingRoles.length === 0, missingRoles }
}
