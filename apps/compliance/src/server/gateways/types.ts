/**
 * The interfaces between the platform and the services around it. Use-cases
 * see only these. Each has a real implementation and a local one, chosen in
 * ./index.ts by `IDENTLAYER_DATA_MODE`.
 */
import type { CandidateMatch, ListSnapshot } from '@identlayer/core'

/* Identity ---------------------------------------------------------------- */

export type PartyKind = 'individual' | 'company' | 'legal_arrangement'
/** `enhanced` is used once a party is rated high. The level names themselves come from env. */
export type RiskTier = 'standard' | 'enhanced'

export interface StartCheckInput {
  partyId: string
  partyKind: PartyKind
  riskTier: RiskTier
  /** ISO 639-1 language for the hosted flow. */
  lang: 'en'
  /** The provider's applicant id from an earlier start, so a second start does not create a second applicant. */
  existingReference?: string | null
}

export interface StartedCheck {
  provider: string
  /** The provider's applicant id. */
  providerReference: string
  level: string
  /** Where the party completes the check. Null when the provider gives none. */
  hostedUrl: string | null
  /** "Simulated check" for the local simulator, null for a real provider. Show it wherever the result is shown. */
  label: string | null
}

export interface VerificationResult {
  /** `pending` until the provider has finished its review. */
  status: 'pending' | 'completed'
  /** The provider's answer once completed: GREEN passed, RED did not. */
  reviewAnswer: 'GREEN' | 'RED' | null
  rejectLabels: string[]
  /** For a RED answer: whether the provider lets the person try again (`RETRY`) or not (`FINAL`). Null when it does not say. */
  rejectType?: 'RETRY' | 'FINAL' | null
  /** Hash of the provider's answer in canonical form, stored on the verification. */
  resultHash: string
  label: string | null
}

export interface ProviderScreeningInput {
  partyId: string
  partyKind: PartyKind
  providerReference: string | null
  names: string[]
}

export type ProviderScreening =
  | {
      status: 'completed'
      provider: string
      /** Ids of the pack's screening lists the provider states it covered. */
      listsCovered: string[]
      /** Possible matches. A person with the officer role decides each one. */
      matches: CandidateMatch[]
      resultHash: string
      label: string | null
    }
  | { status: 'not_available'; provider: string; reason: string }

export interface IdentityGateway {
  readonly provider: string
  readonly simulated: boolean
  startCheck(input: StartCheckInput): Promise<StartedCheck>
  /** The current result, always fetched from the provider. A webhook is only a prompt to call this. */
  fetchResult(input: { partyId: string; providerReference: string }): Promise<VerificationResult>
  screen(input: ProviderScreeningInput): Promise<ProviderScreening>
  /**
   * Simulator only: choose how the next identity check for a party ends, so
   * the demo can show each outcome. A real provider has no such method.
   */
  simulateIdentity?(input: { partyId: string; outcome: SimulatedIdentityOutcome }): void
}

/** The three ways the simulated identity check can end. Shown to the person as demo choices. */
export const SIMULATED_IDENTITY_OUTCOMES = ['pass', 'retry', 'fail'] as const
export type SimulatedIdentityOutcome = (typeof SIMULATED_IDENTITY_OUTCOMES)[number]

/* Lists ------------------------------------------------------------------- */

export interface ListsGateway {
  /** The list snapshots in use for our own screening. Empty until an official source is confirmed. */
  snapshots(): Promise<ListSnapshot[]>
}

/* Email ------------------------------------------------------------------- */

export interface EmailMessage {
  to: string
  subject: string
  text: string
  html?: string
  /** What kind of message this is, for example `party_link`. */
  tag: string
  /** The time of the request that sent it (`ctx.now`), so the outbox is the same for the same clock. */
  sentAt?: string
}

export interface EmailGateway {
  send(message: EmailMessage): Promise<{ id: string }>
}

export interface StoredEmail extends EmailMessage {
  id: string
  sentAt: string
}

/** The local outbox also lets tests and the /dev/outbox page read what was sent. */
export interface OutboxEmailGateway extends EmailGateway {
  list(): Promise<StoredEmail[]>
}

/* Storage ----------------------------------------------------------------- */

export interface StoredObject {
  path: string
  sha256: string
  size: number
}

