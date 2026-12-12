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
  /**
   * Where the provider sends the person back when they finish its hosted
   * check: the party's own link. Sent to Sumsub as `redirect.successUrl`
   * (open question 146). Absent: no redirect is asked for.
   */
  returnUrl?: string | null
  /**
   * The party's name as recorded. Sent to Sumsub as a company's
   * `fixedInfo.companyInfo.companyName` (https://docs.sumsub.com/reference/create-applicant).
   */
  displayName: string
  /**
   * The party's residence country as recorded (ISO 3166-1 alpha-2). Our
   * record has no country of registration, so for a company this stands in
   * for it as `fixedInfo.companyInfo.country`, turned into alpha-3, until
   * the owner answers open question 377.
   */
  residenceCountry: string | null
}

/**
 * The provider cannot be asked to start a check with what the record holds,
 * for example a company whose country has no ISO 3166-1 alpha-3 code. Thrown
 * before anything is sent, so no applicant is created. `reason` is a stable
 * code; `message` says in plain words what the officer must fix.
 */
export class ProviderInputRefusedError extends Error {
  readonly reason: string
  constructor(reason: string, message: string) {
    super(message)
    this.name = 'ProviderInputRefusedError'
    this.reason = reason
  }
}

/**
 * The refusal both identity gateways throw when core identityStartPrecheck
 * refuses a new company applicant, so local mode and production refuse the
 * same parties with the same reason (`no_name`, `no_country`, `unknown_country`).
 */
export function companyDetailsRefused(refusal: string): ProviderInputRefusedError {
  return new ProviderInputRefusedError(refusal, `The identity provider needs the company's name and an ISO 3166-1 country to create a company applicant (${refusal})`)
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
  /**
   * Set when the provider ended the check for a screening reason (a sanctions,
   * PEP or adverse media finding). The result is then given as `pending`, so
   * nothing the agent or the person sees changes, and the use-case tells the
   * officer alone. Telling them would tip them off.
   */
  heldForOfficer?: { reason: 'screening_rejection'; labels: string[] }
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
      /**
       * When the answer was read from the provider (ISO 8601 UTC), the version
       * two reads are ordered by (ScreeningRow.providerObservedAt). The store
       * refuses an answer older than one already kept. Absent where the
       * provider's answer cannot change between reads (the simulator).
       */
      observedAt?: string
    }
  | { status: 'not_available'; provider: string; reason: string }

/** An owner of a company, to be linked to the company at the provider. */
export interface LinkOwnerInput {
  /** The provider's applicant id of the company. */
  companyReference: string
  /** The provider's applicant id of the owner. */
  ownerReference: string
  role: import('@identlayer/core').PartyLinkRow['role']
  ownershipPercent: number | null
  controlBasis: import('@identlayer/core').PartyLinkRow['controlBasis']
}

/** A document image copied from the provider, with what the provider says it is. */
export interface ProviderDocument {
  providerImageId: string
  /** The sector pack's document ids this image answers, for example `individual.id_document`. */
  packDocumentIds: string[]
  idDocType: string | null
  idDocSubType: string | null
  /** Alpha-3 country code of the issuing country, as the provider gives it. */
  country: string | null
  contentType: string | null
  bytes: Uint8Array
}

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
  /**
   * Link an owner's check to the company's at the provider, so the provider
   * sees the company and its owners as one structure. Absent where the
   * provider has no such link (the simulator).
   */
  linkOwner?(input: LinkOwnerInput): Promise<{ beneficiaryId: string | null }>
  /**
   * The provider's copies of the documents a sector pack asks for, by the
   * pack's document id. Ids with no known provider document type are left
   * out. Absent where the provider holds no documents (the simulator).
   */
  fetchDocuments?(input: { providerReference: string; packDocumentIds: string[] }): Promise<ProviderDocument[]>
  /**
   * The provider's applicant ids already linked to a company as its
   * beneficiaries, read from the provider. Used before linking an owner, so
   * a retry does not link one twice. Absent where there is no such link.
   */
  linkedOwners?(companyReference: string): Promise<string[]>
  /**
   * An access token for the provider's embedded check (the Sumsub WebSDK),
   * bound to this party, for the person's browser to start the SDK with and
   * to renew it when it runs out. Absent where there is no embedded check
   * (the simulator).
   */
  sdkAccessToken?(input: { partyId: string; partyKind: PartyKind; riskTier: RiskTier }): Promise<{ token: string; ttlInSecs: number }>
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
  /**
   * Sent as Resend's `Idempotency-Key` so a retried job does not send twice
   * (resend 6.43.0 types: IdempotentRequest.idempotencyKey). No personal data.
   */
  idempotencyKey?: string
  /**
   * Images shown inside the HTML part, referenced there as `cid:<contentId>`:
   * the brokerage's logo. Sent as Resend attachments with a content id
   * (resend 6.43.0 types, node_modules/resend/dist/index.d.mts, Attachment:
   * "contentId ... If set, this attachment will be sent as an inline
   * attachment and you can reference it in the HTML content using the `cid:`
   * prefix").
   */
  inline?: EmailInlineImage[]
}

