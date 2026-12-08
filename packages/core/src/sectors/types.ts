// Sector pack types. A pack is data: the engine in ../engine evaluates it.
// Every rule carries a RuleSource. A rule with no source read behind it is
// marked 'unconfirmed' and points at a numbered open question in
// docs/OPEN_QUESTIONS.md. Nothing here is a regulatory fact on its own.

export type SectorPackId = 'ae.real_estate' | 'ae.dpms' | 'ae.csp' | 'ae.auditors'
export type SectorPackStatus = 'built' | 'not_built'
export type ColourToken = 'lagoon' | 'saffron' | 'iris' | 'rose'

export type PartyKind = 'individual' | 'company' | 'legal_arrangement'
export const PARTY_KINDS: readonly PartyKind[] = ['individual', 'company', 'legal_arrangement']

export type DealType = 'sale' | 'purchase'
export type Tenure = 'freehold' | 'leasehold' | 'other' | 'unknown'
export type PaymentMethod = 'bank_transfer' | 'cheque' | 'cash' | 'virtual_asset' | 'mortgage' | 'other'
export type VirtualAssetConversion = 'none' | 'from_virtual_asset' | 'to_virtual_asset'

export type ReportTypeCode = 'REAR' | 'STR' | 'SAR' | 'HRC' | 'HRCA' | 'CNMR' | 'PNMR' | 'AIF' | 'AIFT' | 'RFI'

export type RiskRating = 'low' | 'medium' | 'high'

// ---------------------------------------------------------------------------
// Sources
// ---------------------------------------------------------------------------

/** A row of docs/regulatory/requirements.json, copied word for word. */
export interface GuidanceSource {
  kind: 'guidance'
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
 * A filing deadline as the source states it. 'without_delay' has no day count.
 * A report with no deadline in any source read has `deadline: null`.
 */
export type DeadlineRule =
  | { kind: 'without_delay' }
  | { kind: 'business_days'; days: number; from: 'officer_decision' }

export interface HoldRule {
  /** The transaction may only go ahead this many working days after reporting. */
  workingDays: number
  text: string
  source: RuleSource
}

export interface ReportTypeDef {
  code: ReportTypeCode
  /** Name as the sources give it. Acronyms the sources never expand are left as they are. */
  name: string
  description: string
  /** Who starts it: a pack trigger, an officer's recorded decision, or a request from the FIU. */
  raisedBy: 'engine_trigger' | 'officer_decision' | 'fiu_request'
  /** goAML form fields. Null until the report guides are read (open questions 6 and 10). */
  fields: null
  holdAfterReporting: HoldRule | null
  source: RuleSource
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
  /** Plain-English statement of the rule. */
  text: string
  source: RuleSource
  /** Open question numbers that qualify this trigger. */
  openQuestions: number[]
}

// ---------------------------------------------------------------------------
// Sanctions and proceed rules
// ---------------------------------------------------------------------------

export interface SanctionsRule {
  id: string
  onDecision: 'confirmed' | 'partial'
  action: 'freeze_without_delay' | 'do_not_proceed'
  text: string
  source: RuleSource
}

export type ProceedRuleKind =
  | 'high_rating_needs_enhanced_checks'
  | 'anonymity_enhanced_payment'
  | 'cdd_incomplete'
  | 'confirmed_sanctions_match'
  | 'sanctions_match_unresolved'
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
  | 'final_judgment'
  | 'entity_dissolved'

export interface RetentionRule {
  years: number
  /** The period runs from the latest of the events, not the first. */
  from: 'latest_of'
  events: { kind: RetentionEventKind; text: string }[]
  text: string
  source: RuleSource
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
  /** Null for a pack that is not built. */
  retention: RetentionRule | null
  gaps: PackGap[]
}

/** Every sourced rule in a pack, flattened. Used by tests and by the console's source drawer. */
export interface SourcedRule {
  ruleType:
    | 'supervisor'
    | 'required_check'
    | 'required_check_supporting'
    | 'report_type'
    | 'report_hold'
    | 'trigger'
    | 'trigger_deadline'
    | 'sanctions_rule'
    | 'proceed_rule'
    | 'risk_factor'
    | 'risk_floor'
    | 'red_flag'
    | 'retention'
    | 'retention_extension'
  id: string
  source: RuleSource
}

export function listSourcedRules(pack: SectorPack): SourcedRule[] {
  const rules: SourcedRule[] = []
  if (pack.supervisor) rules.push({ ruleType: 'supervisor', id: `${pack.id}.supervisor`, source: pack.supervisor.source })
  for (const kind of PARTY_KINDS) {
    for (const check of pack.requiredChecks[kind]) {
      rules.push({ ruleType: 'required_check', id: `${kind}:${check.id}`, source: check.source })
      for (const [index, source] of (check.supportingSources ?? []).entries()) {
        rules.push({ ruleType: 'required_check_supporting', id: `${kind}:${check.id}.supporting.${index + 1}`, source })
      }
    }
  }
  for (const report of pack.reportTypes) {
    rules.push({ ruleType: 'report_type', id: report.code, source: report.source })
    if (report.holdAfterReporting) {
      rules.push({ ruleType: 'report_hold', id: `${report.code}.hold`, source: report.holdAfterReporting.source })
    }
  }
  for (const trigger of pack.triggers) {
    rules.push({ ruleType: 'trigger', id: trigger.id, source: trigger.source })
    if (trigger.deadlineSource) {
      rules.push({ ruleType: 'trigger_deadline', id: `${trigger.id}.deadline`, source: trigger.deadlineSource })
    }
  }
  for (const rule of pack.sanctionsRules) rules.push({ ruleType: 'sanctions_rule', id: rule.id, source: rule.source })
  for (const rule of pack.proceedRules) rules.push({ ruleType: 'proceed_rule', id: rule.id, source: rule.source })
  for (const factor of pack.riskFactors) {
    rules.push({ ruleType: 'risk_factor', id: factor.id, source: factor.source })
    if (factor.minimumRating) {
      rules.push({ ruleType: 'risk_floor', id: `${factor.id}.floor`, source: factor.minimumRating.source })
    }
  }
  for (const flag of pack.redFlags) rules.push({ ruleType: 'red_flag', id: flag.id, source: flag.source })
  if (pack.retention) {
    rules.push({ ruleType: 'retention', id: `${pack.id}.retention`, source: pack.retention.source })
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
