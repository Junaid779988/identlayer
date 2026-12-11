// Sector pack types. A pack is data: the engine in ../engine evaluates it.
// Every rule carries a RuleSource. A rule with no source read behind it is
// marked 'unconfirmed' and points at a numbered open question in
// docs/OPEN_QUESTIONS.md. Nothing here is a regulatory fact on its own.
//
// Where the law or the Executive Regulations state a rule, the rule's
// `source` is that row, and the guidance rows that restate it go in
// `supportingSources`. A test checks that no supporting source outranks the
// primary one.

export type SectorPackId = 'ae.real_estate' | 'ae.dpms' | 'ae.csp' | 'ae.auditors'
export type SectorPackStatus = 'built' | 'not_built'
export type ColourToken = 'lagoon' | 'saffron' | 'iris' | 'rose'

export type PartyKind = 'individual' | 'company' | 'legal_arrangement'
export const PARTY_KINDS: readonly PartyKind[] = ['individual', 'company', 'legal_arrangement']

export type DealType = 'sale' | 'purchase'
export type Tenure = 'freehold' | 'leasehold' | 'other' | 'unknown'
export type PaymentMethod = 'bank_transfer' | 'cheque' | 'cash' | 'virtual_asset' | 'mortgage' | 'other'
export type VirtualAssetConversion = 'none' | 'from_virtual_asset' | 'to_virtual_asset'

/**
 * Every goAML report type a pack may name. REAR belongs to real estate and
 * DPMSR to dealers in precious metals and stones. RFIT is the fourth kind of
 * reply to an FIU request (SR-074). A pack lists only the types it uses.
 */
export type ReportTypeCode =
  | 'REAR'
  | 'DPMSR'
  | 'STR'
  | 'SAR'
  | 'HRC'
  | 'HRCA'
  | 'CNMR'
  | 'PNMR'
  | 'AIF'
  | 'AIFT'
  | 'RFI'
  | 'RFIT'

export type RiskRating = 'low' | 'medium' | 'high'

// ---------------------------------------------------------------------------
// Sources
// ---------------------------------------------------------------------------

/**
 * What kind of document a row comes from, strongest first. A circular or a
 * ministerial decision binds the businesses it is addressed to. Guidance says
 * of itself that it is not legislation and that the law prevails.
 */
export type Instrument =
  | 'law'
  | 'executive_regulations'
  | 'cabinet_resolution'
  | 'ministerial_decision'
  | 'circular'
  | 'guidance'

/** Strongest first. Used to check that a rule cites its strongest source first. */
export const INSTRUMENT_PRECEDENCE: readonly Instrument[] = [
  'law',
  'executive_regulations',
  'cabinet_resolution',
  'ministerial_decision',
  'circular',
  'guidance',
]

/** Lower is stronger. */
export function instrumentRank(instrument: Instrument): number {
  return INSTRUMENT_PRECEDENCE.indexOf(instrument)
}

/**
 * A row of docs/regulatory/requirements.json, copied word for word.
 *
 * `kind` is 'guidance' for every row, whatever the document, because that is
 * the name the first version used and code depends on it. Read `instrument`
 * to tell the law from guidance.
 */
export interface GuidanceSource {
  kind: 'guidance'
  /** The kind of document the row comes from. */
  instrument: Instrument
  /** Row id in docs/regulatory/requirements.json, for example RE-112. */
  requirementId: string
  url: string
  document: string
  section: string
  page: number
  /** Copied exactly from the row. A test compares it with the JSON. */
  quote: string
}

/** A rule the brief asks for that no source read supports. */
export interface UnconfirmedSource {
  kind: 'unconfirmed'
  /** Number of the item in docs/OPEN_QUESTIONS.md. */
  openQuestion: number
  note: string
}

export type RuleSource = GuidanceSource | UnconfirmedSource

export interface PackSourceDocument {
  id: string
  title: string
  url: string
  /** The kind of document. Optional so that a hand-built document still fits. */
  instrument?: Instrument
  /** ISO date the document was retrieved and read. */
  retrievedOn: string
  sha256: string
}