export interface EmailInlineImage {
  contentId: string
  filename: string
  contentType: 'image/png' | 'image/jpeg'
  /** The image's bytes, base64. */
  content: string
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
  /**
   * A link that works for a few minutes, or null where the store has no public address.
   * `sha256`, when given, is the hash the bytes must have: in supabase mode a file with no
   * ledger row is then signed on that check alone (the platform opening an unclaimed officer
   * approval document, whose name is the hash of its bytes; leftovers pass, 11 December 2026).
   */
  signedUrl(path: string, ttlSeconds: number, options?: { sha256?: string }): Promise<string | null>
  /**
   * What is stored under a prefix, with when it was stored: the platform's
   * list of officer approval documents no approval names (shares leftovers
   * pass, 11 December 2026). Read-only. Absent where the store cannot list.
   */
  list?(prefix: string): Promise<StoredListing[]>
}

/** One stored file as `StorageGateway.list` gives it. `storedAt` is null where the store keeps no time. */
export interface StoredListing {
  path: string
  size: number
  storedAt: string | null
  /**
   * False for a file the store holds with no checksum recorded in the ledger (supabase mode:
   * an object in the bucket with no private_files.objects row, from an upload whose ledger
   * write failed; leftovers pass). Absent where the store keeps no ledger.
   */
  recorded?: boolean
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
  /** The environment variable holding the plan's Stripe base price id (licensed, per seat). */
  stripePriceEnv: string
  /** The environment variable holding the plan's Stripe overage price id (metered). */
  stripeOveragePriceEnv: string
}

/** A plan as it can be bought now: the amounts Stripe holds for its prices, and whether checkout is open for it. */
export interface PlanOffer {
  planId: string
  /** From the Stripe price (`Price.unit_amount`), in AED. Null when no price id is set, the price is not in AED, or billing is not connected. */
  monthlyPriceAed: number | null
  overagePerVerificationAed: number | null
  /** True only when billing is connected and the plan's base price id is set. */
  checkoutReady: boolean
  /**
   * Which amounts Stripe holds a price for (a price id is set). Where it does,
   * its amount stands even when null (not in AED, or no unit amount): the
   * config's amount would state a price Stripe does not charge. Absent: none.
   */
  fromStripe?: { monthly: boolean; overage: boolean }
}

export interface BillingInvoice {
  id: string
  /** ISO date the invoice was issued. */
  issuedOn: string
  amountAed: number | null
  status: 'paid' | 'open' | 'void' | 'uncollectible'
  /** The provider's page for the invoice, when there is one. */
  url: string | null
}

/** A subscription as the provider holds it now, mapped to our plans. */
export interface BillingSubscriptionSnapshot {
  id: string
  customerId: string
  status: string
  /** The plan whose configured base price is on the subscription, or null. */
  planId: string | null
  /** The quantity of that price: seats bought. */
  quantity: number | null
  managedService: boolean
  periodStart: string | null
  periodEnd: string | null
  /** The organisation id we put in the subscription's metadata at checkout, when present. */
  orgId: string | null
}

