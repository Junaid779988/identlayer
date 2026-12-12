/**
 * The Store interface the app uses in both data modes (`local` and
 * `supabase`). Row shapes follow docs/SCHEMA_PROPOSAL.md with camelCase names.
 *
 * Three rules are part of the interface itself, so no implementation and no
 * caller can skip them:
 *
 *  1. Append-only collections expose `append`, `get` and `list` only. There is
 *     no update and no remove to call (brief, section 2 rule 2).
 *  2. Reports, report filings and officer-only events are reachable only
 *     through methods that take the caller. Agents, viewers, admins and anyone
 *     in a developer or platform organisation get nothing back from reads, and
 *     their inserts and updates throw (brief, section 2 rule 3).
 *  3. A decision can only be appended by an officer or deputy officer of the
 *     organisation, or a managed officer named for it. The store checks its
 *     own membership data, not only the caller's claim (brief, section 2 rule 1).
 *
 * The other collections carry no access checks here: in `supabase` mode
 * row-level security does that, and in `local` mode the data is synthetic.
 * Every method is scoped to one organisation by its `orgId` argument, and
 * that argument is not checked against anyone: a bare Store will read any
 * organisation it is asked for. Code that serves a signed-in user must wrap
 * the store with scopeStoreToCaller (./scoped-store.ts), which checks every
 * `orgId` against the caller's memberships and assignments.
 *
 * A caller object is a claim built by the server. Implementations confirm it
 * against their own membership rows before trusting its role.
 */
import type { CountryListStamp } from '../engine/countries'
import type { ChainCheck, EventInput, EventRecord, RedactedEvent } from './events'
import type { Manifest } from './manifest'
import type { ArrangementRole, ReportTypeCode } from '../sectors/types'
import type { Caller, OrgType, Role } from './roles'
import type { EmergencyAccessRow } from './emergency-access'
import type { CandidateMatch, MatchDecisionKind } from './screening'

/* Row basics */

export interface StoreRow {
  id: string
  orgId: string
  /** ISO 8601 UTC time. */
  createdAt: string
}

/** What a caller passes to create a row. The store sets `orgId` and `createdAt`, and `id` unless given. */
export type NewStoreRow<T> = Omit<T, 'id' | 'orgId' | 'createdAt'> & { id?: string }
/** Fields that may change on a mutable row. */
export type StorePatch<T> = Partial<Omit<T, 'id' | 'orgId' | 'createdAt'>>
/** Rows whose listed fields all equal the given values. */
export type StoreWhere<T> = Partial<T>

/* Organisations and people */

export interface OrganisationRow {
  id: string
  createdAt: string
  type: OrgType
  name: string
  slug: string
  tradeLicenceNumber: string | null
  licensingAuthority: string | null
  jurisdictionKind: 'mainland' | 'commercial_free_zone' | null
  goamlOrgReference: string | null
  branding: { logoPath?: string | null; accentColour?: string | null }
  /**
   * Link defaults and notification preferences (./workspace-settings.ts).
   * Stored as given: always read through resolveWorkspaceSettings. Absent on
   * rows made before the column existed.
   */
  settings?: Record<string, unknown>
  sectorPackIds: string[]
  plan: string | null
}

export interface MembershipRow extends StoreRow {
  userId: string
  role: Role
  mfaRequired: boolean
}

/** `orgId` is the managed service organisation. Scopes its officers to assigned clients. */
export interface ManagedAssignmentRow extends StoreRow {
  clientOrgId: string
  userId: string
  namedAsOfficer: boolean
  /**
   * Whether the client's plan included the managed service when this
   * assignment was made (core `managedServicePlan`), written once with the
   * row and never changed (20261211274500_desk_assignment_plan.sql; trusts
   * leftovers pass, 11 December 2026). Null or absent on a row made before it
   * was recorded.
   */
  clientPlan?: 'managed' | 'self_serve' | 'unknown' | null
}

export interface OfficerApprovalRow extends StoreRow {
  userId: string
  kind: 'officer' | 'deputy'
  outsourced: boolean
  moetApprovalReference: string | null
  documentPath: string | null
  approvedAt: string | null
}

/* Parties and deals */