/** A known unknown. The console shows these to the officer. */
export interface PackGap {
  /** Number of the item in docs/OPEN_QUESTIONS.md. */
  openQuestion: number
  text: string
  /** Ids of the rules or report types the gap affects. */
  affects: string[]
}

export interface Supervisor {
  name: string
  shortName: string
  /** Plain-English limit of the supervisor's remit. */
  scope: string
  source: RuleSource
  supportingSources?: RuleSource[]
}

// ---------------------------------------------------------------------------
// Scope: which activities bring a business under the rules
// ---------------------------------------------------------------------------

/** One activity that brings a business into scope. */
export interface ScopeActivity {
  id: string
  /** Plain-English statement of the activity, as the cited row gives it. */
  text: string
}

/**
 * A pack-level rule saying when a business of this sector is a DNFBP at all.
 * For some sectors any transaction of the named kind is enough (real estate
 * brokers). For others a threshold applies (dealers in precious metals and
 * stones) or only listed services count (company service providers,
 * accountants). The console uses it at sign-up and in the programme documents.
 */
export interface ScopeRule {
  id: string
  /** Plain-English statement of the rule. */
  text: string
  /** The activities that bring the business into scope. Any one is enough. */
  activities: ScopeActivity[]
  /**
   * The amount in AED at or above which the activity is in scope. Null when
   * the cited row sets no threshold.
   */
  thresholdAed: number | null
  /** What the threshold measures. Null when there is no threshold. */
  thresholdBasis: 'single_or_linked_cash_transactions' | 'single_or_linked_transactions' | null
  source: RuleSource
  supportingSources?: RuleSource[]
}

// ---------------------------------------------------------------------------
// Compliance officer
// ---------------------------------------------------------------------------

/** The rule on appointing the compliance officer. Programme documents and onboarding use it. */
export interface ComplianceOfficerRule {
  /** Plain-English statement of the rule. */
  text: string
  /** The level the officer must hold in the business. */
  level: 'management'
  /**
   * 'prior' when the supervisor must approve the appointment before it is
   * made. Whether the approval must be in writing is recorded apart, because
   * the Executive Regulations and the guidance differ on it.
   */
  supervisorApproval: 'prior' | 'none'
  /** True only where the cited primary source itself says the approval is written. */
  approvalInWritingPerPrimarySource: boolean
  /** What the supporting guidance adds, in plain English. */
  note: string
  source: RuleSource
  supportingSources?: RuleSource[]
}

// ---------------------------------------------------------------------------
// Required checks
// ---------------------------------------------------------------------------

export interface ScreeningList {
  id: string
  name: string
}

export type ControlBasis = 'shares' | 'voting_rights' | 'other_control' | 'senior_managing_official'

export type ArrangementRole = 'trustee' | 'settlor' | 'protector' | 'beneficiary'

/**
 * The parties of a trust or similar arrangement, as ER-058 and DG-204 name
 * them: "Trustee, Settlor, Trust Protector, Beneficiaries, or classes of
 * Beneficiaries". The stored party link roles include them (trusts pass,
 * 11 December 2026), so the pack's arrangement_parties check can be met.
 */
export const ARRANGEMENT_ROLES: readonly ArrangementRole[] = ['trustee', 'settlor', 'beneficiary', 'protector']

export function isArrangementRole(role: string): role is ArrangementRole {
  return (ARRANGEMENT_ROLES as readonly string[]).includes(role)
}

export type RequiredCheckSpec =
  | { kind: 'identity_verification' }
  | { kind: 'representative_verification' }
  | { kind: 'sanctions_screening'; requiredLists: ScreeningList[] }
  | {
      kind: 'beneficial_ownership'
      /** A person holding this percentage or more is a beneficial owner. */
      thresholdPercent: number
      bases: ControlBasis[]
    }
  | { kind: 'senior_managing_official' }
  | { kind: 'nominee_disclosure' }
  | { kind: 'arrangement_parties'; requiredRoles: ArrangementRole[]; verifiedIfRecorded: ArrangementRole[] }
  | { kind: 'source_of_funds' }
  | {
      kind: 'source_of_wealth'
      /**
       * The categories of politically exposed person for which the check
       * applies whatever the rating. A category left out applies only once
       * the customer is rated high.
       */
      pepCategories: PepCategory[]
    }

