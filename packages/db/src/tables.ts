/**
 * How each Store collection maps onto a table in supabase/migrations.
 *
 * Every column is read as text and decoded here, and every value is written
 * as text and cast on the server, so the drivers never guess a type.
 */
import type { SqlParam } from './sql'

export type ColumnKind = 'uuid' | 'text' | 'bool' | 'num' | 'ts' | 'date' | 'json' | 'textarr'

export interface Column {
  /** Column name in the table. */
  col: string
  kind: ColumnKind
  /** The Postgres type to cast a written value to, when it is not the kind's own (enums). */
  pg?: string
}

export interface Table {
  name: string
  /** The column that holds the Store's `orgId`. Null for organisations. */
  orgColumn: string | null
  /** Store field name to column. `id` and `createdAt` are added for every table. */
  columns: Record<string, Column>
  /**
   * A column the database sets in the order rows are appended, which breaks a
   * tie of equal `created_at` when the store lists rows. Without one the tie
   * is broken by the (random) id. See supabase/migrations/20261209110000_append_order.sql.
   */
  appendOrder?: string
}

const uuid = (col: string): Column => ({ col, kind: 'uuid' })
const text = (col: string): Column => ({ col, kind: 'text' })
const bool = (col: string): Column => ({ col, kind: 'bool' })
const num = (col: string): Column => ({ col, kind: 'num' })
const ts = (col: string): Column => ({ col, kind: 'ts' })
const date = (col: string): Column => ({ col, kind: 'date' })
const json = (col: string): Column => ({ col, kind: 'json' })
const textarr = (col: string): Column => ({ col, kind: 'textarr' })
const enumOf = (col: string, type: string): Column => ({ col, kind: 'text', pg: `public.${type}` })

const org = (name: string, columns: Record<string, Column>, orgColumn = 'org_id'): Table => ({ name, orgColumn, columns })