export interface PartyRow extends StoreRow {
  kind: 'individual' | 'company' | 'legal_arrangement'
  displayName: string
  residenceCountry: string | null
  nationalityCountry: string | null
  sumsubApplicantId: string | null
  riskRating: string | null
  status: string
  /**
   * For a trust or similar arrangement only: the class of beneficiaries, in
   * the words of the trust's documents, where its beneficiaries are named as
   * a class and not as people (ER-058, DG-204: "Beneficiaries, or classes of
   * Beneficiaries"). Recorded once and never changed (trusts pass,
   * 20261211213100_trust_parties.sql). Absent on rows written before it was
   * kept, which reads as none recorded.
   */
  beneficiaryClass?: string | null
}

/** Ownership and control roles, and, beneath a trust or similar arrangement only, its parties (ER-058). */
export type PartyLinkRoleStored = 'owner' | 'director' | 'shareholder' | 'signatory' | 'representative' | ArrangementRole

export const PARTY_LINK_ROLES = ['owner', 'director', 'shareholder', 'signatory', 'representative', 'trustee', 'settlor', 'beneficiary', 'protector'] as const satisfies readonly PartyLinkRoleStored[]

export interface PartyLinkRow extends StoreRow {
  parentPartyId: string
  childPartyId: string
  role: PartyLinkRoleStored
  ownershipPercent: number | null
  controlBasis: 'shares' | 'voting_rights' | 'other_control' | 'senior_managing_official' | null
  isNominee: boolean
}

export interface DealRow extends StoreRow {
  sector: string
  type: 'sale' | 'purchase'
  emirate: string | null
  community: string | null
  unit: string | null
  permitOrTitleReference: string | null
  tenure: 'freehold' | 'leasehold' | 'other' | 'unknown'
  priceAed: number | null
  /**
   * The payment methods the agent expected when the deal was started (brief
   * section 8). The pack's payment monitoring rule compares them with the
   * methods recorded (engine/payment-methods.ts). Absent on rows written
   * before it was kept, which reads as none expected.
   */
  expectedPaymentMethods?: PaymentRow['method'][]
  status: string
  agentUserId: string | null
}

export interface DealPartyRow extends StoreRow {
  dealId: string
  partyId: string
  side: 'buyer' | 'seller'
}

export interface PaymentRow extends StoreRow {
  dealId: string
  payerPartyId: string | null
  method: 'bank_transfer' | 'cheque' | 'cash' | 'virtual_asset' | 'mortgage' | 'other'
  amountAed: number
  /** `YYYY-MM-DD`. */
  paidOn: string | null
  thirdPartyPayer: boolean
  virtualAssetConversion: 'none' | 'from_virtual_asset' | 'to_virtual_asset'
  anonymityEnhanced: boolean
}

/** A party link. The token itself is never stored, only its hash (./links.ts). */
export interface LinkRow extends StoreRow {
  partyId: string
  dealId: string | null
  purpose: string
  tokenHash: string
  expiresAt: string
  usedAt: string | null
}

/* Checks */

export interface VerificationRow extends StoreRow {
  partyId: string
  provider: string
  providerReference: string | null
  level: string | null
  status: string
  reviewAnswer: string | null
  resultHash: string | null
  /** The provider's word on a check that did not pass: `RETRY` (the person may try again) or `FINAL`. Absent on rows written before it was kept. */
  rejectType?: 'RETRY' | 'FINAL' | null
}

export interface ScreeningRow extends StoreRow {
  partyId: string
  listId: string
  listVersionHash: string
  result: string
  matches: CandidateMatch[]
  /**
   * For a provider's answer only: when it was read from the provider (ISO
   * 8601 UTC), the version two reads of the same list are ordered by. The
   * store refuses a row older than the newest one already kept for the same
   * party and list (StaleProviderScreeningError), so two refreshes at the
   * same moment never leave the older answer last. Null or absent on our own
   * screening and on rows written before it was kept.
   */
  providerObservedAt?: string | null
}

export interface MatchDecisionRow extends StoreRow {
  partyId: string
  listEntryReference: string
  screeningId: string | null
  decision: MatchDecisionKind
  reason: string
  decidedBy: string
  decidedAt: string
  /** Hash of the list entry when the call was made (./screening.ts). */
  listEntryHash: string | null
}