export type RequiredCheckKind = RequiredCheckSpec['kind']

export interface RequiredCheck {
  id: string
  /** 'high_risk_or_pep' checks apply only to a high-risk customer or a politically exposed person. */
  appliesWhen: 'always' | 'high_risk_or_pep'
  /** Plain-English statement of the check. */
  text: string
  spec: RequiredCheckSpec
  source: RuleSource
  /** Further rows the check rests on, when one row does not carry all of it. */
  supportingSources?: RuleSource[]
}

// ---------------------------------------------------------------------------
// Reports and triggers
// ---------------------------------------------------------------------------

/**
 * Where a day count starts.
 * - 'officer_decision': the date the officer recorded the decision.
 * - 'freeze_or_rejection': the date the freeze was applied or the transaction rejected.
 * - 'suspension_or_rejection': the date the transaction was suspended or rejected.
 * - 'not_stated': the source gives a day count and no start point. The engine
 *   then counts from the officer's decision, the earliest date it could be.
 */
export type DeadlineStart = 'officer_decision' | 'freeze_or_rejection' | 'suspension_or_rejection' | 'not_stated'

/**
 * A filing deadline as the source states it. 'without_delay' has no day count.
 * A report with no deadline in any source read has `deadline: null`.
 */
export type DeadlineRule =
  | { kind: 'without_delay' }
  | { kind: 'business_days'; days: number; from: DeadlineStart }

/**
 * A deadline another source states for the same report. Kept beside the one
 * the engine counts, so the officer sees every period the sources give.
 */
export interface StatedDeadline {
  /** Plain-English statement of the period, its start point and its limits. */
  text: string
  /** The period as data, when the source gives one. */
  deadline: DeadlineRule | null
  source: RuleSource
}

export interface HoldRule {
  /** The transaction may only go ahead this many working days after reporting. */
  workingDays: number
  text: string
  source: RuleSource
}

/** Where a report is filed, as the cited row states it. */
export interface ReportPlatform {
  name: string
  text: string
  source: RuleSource
  supportingSources?: RuleSource[]
}

/**
 * A document the business must obtain and record for a report.
 * 'transaction' documents belong to the deal, not to a party.
 */
export interface ReportDocument {
  id: string
  appliesTo: PartyKind | 'transaction'
  /** Plain-English name of the document. */
  text: string
  source: RuleSource
}

/** Who receives a report or must be told of it. */
export interface ReportRecipient {
  id: string
  name: string
  /** How they are told: through the platform, by email and so on. */
  text: string
  source: RuleSource
}

export interface ReportTypeDef {
  code: ReportTypeCode
  /** Name as the sources give it. Acronyms the sources never expand are left as they are. */
  name: string
  /** Earlier names of the same report, when a source says it was renamed. */
  formerNames?: { name: string; source: RuleSource }[]
  description: string
  /** Who starts it: a pack trigger, an officer's recorded decision, or a request from the FIU. */
  raisedBy: 'engine_trigger' | 'officer_decision' | 'fiu_request'
  /** goAML form fields. Null until the report guides are read (open questions 6 and 10). */
  fields: null
  holdAfterReporting: HoldRule | null
  /** The filing platform. Left out when no source read names one. */
  platform?: ReportPlatform
  /** Documents to obtain and record, by party type. Left out when no source read lists any. */
  requiredDocuments?: ReportDocument[]
  /** Who receives the report. Left out when no source read says. */
  recipients?: ReportRecipient[]
  source: RuleSource
  supportingSources?: RuleSource[]
}