/** What a verified webhook delivery names. Nothing else from the body is used. */
export interface BillingWebhookEvent {
  id: string
  type: string
  livemode: boolean
  subscriptionId: string | null
  customerId: string | null
  /** `client_reference_id` of a checkout session, which we set to the organisation id. */
  orgId: string | null
  /** `metadata.checkoutKey` of a checkout session: the idempotency key of the checkout record it belongs to. Null for any other object. */
  checkoutKey?: string | null
}

/** The signature on a webhook delivery did not verify. */
export class BillingSignatureError extends Error {
  constructor() {
    super('The webhook signature did not verify')
    this.name = 'BillingSignatureError'
  }
}

export interface BillingGateway {
  /** `not_configured` until Stripe keys are given. Checkout and the portal stay closed until then. */
  mode: 'not_configured' | 'stripe'
  plans(): BillingPlan[]
  /** Each plan's amounts from Stripe and whether checkout is open for it. */
  offers(): Promise<PlanOffer[]>
  /** True when checkout can open for this plan: billing is connected and the plan's base price id is set. No network. */
  checkoutReady(planId: string): boolean
  /**
   * Which Stripe mode this deployment takes webhook events from: true live,
   * false test, null not stated (STRIPE_MODE unset): webhooks are refused
   * until it is. Events of the other mode are refused.
   */
  livemode: boolean | null
  /**
   * Start a checkout for a plan. Throws NotConfiguredError until Stripe and
   * the plan's price id are set. `idempotencyKey` is sent with the request,
   * so the same key and input give the same session; the session closes at
   * `expiresAt`.
   */
  startCheckout(input: { orgId: string; planId: string; seats: number; customerId: string | null; returnUrl: string; idempotencyKey: string; expiresAt: Date }): Promise<{ url: string }>
  /**
   * Expire the open checkout session started with this idempotency key
   * (sent as the session's `metadata.checkoutKey`). `expired` when Stripe
   * expired it, `completed` when its session is already complete (paid, its
   * subscription's webhook may not have arrived yet: the lock must stay),
   * `none_open` when Stripe holds no open or complete session for it.
   */
  expireCheckout(input: { orgId: string; checkoutKey: string; openedAt: Date }): Promise<'expired' | 'completed' | 'none_open'>
  /** Open the provider's billing portal for a customer. Throws NotConfiguredError until Stripe is set. */
  openPortal(input: { customerId: string; returnUrl: string }): Promise<{ url: string }>
  /** Invoices issued to the customer, newest first. Empty without a customer or while billing is not configured. */
  invoices(customerId: string | null): Promise<BillingInvoice[]>
  /** The subscription as the provider holds it now. A webhook is only a prompt to call this. */
  subscription(subscriptionId: string): Promise<BillingSubscriptionSnapshot>
  /** Verify a webhook delivery's signature over the raw body. Throws BillingSignatureError, or NotConfiguredError without a webhook secret. */
  readWebhook(rawBody: string, signature: string | null): BillingWebhookEvent
  /** True when overage can be reported: a meter event name is configured. */
  usageReporting(): boolean
  /** Report overage for a customer as a meter event. */
  reportUsage(input: { customerId: string; value: number; identifier: string; at: Date }): Promise<void>
}

/**
 * Our own billing records (packages/core/src/platform/billing.ts): append-only,
 * one per provider event or usage report. A file in local mode, a table in
 * supabase mode (app.billing_records).
 */
export interface BillingRecords {
  /** `duplicate` when a record with the same source id exists: nothing is written. */
  append(row: import('@identlayer/core').NewBillingRecord): Promise<'recorded' | 'duplicate'>
  /** The organisation's records, oldest first. */
  list(orgId: string): Promise<import('@identlayer/core').BillingRecord[]>
  /** Organisations with at least one subscription on record. */
  orgIds(): Promise<string[]>
  /** The organisation a provider customer belongs to, from the records. */
  orgOfCustomer(customerId: string): Promise<string | null>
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
  /** Our records of what billing told us: subscription snapshots and usage reports. */
  billingRecords: BillingRecords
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