export interface SourceOfFundsRow extends StoreRow {
  partyId: string
  dealId: string | null
  kind: 'funds' | 'wealth'
  sourceType: string
  /** What the party says this source contributes, in AED. Their own figure, not a verified one. Absent on rows written before it was asked. */
  amountAed?: number | null
  description: string
  documentPaths: string[]
  verifiedBy: string | null
  verifiedAt: string | null
}

export interface StoredRiskFactor {
  weight: number
  reason: string
  evidenceEventId: string | null
  [key: string]: unknown
}

export interface RiskAssessmentRow extends StoreRow {
  subjectType: string
  subjectId: string
  score: number
  rating: string
  factors: StoredRiskFactor[]
  engineVersion: string
  packVersion: string
  /**
   * The high-risk country list the rating was assessed against (core
   * countryListStamp; 20261211170500_risk_country_list.sql). Null or absent
   * when it read none, and on every row stored before the column existed:
   * such a rating needs a new assessment once a list is held (core
   * countryListReassessment). Never rewritten: the table is append-only.
   */
  countryList?: CountryListStamp | null
}

export interface EnhancedCheckRow extends StoreRow {
  subjectType: string
  subjectId: string
  measure: string
  finding: string
  recordedBy: string
}

/* Decisions and reports */

/** `hold` keeps the subject with the officer: nothing is cleared or declined, and the reason is on record. */
export type DecisionRowKind = 'proceed' | 'proceed_after_enhanced_checks' | 'decline' | 'exit_relationship' | 'hold'

export interface DecisionRow extends StoreRow {
  subjectType: 'deal' | 'party'
  subjectId: string
  decision: DecisionRowKind
  reason: string
  /** Set by the store from the caller. Never taken from input. */
  officerUserId: string
}

/** Every report type a sector pack may name can be stored: one list, kept in the sector types. */
export type ReportRowType = ReportTypeCode

export interface ReportRow extends StoreRow {
  type: ReportRowType
  dealId: string | null
  partyId: string | null
  status: 'draft' | 'ready' | 'filed'
  triggerRuleId: string | null
  dueAt: string | null
  holdUntil: string | null
  goamlReference: string | null
  filedBy: string | null
  filedAt: string | null
  payload: Record<string, unknown>
  /**
   * The fact a draft was made for, when its writer names one: one report per
   * key in an organisation (reports_one_per_trigger in the database,
   * 20261211121500_every_decider_write.sql). Fixed once written. Absent or
   * null for every report written before the writes pass and for drafts
   * whose writer names none.
   */
  triggerKey?: string | null
}

/** One "Mark as filed in goAML" action. `filedBy` is set by the store from the caller. */
export interface ReportFilingRow extends StoreRow {
  reportId: string
  goamlReference: string | null
  filedBy: string
  /** When the filing was recorded here, stamped by the store's clock whatever is sent (app.stamp_filed_at). */
  filedAt: string
  /**
   * The Dubai day the officer says they filed in goAML, as they typed it
   * (goaml_filed_on, 20261210301000_goaml_filed_on.sql). Never after the
   * Dubai day of filedAt. Null on a filing recorded without one.
   */
  goamlFiledOn: string | null
}

/* Record */

export interface IssuedFileRow extends StoreRow {
  kind: string
  subjectId: string
  manifest: Manifest
  rootHash: string
  storagePath: string
  retainUntil: string | null
}

export interface ShareRow extends StoreRow {
  fileId: string
  toOrgId: string
  consentEventId: string | null
  sharedBy: string
}

/**
 * Who opened what. A row is about an issued file (`fileId`), or it is a read
 * under emergency access (`emergencyAccessId`, with what was read in
 * `subjectType` and, for one row, `subjectId`). Rows of the second kind are
 * officer-only (./emergency-access.ts).
 */
export interface AccessLogRow extends StoreRow {
  fileId: string | null
  /** Set only for a read under emergency access. */
  emergencyAccessId?: string | null
  /** What was read under emergency access, for example `report` or `event_list`. */
  subjectType?: string | null
  /** The row read under emergency access, when it was one row. */
  subjectId?: string | null
  /**
   * The stored path read, for a platform owner or admin opening an unclaimed officer approval
   * document (leftovers pass, 11 December 2026; question 369), which has no file row. Set alone:
   * no file, emergency access or subject (access_log_stored_path_alone).
   */
  storedPath?: string | null
  viewerUserId: string
  viewerOrgId: string
  at: string
}