/** Which deals a deal-based trigger applies to. */
export interface DealScope {
  dealTypes: DealType[]
  tenures: Tenure[]
  /** An unknown tenure is treated as this, and the result carries a gap. */
  unknownTenureTreatedAs: Tenure
}

export type TriggerCondition =
  | {
      kind: 'cash_total_at_least'
      thresholdAed: number
      /** All cash payments on the same deal are added up, with no time window (open question 3). */
      aggregation: 'all_cash_on_same_deal_no_time_window'
      scope: DealScope
    }
  | { kind: 'payment_method'; method: PaymentMethod; scope: DealScope }
  | {
      /**
       * A threshold on payments by method and by the kind of counterparty,
       * with no property deal behind it. Added for the report of dealers in
       * precious metals and stones (DP and SR rows on the DPMSR). Evaluated
       * by evaluateTriggers(): the kind of counterparty is read from the
       * parties passed in the context.
       */
      kind: 'payment_total_at_least'
      thresholdAed: number
      methods: PaymentMethod[]
      counterpartyKinds: PartyKind[]
      /** How payments are added up. The pack must cite a row for the choice or carry a gap. */
      aggregation: 'single_transaction' | 'all_on_same_deal_no_time_window'
    }
  | { kind: 'virtual_asset_conversion'; directions: VirtualAssetConversion[]; scope: DealScope }
  | { kind: 'high_risk_country_link' }
  | { kind: 'sanctions_match_decision'; decision: 'confirmed' | 'partial' }
  | { kind: 'officer_flagged_suspicion' }

export interface ReportTrigger {
  id: string
  reportType: ReportTypeCode
  /** 'engine' triggers fire from deal data. 'officer_decision' triggers fire only from a recorded decision. */
  raisedBy: 'engine' | 'officer_decision'
  condition: TriggerCondition
  /** Null when no source read gives a deadline. */
  deadline: DeadlineRule | null
  /** The source of the deadline when it differs from the source of the trigger. */
  deadlineSource?: RuleSource
  /** Other periods the sources state for the same report. The engine counts `deadline`. */
  otherStatedDeadlines?: StatedDeadline[]
  /** Plain-English statement of the rule. */
  text: string
  source: RuleSource
  supportingSources?: RuleSource[]
  /** Open question numbers that qualify this trigger. */
  openQuestions: number[]
}

// ---------------------------------------------------------------------------
// Sanctions and proceed rules
// ---------------------------------------------------------------------------

/**
 * A step the sources require once an officer has ruled on a match. The steps
 * of one decision are listed in the order the sources give them.
 */
export interface SanctionsRule {
  id: string
  onDecision: 'confirmed' | 'partial'
  action:
    | 'freeze_without_delay'
    | 'do_not_proceed'
    | 'suspend_without_delay'
    | 'keep_in_place_until_instructed'
    | 'notify_by_email'
    | 'do_not_tell_anyone'
  text: string
  /** The outer limit in hours where the source defines one for "without delay". */
  withinHours?: number
  source: RuleSource
  supportingSources?: RuleSource[]
}

export type ProceedRuleKind =
  | 'high_rating_needs_enhanced_checks'
  | 'anonymity_enhanced_payment'
  | 'cdd_incomplete'
  | 'confirmed_sanctions_match'
  | 'sanctions_match_unresolved'
  | 'partial_match_suspended'
  | 'high_risk_country_hold'

export interface ProceedRule {
  id: string
  kind: ProceedRuleKind
  /** Plain-English reason shown to the officer when the rule blocks. */
  text: string
  /** True when no enhanced check or later step can lift the block. */
  absolute: boolean
  /**
   * 'officer_only' blockers reveal a sanctions match or a report to the FIU
   * and must never reach agents, buyers, sellers or developers.
   */
  visibility: 'all' | 'officer_only'
  source: RuleSource
  supportingSources?: RuleSource[]
}

// ---------------------------------------------------------------------------
// Risk
// ---------------------------------------------------------------------------

