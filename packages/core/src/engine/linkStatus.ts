// The buyer's status page after they send their details (brief 7.3: "After
// submitting, the buyer gets a status page"; 7.6, the buyer link's "status"
// screen).
//
// It shows the person their own progress and nothing else: which of their
// steps they sent, and, for a company, which of the owners it named still have
// to finish their own link. It never shows an outcome, a risk rating, a hold,
// a match, a decision or anything about a report (CLAUDE.md rule 3).
//
// That is enforced here, not only on the screen: every input below is a fact
// about something the person or an owner did themselves (a link used, a
// consent given, an identity check started). A party's status is not an
// input, because an officer's decision or a hold writes it. So the view
// cannot move when compliance acts, and a test sweeps every hold and decision
// state to prove it (apps/compliance src/server/usecases/linkStatus.test.ts).

import type { LinkFlowStepId } from './linkFlow'

/** How far an owner has got with their own link. Never more than this. */
export type OwnerLinkProgress = 'waiting' | 'started' | 'sent'

/** What an owner did themselves. Nothing here is written by an officer or the provider's answer. */
export interface OwnerLinkFacts {
  /** One of their links was used to send their details. */
  sent: boolean
  /** They agreed to the checks through their own link. */
  consentGiven: boolean
  /** They started an identity check through their own link. */
  identityStarted: boolean
}

export function ownerLinkProgress(facts: OwnerLinkFacts): OwnerLinkProgress {
  if (facts.sent) return 'sent'
  if (facts.consentGiven || facts.identityStarted) return 'started'
  return 'waiting'
}

export type LinkStatusStep = Exclude<LinkFlowStepId, 'review'>

export interface LinkStatusOwner {
  /** A key for the list. Not an id from the record: the position in the list. */
  key: string
  displayName: string
  /** The company they were named for, for a company that owns part of the customer. */
  forEntity: string | null
  progress: OwnerLinkProgress
}

/** Everything the status page receives. Add nothing here that compliance can change. */
export interface LinkStatusView {
  organisation: string
  /** The person's own name, as they gave it or the agent typed it. */
  name: string
  /** When they sent their details. */
  sentAt: string
  /** The steps they sent, in the order they walked them. All of them are sent: a link is used only once every step is done. */
  stepsSent: LinkStatusStep[]
  /** Individual owners named beneath the customer, each with how far they got. Empty for a person. */
  owners: LinkStatusOwner[]
  /** How many of those still have to send their details. */
  ownersToFinish: number
}

export interface LinkStatusInput {
  organisation: string
  name: string
  sentAt: string
  steps: readonly LinkFlowStepId[]
  owners: ReadonlyArray<{ displayName: string; forEntity: string | null; facts: OwnerLinkFacts }>
}

const LINK_STATUS_KEYS = ['organisation', 'name', 'sentAt', 'stepsSent', 'owners', 'ownersToFinish'] as const
const OWNER_KEYS = ['key', 'displayName', 'forEntity', 'progress'] as const

/** Build the view from the person's own facts. The shape is fixed: nothing passed in beyond these fields reaches it. */
export function linkStatusView(input: LinkStatusInput): LinkStatusView {
  const owners = input.owners.map(
    (owner, index): LinkStatusOwner => ({
      key: `owner-${index + 1}`,
      displayName: owner.displayName,
      forEntity: owner.forEntity,
      progress: ownerLinkProgress(owner.facts),
    }),
  )
  return {
    organisation: input.organisation,
    name: input.name,
    sentAt: input.sentAt,
    stepsSent: input.steps.filter((step): step is LinkStatusStep => step !== 'review'),
    owners,
    ownersToFinish: owners.filter((owner) => owner.progress !== 'sent').length,
  }
}

/**
 * True when a value has exactly the status view's shape and nothing more. The
 * use-case checks its answer with this before returning it, so a field added
 * by mistake fails closed instead of reaching the buyer.
 */
export function isLinkStatusView(value: unknown): value is LinkStatusView {
  if (typeof value !== 'object' || value === null) return false
  const record = value as Record<string, unknown>
  if (Object.keys(record).sort().join() !== [...LINK_STATUS_KEYS].sort().join()) return false
  if (typeof record['organisation'] !== 'string' || typeof record['name'] !== 'string' || typeof record['sentAt'] !== 'string') return false
  if (typeof record['ownersToFinish'] !== 'number') return false
  const steps = record['stepsSent']
  if (!Array.isArray(steps) || !steps.every((step) => step === 'consent' || step === 'identity' || step === 'owners' || step === 'funds')) return false
  const owners = record['owners']
  if (!Array.isArray(owners)) return false
  return owners.every((owner: unknown) => {
    if (typeof owner !== 'object' || owner === null) return false
    const row = owner as Record<string, unknown>
    if (Object.keys(row).sort().join() !== [...OWNER_KEYS].sort().join()) return false
    return (
      typeof row['key'] === 'string' &&
      typeof row['displayName'] === 'string' &&
      (row['forEntity'] === null || typeof row['forEntity'] === 'string') &&
      (row['progress'] === 'waiting' || row['progress'] === 'started' || row['progress'] === 'sent')
    )
  })
}