export interface RetentionEventRow extends StoreRow {
  subjectType: string
  subjectId: string
  kind: 'relationship_ended' | 'occasional_transaction_completed' | 'inspection_completed' | 'investigation_completed' | 'final_judgment' | 'entity_dissolved'
  /** `YYYY-MM-DD`. */
  occurredOn: string
}

export interface LegalHoldRow extends StoreRow {
  subjectType: string
  subjectId: string
  reason: string
  placedBy: string
  releasedAt: string | null
  /** Who released the hold. Set with `releasedAt`, once; absent on rows written before it was kept. */
  releasedBy?: string | null
  /** The officer's written reason for the release. */
  releaseReason?: string | null
}

/* Collections */

export interface ReadableCollection<T> {
  get(orgId: string, id: string): Promise<T | null>
  list(orgId: string, where?: StoreWhere<T>): Promise<T[]>
}

export interface MutableCollection<T> extends ReadableCollection<T> {
  insert(orgId: string, row: NewStoreRow<T>): Promise<T>
  update(orgId: string, id: string, patch: StorePatch<T>): Promise<T>
  remove(orgId: string, id: string): Promise<void>
}

/** No update and no remove: a correction is a new row. */
export interface AppendOnlyCollection<T> extends ReadableCollection<T> {
  append(orgId: string, row: NewStoreRow<T>): Promise<T>
}

export interface OrganisationsCollection {
  get(id: string): Promise<OrganisationRow | null>
  list(where?: StoreWhere<OrganisationRow>): Promise<OrganisationRow[]>
  insert(row: Omit<OrganisationRow, 'id' | 'createdAt'> & { id?: string }): Promise<OrganisationRow>
  update(id: string, patch: Partial<Omit<OrganisationRow, 'id' | 'createdAt'>>): Promise<OrganisationRow>
}

/**
 * Decisions are append-only and need an officer.
 * `append` throws DecisionRefusedError unless the caller's role is officer or
 * deputy officer and the store's own data agrees: a membership of that role in
 * the organisation, or a managed assignment with `namedAsOfficer` for it.
 */
export interface DecisionsCollection extends ReadableCollection<DecisionRow> {
  append(caller: Caller, orgId: string, row: Omit<NewStoreRow<DecisionRow>, 'officerUserId'>): Promise<DecisionRow>
}

/**
 * Issued files: append-only, written by someone who may decide for the
 * organisation now (core decidersOf), as the database's files_pack_by_decider
 * and files_insert (20261211193000_buyer_file_rows_by_decider.sql): a buyer
 * file and its PDF by the decider only, an inspection pack and its ZIP by the
 * decider or the brokerage's owner (question 180). `append` takes the person
 * who issues the file and throws IssuedFileRefusedError when the rule refuses
 * them, saying nothing more.
 */
export interface FilesCollection extends ReadableCollection<IssuedFileRow> {
  append(caller: Caller, orgId: string, row: NewStoreRow<IssuedFileRow>): Promise<IssuedFileRow>
}

/**
 * Shares of a buyer file with a developer: append-only, made by someone who
 * may decide for the organisation now, whose id the store records as
 * `sharedBy` (app.shares_by_decider and shares_insert,
 * 20261211193000_buyer_file_rows_by_decider.sql). `append` throws
 * IssuedFileRefusedError when the rule refuses the caller, and
 * ShareRefusedError when the row breaks one of the database's other share
 * rules (shares pass, 11 December 2026; see ShareRefusedError).
 */
export interface SharesCollection extends ReadableCollection<ShareRow> {
  append(caller: Caller, orgId: string, row: Omit<NewStoreRow<ShareRow>, 'sharedBy'>): Promise<ShareRow>
}

/**
 * Reports. Every method takes the caller.
 * For a caller who may not see officer-only content (./roles.ts
 * callerSeesOfficerOnly): `list` returns an empty array, `get` returns null,
 * and `insert` and `update` throw ReportAccessError. The error is the same
 * whether or not a report exists, so it cannot be used to find out.
 *
 * `status: 'filed'`, `filedBy` and `filedAt` cannot be set through `insert` or
 * `update`: they throw ReportFiledError. A report becomes filed only when an
 * officer records a filing (ReportFilingsCollection.append), and a filed
 * report can no longer be updated.
 */