export type RiskCategory = 'customer' | 'transaction' | 'geographic' | 'channel' | 'other'

/** Facts a person records because data alone cannot show them. */
export type ObservationCode =
  | 'financial_profile_mismatch'
  | 'offshore_or_opaque_structure'
  | 'acts_through_third_party'
  | 'unusual_urgency_or_funding_pattern'
  | 'unusually_high_value'
  | 'funds_from_unconnected_jurisdiction'
  | 'funds_not_traceable'
  | 'introduced_by_intermediary'
  // Added for the dealers in precious metals and stones pack (ae.dpms). The
  // first five are facts about a deal with a customer or a supplier. The last
  // five are the risk factor groups of Step 2.1 of the responsible sourcing
  // regulations, recorded for a supplier of a gold refiner.
  | 'goods_from_high_risk_origin'
  | 'origin_of_goods_not_evidenced'
  | 'high_risk_product_features'
  | 'paid_with_cash_equivalent'
  | 'adverse_media'
  | 'supply_chain_counterparty_risk'
  | 'supply_chain_location_risk'
  | 'supply_chain_transaction_risk'
  | 'supply_chain_product_risk'
  | 'supply_chain_delivery_risk'

export type PepCategory =
  | 'foreign'
  | 'domestic'
  | 'former'
  | 'international_organisation'
  | 'family_or_close_associate'
  | 'unspecified'

export type RiskCondition =
  | { kind: 'observation'; code: ObservationCode }
  | { kind: 'pep'; categories: PepCategory[] }
  | { kind: 'foreign_legal_person'; homeCountry: string }
  | { kind: 'non_resident'; homeCountry: string }
  | { kind: 'ownership_layers_at_least'; layers: number }
  | { kind: 'nominee_in_ownership' }
  | { kind: 'party_country_on_high_risk_list' }
  | { kind: 'payment_country_on_high_risk_list' }
  | { kind: 'payment_method'; method: PaymentMethod }
  | { kind: 'third_party_payer' }
  | { kind: 'virtual_asset_involved' }
  | { kind: 'non_face_to_face' }
  | { kind: 'partial_sanctions_match' }
  | { kind: 'red_flags_recorded'; atLeast: number }
  | { kind: 'suspicion_reported' }
  | { kind: 'any_of'; conditions: RiskCondition[] }

export interface RatingFloor {
  rating: RiskRating
  /** Plain-English reason the rating cannot be lower. */
  text: string
  source: RuleSource
}

export interface RiskFactor {
  id: string
  category: RiskCategory
  /** Points added to the score. An identlayer default, not a figure from the guidance. */
  weight: number
  /** Plain-English reason shown to the officer. */
  reason: string
  condition: RiskCondition
  /** When set, the rating is at least this whenever the factor applies. */
  minimumRating?: RatingFloor
  /**
   * 'officer_only' reasons reveal that a report exists and must never reach
   * agents, buyers, sellers or developers.
   */
  visibility: 'all' | 'officer_only'
  source: RuleSource
}

export type RedFlagCategory = 'customer_behaviour' | 'transaction_behaviour' | 'geographic'

/**
 * A monitoring rule on how a deal is paid. The deal records the payment
 * methods the agent expected when it was started; the rule says the officer
 * should look at any change from that structure. The engine compares the two
 * (engine/payment-methods.ts) and the officer reads the result. It is a
 * prompt to look, never a finding and never a report trigger.
 */
export interface PaymentMonitoringRule {
  id: string
  /** Plain-English statement of what the officer should look at. */
  text: string
  source: RuleSource
  supportingSources?: RuleSource[]
}

export interface RedFlag {
  id: string
  category: RedFlagCategory
  /** The guidance's own sub-heading. */
  group: string
  text: string
  source: RuleSource
}

// ---------------------------------------------------------------------------
// Retention
// ---------------------------------------------------------------------------

export type RetentionEventKind =
  | 'relationship_ended'
  | 'occasional_transaction_completed'
  | 'inspection_completed'
  | 'investigation_completed'
  | 'final_judgment'
  | 'entity_dissolved'