export const TABLES = {
  organisations: {
    name: 'organisations',
    orgColumn: null,
    columns: {
      type: enumOf('type', 'org_type'),
      name: text('name'),
      slug: text('slug'),
      tradeLicenceNumber: text('trade_licence_number'),
      licensingAuthority: text('licensing_authority'),
      jurisdictionKind: enumOf('jurisdiction_kind', 'jurisdiction_kind'),
      goamlOrgReference: text('goaml_org_reference'),
      branding: json('branding'),
      settings: json('settings'),
      sectorPackIds: textarr('sector_pack_ids'),
      plan: text('plan'),
    },
  },
  memberships: org('memberships', { userId: uuid('user_id'), role: enumOf('role', 'membership_role'), mfaRequired: bool('mfa_required') }),
  managedAssignments: org(
    'managed_assignments',
    { clientOrgId: uuid('client_org_id'), userId: uuid('user_id'), namedAsOfficer: bool('named_as_officer'), clientPlan: text('client_plan') },
    'managed_org_id',
  ),
  officerApprovals: org('officer_approvals', {
    userId: uuid('user_id'),
    kind: enumOf('kind', 'officer_approval_kind'),
    outsourced: bool('outsourced'),
    moetApprovalReference: text('moet_approval_reference'),
    documentPath: text('document_path'),
    approvedAt: ts('approved_at'),
  }),
  parties: org('parties', {
    kind: enumOf('kind', 'party_kind'),
    displayName: text('display_name'),
    residenceCountry: text('residence_country'),
    nationalityCountry: text('nationality_country'),
    sumsubApplicantId: text('sumsub_applicant_id'),
    riskRating: enumOf('risk_rating', 'risk_rating'),
    status: text('status'),
    beneficiaryClass: text('beneficiary_class'),
  }),
  partyLinks: org('party_links', {
    parentPartyId: uuid('parent_party_id'),
    childPartyId: uuid('child_party_id'),
    role: enumOf('role', 'party_link_role'),
    ownershipPercent: num('ownership_percent'),
    controlBasis: enumOf('control_basis', 'control_basis'),
    isNominee: bool('is_nominee'),
  }),
  deals: org('deals', {
    sector: text('sector'),
    type: enumOf('type', 'deal_type'),
    emirate: text('emirate'),
    community: text('community'),
    unit: text('unit'),
    permitOrTitleReference: text('permit_or_title_reference'),
    tenure: enumOf('tenure', 'deal_tenure'),
    priceAed: num('price_aed'),
    expectedPaymentMethods: textarr('expected_payment_methods'),
    status: text('status'),
    agentUserId: uuid('agent_user_id'),
  }),
  dealParties: org('deal_parties', { dealId: uuid('deal_id'), partyId: uuid('party_id'), side: enumOf('side', 'deal_side') }),
  payments: org('payments', {
    dealId: uuid('deal_id'),
    payerPartyId: uuid('payer_party_id'),
    method: enumOf('method', 'payment_method'),
    amountAed: num('amount_aed'),
    paidOn: date('paid_on'),
    thirdPartyPayer: bool('third_party_payer'),
    virtualAssetConversion: enumOf('virtual_asset_conversion', 'virtual_asset_conversion'),
    anonymityEnhanced: bool('anonymity_enhanced'),
  }),
  links: org('links', {
    partyId: uuid('party_id'),
    dealId: uuid('deal_id'),
    purpose: text('purpose'),
    tokenHash: text('token_hash'),
    expiresAt: ts('expires_at'),
    usedAt: ts('used_at'),
  }),
  verifications: org('verifications', {
    partyId: uuid('party_id'),
    provider: text('provider'),
    providerReference: text('provider_reference'),
    level: text('level'),
    status: text('status'),
    reviewAnswer: text('review_answer'),
    resultHash: text('result_hash'),
    rejectType: text('reject_type'),
  }),
  screenings: org('screenings', {
    partyId: uuid('party_id'),
    listId: text('list_id'),
    listVersionHash: text('list_version_hash'),
    result: text('result'),
    matches: json('matches'),
    /* 20261210241100_provider_screening_order.sql: a provider's answer older than one kept is refused (ILS01). */
    providerObservedAt: ts('provider_observed_at'),
  }),
  matchDecisions: org('match_decisions', {
    partyId: uuid('party_id'),
    listEntryReference: text('list_entry_reference'),
    screeningId: uuid('screening_id'),
    decision: enumOf('decision', 'match_decision_kind'),
    reason: text('reason'),
    decidedBy: uuid('decided_by'),
    decidedAt: ts('decided_at'),
    listEntryHash: text('list_entry_hash'),
  }),
  sourceOfFunds: org('source_of_funds', {
    partyId: uuid('party_id'),
    dealId: uuid('deal_id'),
    kind: enumOf('kind', 'funds_kind'),
    sourceType: text('source_type'),
    amountAed: num('amount_aed'),
    description: text('description'),
    documentPaths: textarr('document_paths'),
    verifiedBy: uuid('verified_by'),
    verifiedAt: ts('verified_at'),
  }),
  /* Risk assessments, supplier files and programme records, read back in the order they were appended. */
  riskAssessments: {
    ...org('risk_assessments', {
      /* deal, party, supplier_file or programme (20261209110000_append_order.sql). */
      subjectType: text('subject_type'),
      /* Read and filtered by subject_key; written to subject_id or subject_ref by the store. */
      subjectId: text('subject_key'),
      score: num('score'),
      rating: text('rating'),
      factors: json('factors'),
      engineVersion: text('engine_version'),
      packVersion: text('pack_version'),
      /* The high-risk country list the rating read (20261211170500_risk_country_list.sql). Null before it, or with no list. */
      countryList: json('country_list'),
    }),
    appendOrder: 'append_seq',
  },
  enhancedChecks: org('enhanced_checks', {
    subjectType: enumOf('subject_type', 'subject_kind'),
    subjectId: uuid('subject_id'),
    measure: text('measure'),
    finding: text('finding'),
    recordedBy: uuid('recorded_by'),
  }),
  decisions: org('decisions', {
    subjectType: enumOf('subject_type', 'subject_kind'),
    subjectId: uuid('subject_id'),
    decision: enumOf('decision', 'decision_kind'),
    reason: text('reason'),
    officerUserId: uuid('officer_user_id'),
  }),
  reports: org('reports', {
    type: enumOf('type', 'report_type'),
    dealId: uuid('deal_id'),
    partyId: uuid('party_id'),
    status: enumOf('status', 'report_status'),
    triggerRuleId: text('trigger_rule_id'),
    dueAt: ts('due_at'),
    holdUntil: ts('hold_until'),
    goamlReference: text('goaml_reference'),
    filedBy: uuid('filed_by'),
    filedAt: ts('filed_at'),
    payload: json('payload'),
    /* One report per key in an organisation (reports_one_per_trigger, 20261211121500_every_decider_write.sql). */
    triggerKey: text('trigger_key'),
  }),
  reportFilings: org('report_filings', {
    reportId: uuid('report_id'),
    goamlReference: text('goaml_reference'),
    filedBy: uuid('filed_by'),
    filedAt: ts('filed_at'),
    goamlFiledOn: date('goaml_filed_on'),
  }),
  files: org('files', {
    kind: enumOf('kind', 'file_kind'),
    subjectId: uuid('subject_id'),
    manifest: json('manifest'),
    rootHash: text('root_hash'),
    storagePath: text('storage_path'),
    retainUntil: date('retain_until'),
  }),
  shares: org('shares', {
    fileId: uuid('file_id'),
    toOrgId: uuid('to_org_id'),
    /* Read as the hash when the share names one, else the event id. Written by the store (./postgres-store.ts). */
    consentEventId: text('consent_event_hash'),
    sharedBy: uuid('shared_by'),
  }),
  accessLog: org('access_log', {
    fileId: uuid('file_id'),
    emergencyAccessId: uuid('emergency_access_id'),
    subjectType: text('subject_type'),
    subjectId: uuid('subject_id'),
    storedPath: text('stored_path'),
    viewerUserId: uuid('viewer_user_id'),
    viewerOrgId: uuid('viewer_org_id'),
    at: ts('at'),
  }),
  retentionEvents: org('retention_events', {
    subjectType: enumOf('subject_type', 'subject_kind'),
    subjectId: uuid('subject_id'),
    kind: enumOf('kind', 'retention_event_kind'),
    occurredOn: date('occurred_on'),
  }),
  legalHolds: org('legal_holds', {
    subjectType: enumOf('subject_type', 'subject_kind'),
    subjectId: uuid('subject_id'),
    reason: text('reason'),
    placedBy: uuid('placed_by'),
    releasedAt: ts('released_at'),
    /* 20261210210000_retention_and_jobs.sql: who released the hold and why. */
    releasedBy: uuid('released_by'),
    releaseReason: text('release_reason'),
  }),
  emergencyAccess: org('emergency_access', {
    platformUserId: uuid('platform_user_id'),
    reason: text('reason'),
    /* Stamped by the database (emergency_access_stamp). Read, never written. */
    grantedAt: ts('granted_at'),
    expiresAt: ts('expires_at'),
  }),
} as const satisfies Record<string, Table>