export interface ReportsCollection {
  get(caller: Caller, orgId: string, id: string): Promise<ReportRow | null>
  list(caller: Caller, orgId: string, where?: StoreWhere<ReportRow>): Promise<ReportRow[]>
  insert(caller: Caller, orgId: string, row: NewStoreRow<ReportRow>): Promise<ReportRow>
  update(caller: Caller, orgId: string, id: string, patch: StorePatch<ReportRow>): Promise<ReportRow>
}

/**
 * Append-only, with the same access rule as reports for reading.
 * `append` also needs the caller to be an officer or deputy officer of the
 * organisation, or a managed officer named for it: an owner can read reports
 * but does not file them. It sets the report's `status` to `filed` and copies
 * `filedBy`, `filedAt` and the goAML reference onto it.
 */
export interface ReportFilingsCollection {
  list(caller: Caller, orgId: string, where?: StoreWhere<ReportFilingRow>): Promise<ReportFilingRow[]>
  append(caller: Caller, orgId: string, row: Omit<NewStoreRow<ReportFilingRow>, 'filedBy' | 'goamlFiledOn'> & { goamlFiledOn?: string | null }): Promise<ReportFilingRow>
}

/** What a caller passes to record an event. `at` defaults to the store's clock. */
export type NewEvent = Omit<EventInput, 'orgId' | 'at'> & { at?: string }

/**
 * Events: hash-chained per organisation, append-only.
 * `list` takes the caller. Officers, deputy officers and owners get the full
 * chain. Everyone else gets the events that are not officer-only, without
 * `seq`, `prevHash` and `hash`, so a gap cannot hint at a hidden event.
 * A caller from another organisation with no assignment gets an empty array.
 */
export interface EventsCollection {
  append(orgId: string, event: NewEvent): Promise<EventRecord>
  list(caller: Caller, orgId: string, where?: StoreWhere<EventInput>): Promise<Array<EventRecord | RedactedEvent>>
  /** Recompute the organisation's whole chain. */
  verify(orgId: string): Promise<ChainCheck>
}

export interface Store {
  organisations: OrganisationsCollection
  memberships: MutableCollection<MembershipRow>
  managedAssignments: MutableCollection<ManagedAssignmentRow>
  officerApprovals: AppendOnlyCollection<OfficerApprovalRow>
  parties: MutableCollection<PartyRow>
  partyLinks: MutableCollection<PartyLinkRow>
  deals: MutableCollection<DealRow>
  dealParties: MutableCollection<DealPartyRow>
  payments: MutableCollection<PaymentRow>
  links: MutableCollection<LinkRow>
  verifications: MutableCollection<VerificationRow>
  screenings: MutableCollection<ScreeningRow>
  matchDecisions: AppendOnlyCollection<MatchDecisionRow>
  sourceOfFunds: MutableCollection<SourceOfFundsRow>
  riskAssessments: AppendOnlyCollection<RiskAssessmentRow>
  enhancedChecks: MutableCollection<EnhancedCheckRow>
  decisions: DecisionsCollection
  reports: ReportsCollection
  reportFilings: ReportFilingsCollection
  events: EventsCollection
  files: FilesCollection
  shares: SharesCollection
  accessLog: AppendOnlyCollection<AccessLogRow>
  retentionEvents: MutableCollection<RetentionEventRow>
  legalHolds: MutableCollection<LegalHoldRow>
  /**
   * Emergency access grants for platform staff (./emergency-access.ts).
   * `append` throws EmergencyAccessRefusedError unless the person is owner or
   * admin of a platform organisation, the reason is real and the grant ends
   * within EMERGENCY_ACCESS_MAX_HOURS of the store's own time, which it
   * stamps as `grantedAt`. It also appends the officer-only
   * `emergency_access.granted` event to the organisation's chain.
   */
  emergencyAccess: AppendOnlyCollection<EmergencyAccessRow>
}

/** Names of the collections that never allow update or remove. */
export const APPEND_ONLY_COLLECTIONS = [
  'officerApprovals',
  'matchDecisions',
  'riskAssessments',
  'decisions',
  'reportFilings',
  'events',
  'files',
  'shares',
  'accessLog',
  'emergencyAccess',
] as const satisfies ReadonlyArray<keyof Store>