export interface RetentionRule {
  years: number
  /** The period runs from the latest of the events, not the first. */
  from: 'latest_of'
  /** An event may cite its own row when the rule's main source does not list it. */
  events: { kind: RetentionEventKind; text: string; source?: RuleSource }[]
  text: string
  source: RuleSource
  supportingSources?: RuleSource[]
  /** Authorities may require a longer period. */
  extension: { text: string; source: RuleSource } | null
}

// ---------------------------------------------------------------------------
// The pack
// ---------------------------------------------------------------------------

export interface SectorPack {
  id: SectorPackId
  status: SectorPackStatus
  /** ISO 3166-1 alpha-2 country code. */
  jurisdiction: string
  supervisor: Supervisor | null
  /** When a business of this sector falls under the rules. Empty for a pack that is not built. */
  scope: ScopeRule[]
  /** Null for a pack that is not built. */
  complianceOfficer: ComplianceOfficerRule | null
  version: string
  /**
   * ISO date from which this version of the pack applies in the product.
   * It is the date the pack was assembled from its sources, not a legal
   * commencement date. Null for a pack that is not built.
   */
  effectiveDate: string | null
  colourToken: ColourToken
  sources: PackSourceDocument[]
  requiredChecks: Record<PartyKind, RequiredCheck[]>
  reportTypes: ReportTypeDef[]
  triggers: ReportTrigger[]
  sanctionsRules: SanctionsRule[]
  proceedRules: ProceedRule[]
  riskFactors: RiskFactor[]
  redFlags: RedFlag[]
  /**
   * Comparing how a deal is paid with how it was expected to be paid. Left
   * out of a pack whose sources read do not ask for it: no comparison is then
   * made, and nothing is shown.
   */
  paymentMonitoring?: PaymentMonitoringRule
  /** Null for a pack that is not built. */
  retention: RetentionRule | null
  gaps: PackGap[]
}

/** Every sourced rule in a pack, flattened. Used by tests and by the console's source drawer. */
export interface SourcedRule {
  ruleType:
    | 'supervisor'
    | 'scope'
    | 'compliance_officer'
    | 'required_check'
    | 'required_check_supporting'
    | 'report_type'
    | 'report_former_name'
    | 'report_platform'
    | 'report_document'
    | 'report_recipient'
    | 'report_hold'
    | 'trigger'
    | 'trigger_deadline'
    | 'trigger_other_deadline'
    | 'sanctions_rule'
    | 'proceed_rule'
    | 'risk_factor'
    | 'risk_floor'
    | 'red_flag'
    | 'payment_monitoring'
    | 'retention'
    | 'retention_event'
    | 'retention_extension'
    /** A further row behind a rule of any type. Its id is the rule's id plus '.supporting.N'. */
    | 'supporting'
  id: string
  source: RuleSource
  /** For a 'supporting' entry: the id of the rule it supports. */
  supports?: string
}