export interface StorageGateway {
  /** Store bytes at a path inside the private store. Returns the content hash. */
  put(input: { path: string; bytes: Uint8Array; contentType?: string }): Promise<StoredObject>
  get(path: string): Promise<Uint8Array | null>
  /** A link that works for a few minutes, or null where the store has no public address. */
  signedUrl(path: string, ttlSeconds: number): Promise<string | null>
}

/* Billing ----------------------------------------------------------------- */

export interface BillingPlan {
  id: string
  /** Message key under `billing.plans`. */
  nameKey: 'brokerage' | 'brokerageManaged' | 'developer'
  /** Monthly price in AED. Null means "Price not set": no price is invented. */
  monthlyPriceAed: number | null
  seatsIncluded: number | null
  verificationsIncluded: number | null
  overagePerVerificationAed: number | null
  managedService: boolean
}

export interface BillingInvoice {
  id: string
  /** ISO date the invoice was issued. */
  issuedOn: string
  amountAed: number | null
  status: 'paid' | 'open' | 'void'
  /** The provider's page for the invoice, when there is one. */
  url: string | null
}

export interface BillingGateway {
  /** `not_configured` until prices are set and Stripe keys are given. Checkout and the portal stay closed until then. */
  mode: 'not_configured' | 'stripe'
  plans(): BillingPlan[]
  /** Start a checkout for a plan. Throws NotConfiguredError until prices and Stripe are set. */
  startCheckout(input: { orgId: string; planId: string; returnUrl: string }): Promise<{ url: string }>
  /** Open the provider's billing portal for the organisation. Throws NotConfiguredError until Stripe is set. */
  openPortal(input: { orgId: string; returnUrl: string }): Promise<{ url: string }>
  /** Invoices issued to the organisation, newest first. Empty while billing is not configured. */
  invoices(orgId: string): Promise<BillingInvoice[]>
}

/* Accounts ---------------------------------------------------------------- */

export interface AccountRecord {
  userId: string
  orgId: string
  displayName: string
  email: string
  createdAt: string
}

export interface NewAccount {
  orgId: string
  displayName: string
  email: string
  /** Supabase mode: where the invitation email's link lands (the app's /auth/callback). */
  redirectTo?: string
}

/** The email already has an account. Nothing was created. */
export class AccountExistsError extends Error {
  constructor() {
    super('An account with this email already exists')
    this.name = 'AccountExistsError'
  }
}

export interface AccountsGateway {
  /**
   * `local`: accounts in the data directory, no passwords. `supabase`: Supabase
   * Auth's admin API (an invitation by email), or the fake sign-in provider in
   * tests. `not_configured`: neither, so every call refuses.
   */
  mode: 'local' | 'supabase' | 'not_configured'
  /** Throws AccountExistsError when the email already has an account. */
  create(input: NewAccount): Promise<AccountRecord>
  /** In supabase mode `orgId` is empty: the membership rows say where a person belongs. */
  get(userId: string): Promise<AccountRecord | null>
  /** In supabase mode read from Supabase Auth's own table through the database, as the service role. Create still refuses a taken address. */
  findByEmail(email: string): Promise<AccountRecord | null>
  /** Server only. In supabase mode every person Supabase Auth holds; nothing on a page lists them. */
  list(): Promise<AccountRecord[]>
  /**
   * Take back a person this gateway just created, when the step after it
   * failed (submitOfficerApproval: the membership could not be written), so
   * nobody is left with an account and no organisation. Only for a person
   * created in the same request; never for anyone who already belongs
   * somewhere.
   */
  remove(userId: string): Promise<void>
  /**
   * Removes the person's authenticator app, so they set up a new one at their
   * next sign-in. Called only by approveSecondFactorReset, after another owner
   * approved the person's own request. Refuses outside supabase mode, where
   * nobody has a second factor to lose.
   */
  resetSecondFactor(userId: string): Promise<'removed' | 'none'>
}

/* All of them -------------------------------------------------------------- */

export interface Gateways {
  identity: IdentityGateway
  lists: ListsGateway
  email: EmailGateway
  storage: StorageGateway
  billing: BillingGateway
  accounts: AccountsGateway
  /** Reusable identity sharing (M10), behind the `reusableIdentity` flag. A simulator in local mode, a seam in production. */
  reuse: import('./identity-reuse').ReusableIdentityGateway
}

/** Thrown by a seam that has not been connected yet. The message names what is missing, never a secret. */
export class NotConfiguredError extends Error {
  constructor(what: string) {
    super(`${what} is not configured`)
    this.name = 'NotConfiguredError'
  }
}