/* Errors */

/** Thrown when a caller who may not see reports tries to write one. Says nothing about what exists. */
export class ReportAccessError extends Error {
  constructor() {
    super('Not permitted')
    this.name = 'ReportAccessError'
  }
}

/** Thrown when someone who is not an officer of the organisation tries to record a decision. */
export class DecisionRefusedError extends Error {
  constructor(message = 'Only an officer or deputy officer of this organisation can record a decision') {
    super(message)
    this.name = 'DecisionRefusedError'
  }
}

/**
 * Thrown when a buyer file, its PDF, an inspection pack or a share is written
 * by someone the decider rule refuses (FilesCollection, SharesCollection).
 * Says nothing about who may decide.
 */
export class IssuedFileRefusedError extends Error {
  constructor() {
    super('Not permitted')
    this.name = 'IssuedFileRefusedError'
  }
}

/**
 * Why a share row breaks the database's share rules (shares pass, 11 December
 * 2026), each a rule the migrations keep:
 *  - `not_a_buyer_file`: the file is not a buyer file of the organisation
 *    (app.shares_guard IL003, and the key (org_id, file_id) to public.files,
 *    20261208100000_schema.sql and 20261208100200_integrity.sql);
 *  - `not_a_developer`: the receiving organisation is not a developer, or is
 *    the organisation itself (app.shares_guard IL003, check
 *    to_org_id <> org_id);
 *  - `developer_not_confirmed`: a developer that signed itself up and that
 *    the platform team has not confirmed (app.shares_developer_confirmed
 *    IL002, 20261210254300_developer_confirmation.sql);
 *  - `consent_not_found`: the consent the share names is not an event of the
 *    organisation, or it names none (app.shares_consent_guard IL004 and
 *    shares_name_their_consent, 20261209100000_store_alignment.sql; the key
 *    (org_id, consent_event_id) to public.events);
 *  - `already_shared`: the file was shared with this developer before, even
 *    if that sharing was withdrawn (unique (file_id, to_org_id); question 352).
 */
export type ShareRefusal = 'not_a_buyer_file' | 'not_a_developer' | 'developer_not_confirmed' | 'consent_not_found' | 'already_shared'

/** Thrown by SharesCollection.append when the row breaks a share rule of the database. */
export class ShareRefusedError extends Error {
  readonly reason: ShareRefusal
  constructor(reason: ShareRefusal) {
    super(`The share was refused: ${reason}`)
    this.name = 'ShareRefusedError'
    this.reason = reason
  }
}

/**
 * Thrown when a second `file.share_withdrawn` event is written for a share
 * that is already withdrawn (shares pass, 11 December 2026). The database
 * keeps one per share with the unique index events_one_share_withdrawal
 * (20261211224000_one_share_withdrawal.sql); the local store checks and writes
 * with no await between them.
 */
export class ShareWithdrawnError extends Error {
  constructor() {
    super('This sharing is already withdrawn')
    this.name = 'ShareWithdrawnError'
  }
}

/** The event kind of a share's withdrawal: an event about the share (subject type `share`), never a change to it. */
export const SHARE_WITHDRAWN_EVENT = 'file.share_withdrawn'

/**
 * Thrown to a caller who may see reports when a write would mark a report as
 * filed without a filing, change a filed report, or record a filing without
 * being an officer. Callers who may not see reports get ReportAccessError first.
 */
export class ReportFiledError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ReportFiledError'
  }
}

/**
 * Thrown when an organisation uploads an officer approval while another
 * upload of its own still waits for the platform's check (neither accepted
 * nor returned). One waiting upload per organisation: the local store checks
 * and writes with no await between them, the database keeps it with the
 * unique key officer_approval_one_waiting.
 */
/**
 * Thrown when a provider's screening answer is older than one already kept
 * for the same party and list (ScreeningRow.providerObservedAt). The newer
 * answer stands; nothing is written.
 */
export class StaleProviderScreeningError extends Error {
  constructor() {
    super('A newer answer from the provider is already on record')
    this.name = 'StaleProviderScreeningError'
  }
}

