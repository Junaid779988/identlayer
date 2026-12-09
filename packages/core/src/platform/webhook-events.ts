/**
 * Which webhook events exist, and how they are found.
 *
 * Only four events exist, each one something an agent already sees in the
 * workspace: a deal started, a party handed in their checks, a party's
 * status changed (in the agent's words), a payment recorded. There is no
 * event for anything an officer does or finds: a screening, a match, a
 * rating, a hold, a report. A deal's outcome reaches the CRM only as the
 * agent's `cleared` or `declined`, inside the deal when it is read.
 *
 * Events are found by comparing two snapshots of what the API client can
 * read (its deals, their parties' agent status and their payments). The
 * snapshot is built from the same agent view as every API answer, so a
 * webhook can say no more than a GET would.
 */
import type { AgentPartyStage } from '../engine/agentProgress'
import type { ApiDeal, ApiParty, ApiPayment } from './api-resources'

export const WEBHOOK_EVENT_TYPES = ['deal.created', 'party.link_completed', 'party.status_changed', 'payment.recorded'] as const
export type WebhookEventType = (typeof WEBHOOK_EVENT_TYPES)[number]

export function isWebhookEventType(value: unknown): value is WebhookEventType {
  return typeof value === 'string' && (WEBHOOK_EVENT_TYPES as readonly string[]).includes(value)
}

export interface PartySnapshot {
  status: AgentPartyStage
  /** Status and steps together: a change to either is a status change. */
  signature: string
}

export interface DealSnapshot {
  parties: Record<string, PartySnapshot>
  payments: string[]
}

export interface WebhookSnapshot {
  deals: Record<string, DealSnapshot>
}

export const EMPTY_WEBHOOK_SNAPSHOT: WebhookSnapshot = { deals: {} }

export function partySignature(party: ApiParty): string {
  const s = party.steps
  return [party.status, s.identity, s.owners, s.sourceOfFunds, s.screening, String(party.stepsDone), String(party.stepsTotal)].join('|')
}

export function snapshotOf(deals: readonly { deal: ApiDeal; payments: readonly ApiPayment[] }[]): WebhookSnapshot {
  const snapshot: WebhookSnapshot = { deals: {} }
  for (const { deal, payments } of deals) {
    const parties: Record<string, PartySnapshot> = {}
    for (const party of deal.parties) parties[party.id] = { status: party.status, signature: partySignature(party) }
    snapshot.deals[deal.id] = { parties, payments: payments.map((payment) => payment.id).sort() }
  }
  return snapshot
}

export type WebhookEventData =
  | { type: 'deal.created'; data: { deal: ApiDeal } }
  | { type: 'party.link_completed'; data: { dealId: string; party: ApiParty } }
  | { type: 'party.status_changed'; data: { dealId: string; party: ApiParty; previousStatus: AgentPartyStage | null } }
  | { type: 'payment.recorded'; data: { dealId: string; payment: ApiPayment } }

/**
 * The events between two snapshots, in a stable order: deals by creation,
 * then within each deal its payments and its parties. A party on a deal
 * that is new in this snapshot is part of `deal.created`, not an event of
 * its own.
 */
export function diffWebhookSnapshots(previous: WebhookSnapshot, current: readonly { deal: ApiDeal; payments: readonly ApiPayment[] }[]): WebhookEventData[] {
  const events: WebhookEventData[] = []
  const ordered = [...current].sort((a, b) => (a.deal.createdAt < b.deal.createdAt ? -1 : a.deal.createdAt > b.deal.createdAt ? 1 : a.deal.id < b.deal.id ? -1 : 1))
  for (const { deal, payments } of ordered) {
    const before = previous.deals[deal.id]
    if (before === undefined) {
      events.push({ type: 'deal.created', data: { deal } })
      for (const payment of payments) events.push({ type: 'payment.recorded', data: { dealId: deal.id, payment } })
      continue
    }
    const seenPayments = new Set(before.payments)
    for (const payment of [...payments].sort((a, b) => (a.recordedAt < b.recordedAt ? -1 : a.recordedAt > b.recordedAt ? 1 : 0))) {
      if (!seenPayments.has(payment.id)) events.push({ type: 'payment.recorded', data: { dealId: deal.id, payment } })
    }
    for (const party of deal.parties) {
      const was = before.parties[party.id]
      if (was !== undefined && was.signature === partySignature(party)) continue
      if (party.status === 'with_compliance' && was?.status !== 'with_compliance') events.push({ type: 'party.link_completed', data: { dealId: deal.id, party } })
      events.push({ type: 'party.status_changed', data: { dealId: deal.id, party, previousStatus: was?.status ?? null } })
    }
  }
  return events
}

export interface WebhookEnvelope {
  id: string
  object: 'event'
  type: WebhookEventType
  apiVersion: 'v1'
  createdAt: string
  data: WebhookEventData['data']
}

export function webhookEnvelope(event: WebhookEventData, id: string, createdAt: string): WebhookEnvelope {
  return { id, object: 'event', type: event.type, apiVersion: 'v1', createdAt, data: event.data }
}
