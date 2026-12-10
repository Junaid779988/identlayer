/**
 * What the API returns for a deal, a party, a payment and a link. Each
 * serialiser copies named fields from the agent's view of a record and
 * nothing else, so a field added to the agent view later does not reach the
 * API by accident, and nothing the agent view does not hold can reach it.
 *
 * The words are exactly the agent's (dealStatusForAgent and the workspace):
 * a deal is `with_compliance`, `cleared` or `declined`; a party's status is
 * its stage. A party with a report draft and one without read the same.
 */
import type { AgentDealNext, AgentPartyStage, AgentWaitingOn } from '../engine/agentProgress'
import { normalisePaymentMethods } from '../engine/payment-methods'
import type { PaymentMethod } from '../sectors/types'

export type ApiStepState = 'done' | 'open' | 'try_again' | 'not_needed'
export type ApiDealStatus = 'with_compliance' | 'cleared' | 'declined'

/** The agent's view of a party, as the workspace builds it (AgentPartyCard). */
export interface AgentPartySource {
  partyId: string
  displayName: string
  side: 'buyer' | 'seller'
  kind: 'individual' | 'company' | 'legal_arrangement'
  steps: { identity: ApiStepState; owners: ApiStepState; sourceOfFunds: ApiStepState; screening: ApiStepState }
  stepsDone: number
  stepsTotal: number
  stage: AgentPartyStage
  waitingOn: Exclude<AgentWaitingOn, 'nobody'>
  link: { sentAt: string; expiresAt: string; open: boolean } | null
}

/** The agent's view of a deal (AgentDealSummary). */
export interface AgentDealSource {
  dealId: string
  type: 'sale' | 'purchase'
  emirate: string | null
  community: string | null
  unit: string | null
  reference: string | null
  tenure: 'freehold' | 'leasehold' | 'other' | 'unknown'
  priceAed: number | null
  /** How the client expects the deal to be paid, in core's order (PAYMENT_METHODS, engine/payment-methods.ts). */
  expectedPaymentMethods: readonly PaymentMethod[]
  status: ApiDealStatus
  next: AgentDealNext
  waitingOn: AgentWaitingOn
  parties: readonly AgentPartySource[]
  createdAt: string
}

export interface ApiParty {
  object: 'party'
  id: string
  displayName: string
  side: 'buyer' | 'seller'
  kind: 'individual' | 'company' | 'legal_arrangement'
  status: AgentPartyStage
  waitingOn: Exclude<AgentWaitingOn, 'nobody'>
  steps: { identity: ApiStepState; owners: ApiStepState; sourceOfFunds: ApiStepState; screening: ApiStepState }
  stepsDone: number
  stepsTotal: number
  link: { sentAt: string; expiresAt: string; open: boolean } | null
}

export interface ApiDeal {
  object: 'deal'
  id: string
  type: 'sale' | 'purchase'
  emirate: string | null
  community: string | null
  unit: string | null
  reference: string | null
  tenure: 'freehold' | 'leasehold' | 'other' | 'unknown'
  priceAed: number | null
  /** The expected payment methods written when the deal was created (CreateDeal), in core's order. Agent words: nothing from compliance. */
  expectedPaymentMethods: PaymentMethod[]
  status: ApiDealStatus
  next: AgentDealNext
  waitingOn: AgentWaitingOn
  parties: ApiParty[]
  createdAt: string
}

export interface ApiPayment {
  object: 'payment'
  id: string
  dealId: string
  method: 'bank_transfer' | 'cheque' | 'cash' | 'virtual_asset' | 'mortgage' | 'other'
  amountAed: number
  paidOn: string | null
  recordedAt: string
}

export interface ApiLink {
  object: 'link'
  id: string
  partyId: string
  dealId: string | null
  url: string
  expiresAt: string
}

export function toApiParty(source: AgentPartySource): ApiParty {
  return {
    object: 'party',
    id: source.partyId,
    displayName: source.displayName,
    side: source.side,
    kind: source.kind,
    status: source.stage,
    waitingOn: source.waitingOn,
    steps: {
      identity: source.steps.identity,
      owners: source.steps.owners,
      sourceOfFunds: source.steps.sourceOfFunds,
      screening: source.steps.screening,
    },
    stepsDone: source.stepsDone,
    stepsTotal: source.stepsTotal,
    link: source.link === null ? null : { sentAt: source.link.sentAt, expiresAt: source.link.expiresAt, open: source.link.open },
  }
}

export function toApiDeal(source: AgentDealSource): ApiDeal {
  return {
    object: 'deal',
    id: source.dealId,
    type: source.type,
    emirate: source.emirate,
    community: source.community,
    unit: source.unit,
    reference: source.reference,
    tenure: source.tenure,
    priceAed: source.priceAed,
    expectedPaymentMethods: normalisePaymentMethods(source.expectedPaymentMethods),
    status: source.status,
    next: source.next,
    waitingOn: source.waitingOn,
    parties: source.parties.map(toApiParty),
    createdAt: source.createdAt,
  }
}

export function toApiPayment(source: { id: string; dealId: string; method: ApiPayment['method']; amountAed: number; paidOn: string | null; recordedAt: string }): ApiPayment {
  return { object: 'payment', id: source.id, dealId: source.dealId, method: source.method, amountAed: source.amountAed, paidOn: source.paidOn, recordedAt: source.recordedAt }
}

export function toApiLink(source: { linkId: string; partyId: string; dealId: string | null; url: string; expiresAt: string }): ApiLink {
  return { object: 'link', id: source.linkId, partyId: source.partyId, dealId: source.dealId, url: source.url, expiresAt: source.expiresAt }
}

/** Every key an API party or deal may hold. Tests compare real answers against these lists. */
export const API_PARTY_KEYS = ['object', 'id', 'displayName', 'side', 'kind', 'status', 'waitingOn', 'steps', 'stepsDone', 'stepsTotal', 'link'] as const
export const API_DEAL_KEYS = ['object', 'id', 'type', 'emirate', 'community', 'unit', 'reference', 'tenure', 'priceAed', 'expectedPaymentMethods', 'status', 'next', 'waitingOn', 'parties', 'createdAt'] as const