/** True when `candidate` was read before the newest `providerObservedAt` among `kept` (rows of one party and list). */
export function providerScreeningIsStale(kept: ReadonlyArray<Pick<ScreeningRow, 'providerObservedAt'>>, candidate: string | null | undefined): boolean {
  if (candidate === null || candidate === undefined) return false
  const at = Date.parse(candidate)
  if (Number.isNaN(at)) throw new Error('providerObservedAt must be an ISO 8601 time')
  return kept.some((row) => typeof row.providerObservedAt === 'string' && Date.parse(row.providerObservedAt) > at)
}

/**
 * Thrown when a second ZIP is written for an inspection pack that already has
 * one. A pack's ZIP is written once, with the pack (exportInspectionPack). The
 * local store checks and writes with no await between them; the database
 * keeps it with the unique index files_one_zip_per_pack
 * (20261210294500_one_zip_per_inspection_pack.sql).
 */
export class InspectionZipExistsError extends Error {
  constructor() {
    super('This inspection pack already has its ZIP')
    this.name = 'InspectionZipExistsError'
  }
}

/**
 * Thrown when a rendition names a file of another kind, or no file of the
 * organisation: a buyer file's PDF must be about a buyer file, an inspection
 * pack's ZIP about an inspection pack (shares leftovers pass, 11 December
 * 2026). The database's rule is app.files_rendition_subject (IL004,
 * 20261209150100_bound_store_coverage.sql); the local store repeats it.
 * Otherwise a pack's ZIP could pose as a buyer file's PDF, or the reverse,
 * and be read by the wrong people.
 */
export class RenditionSubjectError extends Error {
  constructor() {
    super('A file of this kind is about a file of another kind')
    this.name = 'RenditionSubjectError'
  }
}

/** The file a rendition must be about, by the rendition's kind (app.files_rendition_subject). Other kinds are not renditions. */
export const RENDITION_SUBJECT_KIND: Readonly<Record<string, string>> = {
  buyer_file_pdf: 'buyer_file',
  inspection_pack_zip: 'inspection_pack',
}

/** A report for this trigger is already on record (reports_one_per_trigger). Says nothing an officer cannot read. */
export class ReportTriggerTakenError extends Error {
  constructor() {
    super('A report for this trigger is already on record')
    this.name = 'ReportTriggerTakenError'
  }
}

/**
 * A legal hold is evidence: never removed, placed live, its placing never
 * rewritten, released once with a reason (app.legal_holds_guard, IL001,
 * 20261210210000_retention_and_jobs.sql). The local store's copy of that rule.
 */
export class LegalHoldRecordError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'LegalHoldRecordError'
  }
}

export class OfficerApprovalWaitingError extends Error {
  constructor() {
    super('An officer approval is already waiting for its check')
    this.name = 'OfficerApprovalWaitingError'
  }
}

/**
 * The platform's check (an acceptance or a return) of an officer approval
 * upload that no longer waits: another check closed it first. The local store
 * refuses it with no await between the check and the write; the database
 * refuses it with IL006 (20261210180100_officer_approval_checked_once.sql).
 */
export class OfficerApprovalCheckedError extends Error {
  constructor() {
    super('This officer approval upload has already been checked')
    this.name = 'OfficerApprovalCheckedError'
  }
}

export class RowNotFoundError extends Error {
  constructor(collection: string) {
    super(`No such row in ${collection}`)
    this.name = 'RowNotFoundError'
  }
}

/**
 * The records of a trust or similar arrangement (trusts pass, 11 December
 * 2026): a trustee, settlor, beneficiary or protector is linked only beneath
 * a party of kind `legal_arrangement`; a class of beneficiaries is recorded
 * only on one, once, and never changed. The local store refuses with this;
 * the database refuses with IL001 (20261211213100_trust_parties.sql).
 */
export class ArrangementRecordError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ArrangementRecordError'
  }
}

/**
 * A deal's expected payment methods are written once, when it starts: they
 * are the baseline the real estate pack's payment monitoring rule compares
 * against (RE-076, with RE-031). The local store refuses a change from every
 * writer; the database refuses it with IL001
 * (20261210281000_team_invitations_polish.sql).
 */
export class ExpectedPaymentMethodsWrittenError extends Error {
  constructor() {
    super('Expected payment methods are written once, when the deal starts')
    this.name = 'ExpectedPaymentMethodsWrittenError'
  }
}