export function listSourcedRules(pack: SectorPack): SourcedRule[] {
  const rules: SourcedRule[] = []
  const supporting = (id: string, sources: RuleSource[] | undefined): void => {
    for (const [index, source] of (sources ?? []).entries()) {
      rules.push({ ruleType: 'supporting', id: `${id}.supporting.${index + 1}`, source, supports: id })
    }
  }
  if (pack.supervisor) {
    rules.push({ ruleType: 'supervisor', id: `${pack.id}.supervisor`, source: pack.supervisor.source })
    supporting(`${pack.id}.supervisor`, pack.supervisor.supportingSources)
  }
  for (const rule of pack.scope) {
    rules.push({ ruleType: 'scope', id: rule.id, source: rule.source })
    supporting(rule.id, rule.supportingSources)
  }
  if (pack.complianceOfficer) {
    rules.push({ ruleType: 'compliance_officer', id: `${pack.id}.compliance_officer`, source: pack.complianceOfficer.source })
    supporting(`${pack.id}.compliance_officer`, pack.complianceOfficer.supportingSources)
  }
  for (const kind of PARTY_KINDS) {
    for (const check of pack.requiredChecks[kind]) {
      rules.push({ ruleType: 'required_check', id: `${kind}:${check.id}`, source: check.source })
      for (const [index, source] of (check.supportingSources ?? []).entries()) {
        rules.push({
          ruleType: 'required_check_supporting',
          id: `${kind}:${check.id}.supporting.${index + 1}`,
          source,
          supports: `${kind}:${check.id}`,
        })
      }
    }
  }
  for (const report of pack.reportTypes) {
    rules.push({ ruleType: 'report_type', id: report.code, source: report.source })
    supporting(report.code, report.supportingSources)
    for (const [index, former] of (report.formerNames ?? []).entries()) {
      rules.push({ ruleType: 'report_former_name', id: `${report.code}.former_name.${index + 1}`, source: former.source })
    }
    if (report.platform) {
      rules.push({ ruleType: 'report_platform', id: `${report.code}.platform`, source: report.platform.source })
      supporting(`${report.code}.platform`, report.platform.supportingSources)
    }
    for (const document of report.requiredDocuments ?? []) {
      rules.push({ ruleType: 'report_document', id: `${report.code}.document.${document.id}`, source: document.source })
    }
    for (const recipient of report.recipients ?? []) {
      rules.push({ ruleType: 'report_recipient', id: `${report.code}.recipient.${recipient.id}`, source: recipient.source })
    }
    if (report.holdAfterReporting) {
      rules.push({ ruleType: 'report_hold', id: `${report.code}.hold`, source: report.holdAfterReporting.source })
    }
  }
  for (const trigger of pack.triggers) {
    rules.push({ ruleType: 'trigger', id: trigger.id, source: trigger.source })
    supporting(trigger.id, trigger.supportingSources)
    if (trigger.deadlineSource) {
      rules.push({ ruleType: 'trigger_deadline', id: `${trigger.id}.deadline`, source: trigger.deadlineSource })
    }
    for (const [index, other] of (trigger.otherStatedDeadlines ?? []).entries()) {
      rules.push({ ruleType: 'trigger_other_deadline', id: `${trigger.id}.other_deadline.${index + 1}`, source: other.source })
    }
  }
  for (const rule of pack.sanctionsRules) {
    rules.push({ ruleType: 'sanctions_rule', id: rule.id, source: rule.source })
    supporting(rule.id, rule.supportingSources)
  }
  for (const rule of pack.proceedRules) {
    rules.push({ ruleType: 'proceed_rule', id: rule.id, source: rule.source })
    supporting(rule.id, rule.supportingSources)
  }
  for (const factor of pack.riskFactors) {
    rules.push({ ruleType: 'risk_factor', id: factor.id, source: factor.source })
    if (factor.minimumRating) {
      rules.push({ ruleType: 'risk_floor', id: `${factor.id}.floor`, source: factor.minimumRating.source })
    }
  }
  for (const flag of pack.redFlags) rules.push({ ruleType: 'red_flag', id: flag.id, source: flag.source })
  if (pack.paymentMonitoring) {
    rules.push({ ruleType: 'payment_monitoring', id: pack.paymentMonitoring.id, source: pack.paymentMonitoring.source })
    supporting(pack.paymentMonitoring.id, pack.paymentMonitoring.supportingSources)
  }
  if (pack.retention) {
    rules.push({ ruleType: 'retention', id: `${pack.id}.retention`, source: pack.retention.source })
    supporting(`${pack.id}.retention`, pack.retention.supportingSources)
    for (const event of pack.retention.events) {
      if (event.source) rules.push({ ruleType: 'retention_event', id: `${pack.id}.retention.event.${event.kind}`, source: event.source })
    }
    if (pack.retention.extension) {
      rules.push({
        ruleType: 'retention_extension',
        id: `${pack.id}.retention.extension`,
        source: pack.retention.extension.source,
      })
    }
  }
  return rules
}