export type TableName = keyof typeof TABLES

/* Reading */

/** The select expression for one column, aliased to the Store field name. */
export function selectExpression(field: string, column: Column, prefix = ''): string {
  const ref = `${prefix}${column.col}`
  const alias = `"${field}"`
  switch (column.kind) {
    case 'ts':
      return `to_char(${ref} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') as ${alias}`
    case 'textarr':
      return `to_jsonb(${ref})::text as ${alias}`
    case 'num':
      return `${ref}::float8::text as ${alias}`
    default:
      return `${ref}::text as ${alias}`
  }
}

export function decode(column: Column, value: unknown): unknown {
  if (value === null || value === undefined) return null
  const raw = String(value)
  switch (column.kind) {
    case 'bool':
      return raw === 'true' || raw === 't'
    case 'num':
      return Number(raw)
    case 'json':
    case 'textarr':
      return JSON.parse(raw) as unknown
    default:
      return raw
  }
}

/* Writing */

/** The placeholder for parameter `n`, cast to the column's type. */
export function placeholder(column: Column, n: number): string {
  const p = `$${n}::text`
  if (column.pg !== undefined) return `${p}::${column.pg}`
  switch (column.kind) {
    case 'uuid':
      return `${p}::uuid`
    case 'bool':
      return `${p}::boolean`
    case 'num':
      return `${p}::numeric`
    case 'ts':
      return `${p}::timestamptz`
    case 'date':
      return `${p}::date`
    case 'json':
      return `${p}::jsonb`
    case 'textarr':
      return `array(select v from jsonb_array_elements_text(${p}::jsonb) with ordinality as e(v, n) order by n)`
    default:
      return p
  }
}

export function encode(column: Column, value: unknown): SqlParam {
  if (value === null || value === undefined) return null
  switch (column.kind) {
    case 'bool':
      return value === true ? 'true' : 'false'
    case 'num':
      return String(value)
    case 'json':
    case 'textarr':
      return JSON.stringify(value)
    case 'date': {
      const raw = String(value)
      return /^\d{4}-\d{2}-\d{2}/.test(raw) ? raw.slice(0, 10) : raw
    }
    default:
      return String(value)
  }
}
