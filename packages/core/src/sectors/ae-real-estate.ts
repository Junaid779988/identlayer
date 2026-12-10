// ae.real_estate: real estate agents and brokers supervised by the Ministry of
// Economy and Tourism (mainland and commercial free zones only).
//
// Every rule cites a row of docs/regulatory/requirements.json through g().
// Where the law, the Executive Regulations, a cabinet resolution or a circular
// states a rule, that row is the rule's `source` and the guidance rows that
// restate it are `supportingSources`. Rules only the guidance states cite the
// guidance. Flag and reason texts are plain-English restatements of the cited
// row. Where the sources are silent or disagree the pack says so in `gaps`
// and does not fill the hole.
//
// After citing a new row id here, run
// node scripts/regulatory/sync-pack-rows.mjs to copy the row into
// guidance-rows.ts.

import { guidance as g, GUIDANCE_DOCUMENTS } from './guidance-rows'
import type {
  ComplianceOfficerRule,
  DealScope,
  PackGap,
  PaymentMonitoringRule,
  ProceedRule,
  RedFlag,
  RedFlagCategory,
  ReportDocument,
  ReportPlatform,
  ReportRecipient,
  ReportTrigger,
  ReportTypeDef,
  RequiredCheck,
  RetentionRule,
  RiskFactor,
  RuleSource,
  SanctionsRule,
  ScopeRule,
  ScreeningList,
  SectorPack,
} from './types'

/** The cash threshold for the Real Estate Activity Report, in AED (CR-004, RE-112). */
export const REAR_CASH_THRESHOLD_AED = 55_000

/** A person holding this percentage or more is a beneficial owner (ER-055, DG-202). */
export const BENEFICIAL_OWNER_THRESHOLD_PERCENT = 25

/** The REAR applies to the sale or purchase of freehold property (CR-004, RE-112). */
const FREEHOLD_SCOPE: DealScope = {
  dealTypes: ['sale', 'purchase'],
  tenures: ['freehold'],
  unknownTenureTreatedAs: 'freehold',
}

// ---------------------------------------------------------------------------
// Scope and compliance officer
// ---------------------------------------------------------------------------

const scope: ScopeRule[] = [
  {
    id: 'scope.real_estate_brokers',
    text: 'A real estate broker or agent falls under the rules when it concludes transactions or settlements for its customers in the purchase or sale of real estate. No amount applies. Leasing is not named.',
    activities: [
      {
        id: 'purchase_or_sale',
        text: 'Concluding transactions or settlements on behalf of customers in relation to the purchase or sale of real estate.',
      },
    ],
    thresholdAed: null,
    thresholdBasis: null,
    source: g('ER-015'),
    // CR-002 shows who the REAR circular is addressed to.
    supportingSources: [g('CR-002')],
  },
]

const complianceOfficer: ComplianceOfficerRule = {
  text: 'Appoint a compliance officer at management level, who decides independently and has suitable competence and experience. The supervisor must approve the appointment before it is made.',
  level: 'management',
  supervisorApproval: 'prior',
  // ER-093 says "prior approval". Only the Guidelines (DG-083) say "prior written approval".
  approvalInWritingPerPrimarySource: false,
  note: 'The Executive Regulations require prior approval. The Guidelines ask for prior written approval. Ask for the approval in writing: it meets both (open question 34).',
  source: g('ER-087'),
  supportingSources: [g('ER-093'), g('DG-083')],
}

// ---------------------------------------------------------------------------
// Required checks
// ---------------------------------------------------------------------------

/**
 * The two lists the sources name: the local terrorist list and the UN
 * Security Council consolidated list (TF-015, RE-026). The Executive Office
 * publishes both on its website (TF-007). No source read gives a file format,
 * so no address is shipped here (open question 7).
 */
export const AE_MANDATORY_SCREENING_LISTS: ScreeningList[] = [
  { id: 'ae_terrorist_lists', name: 'UAE terrorist lists' },
  { id: 'unsc_consolidated', name: 'UN Security Council consolidated sanctions list' },
]

const identityCheck: RequiredCheck = {
  id: 'identity',
  appliesWhen: 'always',
  text: 'Verify the identity of every party on both sides of the deal before the relationship starts or a transaction is carried out.',
  spec: { kind: 'identity_verification' },
  // FL-051 is the duty in the law. ER-046 and ER-038 say what to verify and
  // when. RE-015 adds "connected counterparties", which the pack reads as
  // every party on both sides (open question 15).
  source: g('FL-051'),
  supportingSources: [g('ER-046'), g('ER-038'), g('RE-015')],
}

const representativeCheck: RequiredCheck = {
  id: 'representatives',
  appliesWhen: 'always',
  text: 'Identify anyone acting on behalf of a party, verify their identity and check that they are authorised to act.',
  spec: { kind: 'representative_verification' },
  source: g('ER-051'),
  supportingSources: [g('DG-192')],
}

const screeningCheck: RequiredCheck = {
  id: 'screening',
  appliesWhen: 'always',
  text: 'Screen the party, its beneficial owners and other related parties against the UAE terrorist lists and the UN Security Council consolidated list, before the relationship starts or any transaction goes ahead, and again whenever a list changes.',
  spec: { kind: 'sanctions_screening', requiredLists: AE_MANDATORY_SCREENING_LISTS },
  // TF-015 is the duty to screen constantly and on every list change. TF-016
  // lists who is screened, beneficial owners and related parties included.
  // TF-017 sets the timing. RE-052 is the guidance row that extends screening
  // to beneficial owners and relevant parties; RE-026 names the two lists.
  source: g('TF-015'),
  supportingSources: [g('TF-016'), g('TF-017'), g('RE-052'), g('RE-026')],
}

const sourceOfFundsCheck: RequiredCheck = {
  id: 'source_of_funds',
  appliesWhen: 'always',
  text: 'Verify the source of funds. This applies to every property transaction, not only higher-risk ones.',
  spec: { kind: 'source_of_funds' },
  // Only the real estate guidance asks for this on every transaction. The
  // Executive Regulations ask for the source of funds "where necessary"
  // (ER-044) and as an enhanced measure (ER-029). The pack keeps the stricter
  // guidance rule, so the guidance row stays the source (open question 33).
  source: g('RE-030'),
}

const sourceOfWealthCheck: RequiredCheck = {
  id: 'source_of_wealth',
  appliesWhen: 'high_risk_or_pep',
  text: 'Verify the source of wealth for a high-risk customer, and for a politically exposed person. For a domestic or former politically exposed person this applies once the officer has assessed the relationship as high risk.',
  // ER-067 makes the source of funds and wealth a fixed measure for a foreign
  // politically exposed person. ER-069 applies it to domestic ones, and to
  // those of international organisations, only where the relationship is high
  // risk. ER-029 lists it as an enhanced measure. DG-226 applies it to every
  // politically exposed person and DG-228 excepts domestic and former ones.
  // The pack follows the guidance where it is stricter (international
  // organisations stay in pepCategories) and where it is the only source
  // (former ones stay out: open question 30).
  spec: {
    kind: 'source_of_wealth',
    pepCategories: ['foreign', 'international_organisation', 'family_or_close_associate', 'unspecified'],
  },
  source: g('ER-067'),
  supportingSources: [g('ER-069'), g('ER-029'), g('DG-220'), g('DG-226'), g('DG-228')],
}

const beneficialOwnershipCheck: RequiredCheck = {
  id: 'beneficial_owners',
  appliesWhen: 'always',
  text: 'Trace ownership through every layer to the people who hold 25% or more of the shares or voting rights, or who control the customer by other means, and verify each of them.',
  spec: {
    kind: 'beneficial_ownership',
    thresholdPercent: BENEFICIAL_OWNER_THRESHOLD_PERCENT,
    bases: ['shares', 'voting_rights', 'other_control'],
  },
  // ER-055 sets 25% or more of an ownership interest or shares. ER-056 adds
  // control by other means. FL-003 is the definition in the law, which gives
  // no percentage. Voting rights and looking through every layer come from
  // the Guidelines (DG-202).
  source: g('ER-055'),
  supportingSources: [g('ER-056'), g('FL-003'), g('DG-202')],
}

const seniorManagingOfficialCheck: RequiredCheck = {
  id: 'senior_managing_official',
  appliesWhen: 'always',
  text: 'Where nobody meets the ownership or control threshold, identify and verify the senior managing official.',
  spec: { kind: 'senior_managing_official' },
  source: g('ER-057'),
  supportingSources: [g('DG-203')],
}

const nomineeCheck: RequiredCheck = {
  id: 'nominees',
  appliesWhen: 'always',
  text: 'Where a nominee holds shares or a directorship, identify and verify both the nominee and the owner behind them.',
  spec: { kind: 'nominee_disclosure' },
  // Stated in this form only in the Guidelines.
  source: g('DG-199'),
}

const arrangementPartiesCheck: RequiredCheck = {
  id: 'arrangement_parties',
  appliesWhen: 'always',
  text: 'For a trust or similar arrangement, identify and verify the trustee, the settlor, any protector, and the beneficiaries or classes of beneficiaries.',
  spec: {
    kind: 'arrangement_parties',
    requiredRoles: ['trustee', 'settlor', 'beneficiary'],
    verifiedIfRecorded: ['protector'],
  },
  source: g('ER-058'),
  supportingSources: [g('DG-204')],
}

// ---------------------------------------------------------------------------
// Report types
// ---------------------------------------------------------------------------

/** The platform the reports are filed on. The law says only "the electronic system designated by the Unit". */
const GOAML_FOR_SUSPICION: ReportPlatform = {
  name: 'goAML',
  text: 'Sent through the electronic system the FIU designates. The guidance names it: goAML.',
  source: g('FL-045'),
  supportingSources: [g('ER-071'), g('SR-059')],
}

const GOAML_FOR_SANCTIONS: ReportPlatform = {
  name: 'goAML',
  text: 'Filed through goAML, where it reaches the Executive Office.',
  source: g('TF-079'),
  supportingSources: [g('SR-068')],
}

const GOAML_PER_GUIDANCE: ReportPlatform = {
  name: 'goAML',
  text: 'Filed through goAML.',
  source: g('SR-059'),
}

/**
 * The documents Circular 5 of 2022 tells a broker to obtain and record for a
 * reportable deal. It lists none for a trust or other legal arrangement.
 */
const REAR_DOCUMENTS: ReportDocument[] = [
  { id: 'individual.id_document', appliesTo: 'individual', text: 'A valid Emirates ID or passport copy.', source: g('CR-019') },
  { id: 'company.trade_licence', appliesTo: 'company', text: 'Trade licence.', source: g('CR-014') },
  { id: 'company.articles_of_association', appliesTo: 'company', text: 'Articles of association.', source: g('CR-015') },
  { id: 'company.register_of_beneficial_owners', appliesTo: 'company', text: 'Register of beneficial owners.', source: g('CR-016') },
  {
    id: 'company.beneficial_owner_ids',
    appliesTo: 'company',
    text: 'Emirates ID or passport copy for every beneficial owner.',
    source: g('CR-017'),
  },
  {
    id: 'company.shareholder_ids',
    appliesTo: 'company',
    text: 'Emirates ID or passport copy for every shareholder or partner, whatever the size of the holding.',
    source: g('CR-018'),
  },
  {
    id: 'transaction.records',
    appliesTo: 'transaction',
    text: 'Receipts, invoices, contracts and the purchase and sale agreement.',
    source: g('CR-012'),
  },
]

const SANCTIONS_REPORT_RECIPIENTS: ReportRecipient[] = [
  {
    id: 'executive_office',
    name: 'Executive Office',
    text: 'Receives the report through goAML.',
    source: g('TF-079'),
  },
  {
    id: 'ministry',
    name: 'Ministry of Economy and Tourism',
    text: 'Circular 5 of 2021 says a sanctions report filed on goAML reaches the Executive Office and the Ministry at the same time.',
    source: g('TF-041'),
  },
]

const reportTypes: ReportTypeDef[] = [
  {
    code: 'REAR',
    name: 'Real Estate Activity Report',
    description: 'A threshold report for qualifying freehold property deals, filed on goAML. It is due whether or not anything looks suspicious. The circular also calls it the Real Estate Transaction Report.',
    raisedBy: 'engine_trigger',
    fields: null,
    holdAfterReporting: null,
    platform: {
      name: 'goAML',
      text: 'Filed through the goAML platform of the Financial Intelligence Unit.',
      source: g('CR-010'),
      supportingSources: [g('SR-064')],
    },
    requiredDocuments: REAR_DOCUMENTS,
    source: g('CR-010'),
    supportingSources: [g('RE-111'), g('SR-064')],
  },
  {
    code: 'STR',
    name: 'Suspicious Transaction Report',
    description: 'Filed when the officer suspects a transaction or funds. Only an officer can raise it.',
    raisedBy: 'officer_decision',
    fields: null,
    holdAfterReporting: null,
    platform: GOAML_FOR_SUSPICION,
    source: g('FL-044'),
    supportingSources: [g('ER-071'), g('DG-312')],
  },
  {
    code: 'SAR',
    name: 'Suspicious Activity Report',
    // The law and the Executive Regulations know only the Suspicious
    // Transaction Report. The activity report is a goAML report type named in
    // the guidance, so the guidance row is its source.
    description: 'Filed when the officer suspects an activity or an attempted transaction. Only an officer can raise it. The law names only the Suspicious Transaction Report: this report type comes from the guidance.',
    raisedBy: 'officer_decision',
    fields: null,
    holdAfterReporting: null,
    platform: GOAML_PER_GUIDANCE,
    source: g('DG-313'),
  },
  {
    code: 'HRC',
    name: 'High-Risk Country Transaction Report',
    description: 'Filed when a transaction is related to a high-risk country as defined by the National Committee.',
    raisedBy: 'engine_trigger',
    fields: null,
    holdAfterReporting: {
      workingDays: 3,
      text: 'The transaction may only go ahead three working days after the report, and only if the FIU does not object.',
      source: g('DG-317'),
    },
    platform: GOAML_PER_GUIDANCE,
    source: g('DG-317'),
    supportingSources: [g('SR-075'), g('SR-076')],
  },
  {
    code: 'HRCA',
    name: 'High-Risk Country Activity Report',
    description: 'Filed when an activity is related to a high-risk country as defined by the National Committee.',
    raisedBy: 'officer_decision',
    fields: null,
    holdAfterReporting: {
      workingDays: 3,
      text: 'The activity may only go ahead three working days after the report, and only if the FIU does not object.',
      source: g('DG-318'),
    },
    platform: GOAML_PER_GUIDANCE,
    source: g('DG-318'),
    supportingSources: [g('SR-078')],
  },
  {
    code: 'CNMR',
    name: 'Confirmed Name Match Report',
    description: 'Filed on goAML when a sanctions match is confirmed. It states what the business did (relationship or transaction rejected) and what it froze. The 2021 circular calls the same report the Funds Freeze Report.',
    raisedBy: 'officer_decision',
    fields: null,
    holdAfterReporting: null,
    // TF-040 is the 2021 name. The 2026 guidance says in a footnote that the
    // CNMR was previously known as the Funds Freeze Report (see SR-068).
    formerNames: [{ name: 'Funds Freeze Report (FFR)', source: g('TF-040') }],
    platform: GOAML_FOR_SANCTIONS,
    recipients: SANCTIONS_REPORT_RECIPIENTS,
    source: g('TF-079'),
    supportingSources: [g('SR-068'), g('SR-069'), g('SR-070'), g('DG-094')],
  },
  {
    code: 'PNMR',
    name: 'Partial Name Match Report',
    description: 'Filed on goAML when a possible sanctions match can be neither confirmed nor ruled out. The Executive Office replies through goAML: cancel the suspension, or freeze.',
    raisedBy: 'officer_decision',
    fields: null,
    holdAfterReporting: null,
    platform: GOAML_FOR_SANCTIONS,
    recipients: SANCTIONS_REPORT_RECIPIENTS,
    source: g('TF-079'),
    supportingSources: [g('TF-048'), g('TF-061'), g('SR-072'), g('DG-094')],
  },
  {
    code: 'AIF',
    name: 'Additional Information File without Transactions',
    description: 'A reply to an FIU request for more information on a filed STR or SAR, without transaction details.',
    raisedBy: 'fiu_request',
    fields: null,
    holdAfterReporting: null,
    platform: GOAML_PER_GUIDANCE,
    source: g('DG-314'),
    supportingSources: [g('SR-060')],
  },
  {
    code: 'AIFT',
    name: 'Additional Information File with Transactions',
    description: 'A reply to an FIU request for more information on a filed STR or SAR, with transaction details.',
    raisedBy: 'fiu_request',
    fields: null,
    holdAfterReporting: null,
    platform: GOAML_PER_GUIDANCE,
    source: g('DG-315'),
    supportingSources: [g('SR-061')],
  },
  {
    code: 'RFI',
    name: 'Request for Information',
    description: 'A reply to an FIU request sent to several businesses, not only the one that reported.',
    raisedBy: 'fiu_request',
    fields: null,
    holdAfterReporting: null,
    platform: GOAML_PER_GUIDANCE,
    source: g('DG-316'),
    supportingSources: [g('SR-073')],
  },
  {
    code: 'RFIT',
    name: 'Request for Information with Transactions',
    description: 'A reply to an FIU request sent to several businesses, where the information asked for includes transactions.',
    raisedBy: 'fiu_request',
    fields: null,
    holdAfterReporting: null,
    platform: GOAML_PER_GUIDANCE,
    source: g('SR-074'),
  },
]

// ---------------------------------------------------------------------------
// Triggers
// ---------------------------------------------------------------------------

const triggers: ReportTrigger[] = [
  {
    id: 'rear.cash',
    reportType: 'REAR',
    raisedBy: 'engine',
    condition: {
      kind: 'cash_total_at_least',
      thresholdAed: REAR_CASH_THRESHOLD_AED,
      aggregation: 'all_cash_on_same_deal_no_time_window',
      scope: FREEHOLD_SCOPE,
    },
    // No source read gives a deadline for the report (open question 4).
    deadline: null,
    text: 'Sale or purchase of freehold property where cash of AED 55,000 or more is paid, in one payment or several, for all or part of the price.',
    source: g('CR-004'),
    supportingSources: [g('RE-112'), g('SR-064')],
    openQuestions: [3, 4, 26],
  },
  {
    id: 'rear.virtual_asset_payment',
    reportType: 'REAR',
    raisedBy: 'engine',
    condition: { kind: 'payment_method', method: 'virtual_asset', scope: FREEHOLD_SCOPE },
    deadline: null,
    text: 'Sale or purchase of freehold property where any part of the price is paid in a virtual asset. There is no minimum amount.',
    source: g('CR-008'),
    supportingSources: [g('RE-113'), g('SR-065')],
    openQuestions: [4],
  },
  {
    id: 'rear.virtual_asset_conversion',
    reportType: 'REAR',
    raisedBy: 'engine',
    condition: {
      kind: 'virtual_asset_conversion',
      directions: ['from_virtual_asset', 'to_virtual_asset'],
      scope: FREEHOLD_SCOPE,
    },
    deadline: null,
    text: 'Sale or purchase of freehold property where any part of the funds was converted from or to a virtual asset. There is no minimum amount.',
    // The one rule where the guidance is the main source although a circular
    // exists. Circular 5 of 2022 (CR-009) covers funds converted from a
    // virtual asset only. The 2026 guidance (RE-114) says "from or to". The
    // pack keeps both directions, so the row that states both is the source.
    // sources.test.ts pins this exception.
    source: g('RE-114'),
    supportingSources: [g('CR-009')],
    openQuestions: [4],
  },
  {
    id: 'hrc.high_risk_country',
    reportType: 'HRC',
    raisedBy: 'engine',
    condition: { kind: 'high_risk_country_link' },
    // The sources give a hold after reporting, not a filing deadline.
    deadline: null,
    text: 'A transaction related to a high-risk country as defined by the National Committee. The country list is supplied to the engine with its date and source.',
    source: g('DG-317'),
    supportingSources: [g('SR-075')],
    openQuestions: [12, 28],
  },
  {
    id: 'suspicion.str',
    reportType: 'STR',
    raisedBy: 'officer_decision',
    condition: { kind: 'officer_flagged_suspicion' },
    deadline: { kind: 'without_delay' },
    deadlineSource: g('FL-044'),
    text: 'The officer has recorded a suspicion about a transaction or funds. File without delay, whatever the value.',
    source: g('FL-044'),
    supportingSources: [g('ER-071'), g('DG-312'), g('DG-308')],
    openQuestions: [11],
  },
  {
    id: 'suspicion.sar',
    reportType: 'SAR',
    raisedBy: 'officer_decision',
    condition: { kind: 'officer_flagged_suspicion' },
    deadline: { kind: 'without_delay' },
    deadlineSource: g('DG-308'),
    text: 'The officer has recorded a suspicion about an activity or an attempted transaction. File without delay.',
    source: g('DG-313'),
    openQuestions: [11],
  },
  {
    id: 'tfs.confirmed_match_report',
    reportType: 'CNMR',
    raisedBy: 'officer_decision',
    condition: { kind: 'sanctions_match_decision', decision: 'confirmed' },
    // The sources give four different periods for reporting a confirmed
    // match. The engine holds the strictest, from the strongest source: at
    // once. The others are kept below so the officer sees all of them.
    deadline: { kind: 'without_delay' },
    deadlineSource: g('TF-020'),
    otherStatedDeadlines: [
      {
        text: 'Circular 5 of 2021: report on goAML within two business days. It gives no start point.',
        deadline: { kind: 'business_days', days: 2, from: 'not_stated' },
        source: g('TF-043'),
      },
      {
        text: 'Cabinet Resolution 74 of 2020: anyone who freezes funds notifies the Executive Office within five working days of the freeze.',
        deadline: { kind: 'business_days', days: 5, from: 'freeze_or_rejection' },
        source: g('TF-011'),
      },
      {
        text: 'Circular 2 of 2022, for matches under UN Security Council resolutions 1718 and 2231: within five business days of applying the freeze.',
        deadline: { kind: 'business_days', days: 5, from: 'freeze_or_rejection' },
        source: g('TF-060'),
      },
      {
        text: 'STR/SAR guidance of 2026, for an existing customer: within five business days of applying the freeze.',
        deadline: { kind: 'business_days', days: 5, from: 'freeze_or_rejection' },
        source: g('SR-068'),
      },
      {
        text: 'STR/SAR guidance of 2026, for a possible customer or a counterparty: within five business days of rejecting the transaction.',
        deadline: { kind: 'business_days', days: 5, from: 'freeze_or_rejection' },
        source: g('SR-069'),
      },
    ],
    text: 'The officer has confirmed a sanctions match. Report the match and what was done about it at once, and file a Confirmed Name Match Report on goAML.',
    source: g('TF-021'),
    supportingSources: [g('TF-020'), g('TF-079'), g('TF-043'), g('SR-068')],
    openQuestions: [6, 29],
  },
  {
    id: 'tfs.partial_match_report',
    reportType: 'PNMR',
    raisedBy: 'officer_decision',
    condition: { kind: 'sanctions_match_decision', decision: 'partial' },
    deadline: { kind: 'business_days', days: 5, from: 'suspension_or_rejection' },
    deadlineSource: g('SR-072'),
    otherStatedDeadlines: [
      {
        text: 'Circular 2 of 2022, for matches under UN Security Council resolutions 1718 and 2231: within five business days of suspending.',
        deadline: { kind: 'business_days', days: 5, from: 'suspension_or_rejection' },
        source: g('TF-061'),
      },
      {
        text: 'Cabinet Resolution 74 of 2020 says any match is reported to the supervisor at once. It does not tell a confirmed match from a possible one.',
        deadline: { kind: 'without_delay' },
        source: g('TF-021'),
      },
    ],
    text: 'The officer has recorded a partial name match. File a Partial Name Match Report on goAML within five business days of suspending or rejecting the transaction.',
    source: g('TF-048'),
    supportingSources: [g('TF-079'), g('TF-061'), g('SR-072')],
    openQuestions: [6, 27],
  },
]

// ---------------------------------------------------------------------------
// Sanctions and proceed rules
// ---------------------------------------------------------------------------

// The steps of each decision, in the order the sources give them. Cabinet
// Resolution 74 of 2020 speaks of "any match". Circular 5 of 2021 is the
// source that tells a confirmed match (freeze) from a possible one (suspend).
const sanctionsRules: SanctionsRule[] = [
  {
    id: 'tfs.freeze_without_delay',
    onDecision: 'confirmed',
    action: 'freeze_without_delay',
    text: 'On a confirmed match, freeze the funds or assets without delay and without telling the person. The Resolution defines without delay as at once and in any case within 24 hours of the listing decision.',
    withinHours: 24,
    source: g('TF-018'),
    supportingSources: [g('TF-001'), g('FL-057'), g('TF-042'), g('SR-068'), g('DG-259')],
  },
  {
    id: 'tfs.do_not_proceed',
    onDecision: 'confirmed',
    action: 'do_not_proceed',
    text: 'On a confirmed match, the transaction must not go ahead. Making funds or services available to a listed person is prohibited unless the Executive Office permits it.',
    source: g('TF-012'),
    supportingSources: [g('SR-069'), g('DG-260')],
  },
  {
    id: 'tfs.keep_freeze_until_instructed',
    onDecision: 'confirmed',
    action: 'keep_in_place_until_instructed',
    text: 'Keep the freeze in place until the Executive Office gives further instructions.',
    source: g('TF-045'),
  },
  {
    id: 'tfs.confirmed_notify_ministry',
    onDecision: 'confirmed',
    action: 'notify_by_email',
    text: 'Notify the Ministry and send it a copy of the report by email, to the address printed in Circular 5 of 2021.',
    source: g('TF-046'),
  },
  {
    id: 'tfs.confirmed_do_not_tell',
    onDecision: 'confirmed',
    action: 'do_not_tell_anyone',
    text: 'Staff are prohibited from telling the customer or anyone else, directly or indirectly, that a freeze or any other measure will be applied.',
    source: g('TF-027'),
    supportingSources: [g('TF-031')],
  },
  {
    id: 'tfs.partial_suspend',
    onDecision: 'partial',
    action: 'suspend_without_delay',
    text: 'On a partial match, suspend any transaction without delay and offer no funds or services.',
    source: g('TF-047'),
    supportingSources: [g('SR-072')],
  },
  {
    id: 'tfs.partial_keep_suspension',
    onDecision: 'partial',
    action: 'keep_in_place_until_instructed',
    text: 'Keep the suspension in place until the Executive Office says, through goAML, whether to cancel it or to freeze.',
    source: g('TF-050'),
  },
  {
    id: 'tfs.partial_notify_ministry',
    onDecision: 'partial',
    action: 'notify_by_email',
    text: 'Notify the Ministry and send it a copy of the report by email, to the address printed in Circular 5 of 2021.',
    source: g('TF-051'),
  },
  {
    id: 'tfs.partial_do_not_tell',
    onDecision: 'partial',
    action: 'do_not_tell_anyone',
    text: 'Staff are prohibited from telling the customer or anyone else, directly or indirectly, that a measure is being applied.',
    source: g('TF-027'),
    supportingSources: [g('TF-031')],
  },
]

const proceedRules: ProceedRule[] = [
  {
    id: 'proceed.high_rating_needs_enhanced_checks',
    kind: 'high_rating_needs_enhanced_checks',
    text: 'The risk rating is high. Record enhanced checks before a decision to proceed.',
    absolute: false,
    visibility: 'all',
    source: g('ER-026'),
    supportingSources: [g('DG-147')],
  },
  {
    id: 'proceed.cdd_incomplete',
    kind: 'cdd_incomplete',
    text: 'Customer checks are not complete. They must be finished before any transaction goes ahead.',
    absolute: false,
    visibility: 'all',
    // This blocker is shown outside the officer view with its source. ER-062
    // is the outright prohibition, but its text mentions a suspicious
    // transaction report, so it is kept as a supporting source and the row
    // on timing is the one shown.
    source: g('ER-038'),
    supportingSources: [g('ER-062'), g('RE-064')],
  },
  {
    id: 'proceed.anonymity_enhanced_payment',
    kind: 'anonymity_enhanced_payment',
    text: 'A payment uses a mixer, a privacy coin or another anonymity-enhancing technology. Dealing in virtual assets that hide the parties or block tracing is an offence, and the Guidelines bar such deals where the owner of the funds cannot be determined.',
    absolute: true,
    visibility: 'all',
    source: g('FL-082'),
    supportingSources: [g('DG-222')],
  },
  {
    id: 'proceed.confirmed_sanctions_match',
    kind: 'confirmed_sanctions_match',
    text: 'A sanctions match is confirmed. The transaction must not go ahead.',
    absolute: true,
    visibility: 'officer_only',
    source: g('TF-012'),
    supportingSources: [g('DG-260')],
  },
  {
    id: 'proceed.sanctions_match_unresolved',
    kind: 'sanctions_match_unresolved',
    text: 'A possible sanctions match has not been ruled on. Screening must be done before any transaction or relationship, so the match needs an officer to record a decision first.',
    absolute: false,
    visibility: 'officer_only',
    source: g('TF-017'),
    supportingSources: [g('RE-052')],
  },
  {
    id: 'proceed.partial_match_suspended',
    kind: 'partial_match_suspended',
    text: 'A partial sanctions match is recorded. The transaction must stay suspended until the Executive Office says, through goAML, whether to cancel the suspension or to freeze.',
    absolute: false,
    visibility: 'officer_only',
    source: g('TF-050'),
    supportingSources: [g('TF-047'), g('SR-072')],
  },
  {
    id: 'proceed.high_risk_country_hold',
    kind: 'high_risk_country_hold',
    text: 'A high-risk country report applies. The transaction may only go ahead three working days after the report, and only if the FIU does not object.',
    absolute: false,
    visibility: 'officer_only',
    source: g('DG-317'),
    supportingSources: [g('SR-076')],
  },
]

// ---------------------------------------------------------------------------
// Risk factors
// ---------------------------------------------------------------------------

/**
 * Default weights for the ae.real_estate risk factors.
 *
 * These numbers are identlayer defaults. The guidance lists risk factors and
 * gives no weights. A brokerage's senior management must formally approve its
 * own customer risk methodology before relying on it (DG-175: "The methodology
 * must be formally approved by senior management and communicated across all
 * relevant departments within the organisation."). Treat these as a starting
 * point for that approval, not as figures from the regulator.
 */
export const AE_REAL_ESTATE_DEFAULT_WEIGHTS = {
  're.financial_profile_mismatch': 30,
  're.complex_or_offshore_structure': 25,
  're.pep': 40,
  're.pep_domestic_or_former': 30,
  're.high_risk_jurisdiction': 40,
  're.nominee_or_third_party': 20,
  're.foreign_legal_person': 15,
  're.non_resident': 10,
  're.urgency_or_funding_pattern': 15,
  're.unusually_high_value': 15,
  're.cash_payment': 20,
  're.third_party_payer': 20,
  're.virtual_asset': 25,
  're.funds_not_traceable': 25,
  're.funds_from_unconnected_jurisdiction': 20,
  're.payment_high_risk_country': 40,
  're.non_face_to_face': 10,
  're.introducer_or_intermediary': 10,
  're.partial_sanctions_match': 30,
  're.red_flags_recorded': 25,
  're.suspicion_reported': 60,
} as const

export type AeRealEstateRiskFactorId = keyof typeof AE_REAL_ESTATE_DEFAULT_WEIGHTS

/** The row that requires senior management to approve the risk methodology. */
export const RISK_METHODOLOGY_APPROVAL_SOURCE: RuleSource = g('DG-175')

const W = AE_REAL_ESTATE_DEFAULT_WEIGHTS

const riskFactors: RiskFactor[] = [
  // The three factors the real estate guidance makes a minimum (section 4.1).
  {
    id: 're.financial_profile_mismatch',
    category: 'customer',
    weight: W['re.financial_profile_mismatch'],
    reason: "The customer's financial profile does not fit the value, nature or location of the property.",
    condition: { kind: 'observation', code: 'financial_profile_mismatch' },
    visibility: 'all',
    source: g('RE-056'),
  },
  {
    id: 're.complex_or_offshore_structure',
    category: 'customer',
    weight: W['re.complex_or_offshore_structure'],
    reason: 'Ownership runs through a complex, opaque or offshore structure that could hide who owns or funds the deal.',
    condition: {
      kind: 'any_of',
      conditions: [
        { kind: 'ownership_layers_at_least', layers: 2 },
        { kind: 'observation', code: 'offshore_or_opaque_structure' },
      ],
    },
    visibility: 'all',
    source: g('RE-057'),
  },
  {
    id: 're.pep',
    category: 'customer',
    weight: W['re.pep'],
    reason: 'A politically exposed person is involved, as the customer, an owner or a controller.',
    condition: {
      kind: 'pep',
      categories: ['foreign', 'international_organisation', 'family_or_close_associate', 'unspecified'],
    },
    minimumRating: {
      rating: 'high',
      text: 'Enhanced checks must be applied when a politically exposed person is identified.',
      source: g('DG-226'),
    },
    visibility: 'all',
    source: g('RE-058'),
  },
  {
    id: 're.pep_domestic_or_former',
    category: 'customer',
    weight: W['re.pep_domestic_or_former'],
    reason: 'A domestic or former politically exposed person is involved. Full enhanced checks are not automatic, but the officer must assess whether the relationship is high risk.',
    // The Executive Regulations treat a former office holder as a politically
    // exposed person with no time limit (ER-010). Only the Guidelines relax
    // the checks for former ones, so the Guidelines row is the source (open
    // question 30).
    condition: { kind: 'pep', categories: ['domestic', 'former'] },
    visibility: 'all',
    source: g('DG-228'),
  },
  {
    id: 're.high_risk_jurisdiction',
    category: 'geographic',
    weight: W['re.high_risk_jurisdiction'],
    reason: 'The customer, an owner or a controller lives in, is a national of, or is registered in a country on the high-risk country list supplied.',
    condition: { kind: 'party_country_on_high_risk_list' },
    minimumRating: {
      rating: 'high',
      text: 'Enhanced checks must be applied, in proportion to the risk, to a customer from a country the National Committee lists as high risk.',
      source: g('ER-094'),
    },
    visibility: 'all',
    source: g('RE-058'),
  },
  // Customer factors.
  {
    id: 're.nominee_or_third_party',
    category: 'customer',
    weight: W['re.nominee_or_third_party'],
    reason: 'The customer acts through a nominee or a third party.',
    condition: {
      kind: 'any_of',
      conditions: [{ kind: 'nominee_in_ownership' }, { kind: 'observation', code: 'acts_through_third_party' }],
    },
    visibility: 'all',
    source: g('RE-041'),
  },
  {
    id: 're.foreign_legal_person',
    category: 'customer',
    weight: W['re.foreign_legal_person'],
    reason: 'The customer is a company or arrangement registered outside the UAE.',
    condition: { kind: 'foreign_legal_person', homeCountry: 'AE' },
    visibility: 'all',
    source: g('RE-039'),
  },
  {
    id: 're.non_resident',
    category: 'customer',
    weight: W['re.non_resident'],
    reason: 'The customer does not live in the UAE.',
    condition: { kind: 'non_resident', homeCountry: 'AE' },
    visibility: 'all',
    source: g('DG-161'),
  },
  // Transaction factors.
  {
    id: 're.urgency_or_funding_pattern',
    category: 'transaction',
    weight: W['re.urgency_or_funding_pattern'],
    reason: 'The deal is unusually urgent or frequent, or its funding pattern is unusual, such as a lump sum or several transfers from third parties.',
    condition: { kind: 'observation', code: 'unusual_urgency_or_funding_pattern' },
    visibility: 'all',
    source: g('RE-043'),
  },
  {
    id: 're.unusually_high_value',
    category: 'transaction',
    weight: W['re.unusually_high_value'],
    reason: 'The value of the deal is unusually high.',
    condition: { kind: 'observation', code: 'unusually_high_value' },
    visibility: 'all',
    source: g('RE-045'),
  },
  {
    id: 're.cash_payment',
    category: 'transaction',
    weight: W['re.cash_payment'],
    reason: 'Part of the price is paid in cash. The guidance treats deals involving cash as needing closer scrutiny.',
    condition: { kind: 'payment_method', method: 'cash' },
    visibility: 'all',
    // RE-045 speaks of transactions "involving cash", with no size limit.
    // DG-041 is not used here: it speaks only of high-value cash transactions.
    source: g('RE-045'),
  },
  {
    id: 're.third_party_payer',
    category: 'transaction',
    weight: W['re.third_party_payer'],
    reason: 'A payment comes from someone who is not the buyer.',
    condition: { kind: 'third_party_payer' },
    visibility: 'all',
    source: g('RE-088'),
  },
  {
    id: 're.virtual_asset',
    category: 'transaction',
    weight: W['re.virtual_asset'],
    reason: 'A virtual asset is used to pay, or funds were converted from or to a virtual asset.',
    condition: { kind: 'virtual_asset_involved' },
    visibility: 'all',
    source: g('RE-092'),
  },
  {
    id: 're.funds_not_traceable',
    category: 'transaction',
    weight: W['re.funds_not_traceable'],
    reason: 'The funds cannot be traced to their origin.',
    condition: { kind: 'observation', code: 'funds_not_traceable' },
    visibility: 'all',
    source: g('DG-163'),
  },
  // Geographic factors.
  {
    id: 're.funds_from_unconnected_jurisdiction',
    category: 'geographic',
    weight: W['re.funds_from_unconnected_jurisdiction'],
    reason: 'Funds come from or pass through a country with no clear link to the customer or the property.',
    condition: { kind: 'observation', code: 'funds_from_unconnected_jurisdiction' },
    visibility: 'all',
    source: g('RE-091'),
  },
  {
    id: 're.payment_high_risk_country',
    category: 'geographic',
    weight: W['re.payment_high_risk_country'],
    reason: 'A payment comes from a country on the high-risk country list supplied.',
    condition: { kind: 'payment_country_on_high_risk_list' },
    minimumRating: {
      rating: 'high',
      text: 'Enhanced measures must be applied to any transaction related to a high-risk country.',
      source: g('DG-236'),
    },
    visibility: 'all',
    source: g('DG-234'),
  },
  // Channel factors.
  {
    id: 're.non_face_to_face',
    category: 'channel',
    weight: W['re.non_face_to_face'],
    reason: 'The customer was taken on without meeting in person.',
    condition: { kind: 'non_face_to_face' },
    visibility: 'all',
    source: g('DG-164'),
  },
  {
    id: 're.introducer_or_intermediary',
    category: 'channel',
    weight: W['re.introducer_or_intermediary'],
    reason: 'The customer came through an introducer or intermediary, with no direct contact.',
    condition: { kind: 'observation', code: 'introduced_by_intermediary' },
    visibility: 'all',
    source: g('DG-164'),
  },
  // Other factors.
  {
    id: 're.partial_sanctions_match',
    category: 'other',
    weight: W['re.partial_sanctions_match'],
    reason: 'A possible sanctions match is open or was recorded as a partial match.',
    condition: { kind: 'partial_sanctions_match' },
    // Officer only: it shows that a sanctions match is being considered, and a
    // freeze must come without prior notice to the customer (DG-259).
    visibility: 'officer_only',
    source: g('DG-180'),
  },
  {
    id: 're.red_flags_recorded',
    category: 'other',
    weight: W['re.red_flags_recorded'],
    reason: 'One or more red flags are recorded on the file.',
    condition: { kind: 'red_flags_recorded', atLeast: 1 },
    // Officer only: which red flags are recorded shows that a report is being
    // weighed, and disclosing that is tipping off (FL Art. 29(1)).
    visibility: 'officer_only',
    source: g('DG-219'),
  },
  {
    id: 're.suspicion_reported',
    category: 'other',
    weight: W['re.suspicion_reported'],
    reason: 'A suspicion about this customer has been reported to the FIU.',
    condition: { kind: 'suspicion_reported' },
    minimumRating: {
      rating: 'high',
      text: 'A customer who has been reported to the FIU should at once be classified as high risk.',
      source: g('DG-328'),
    },
    visibility: 'officer_only',
    source: g('DG-328'),
  },
]

// ---------------------------------------------------------------------------
// Red flags (real estate guidance, section 6)
// ---------------------------------------------------------------------------

function flags(
  requirementId: string,
  category: RedFlagCategory,
  slug: string,
  group: string,
  texts: string[],
): RedFlag[] {
  const source = g(requirementId)
  return texts.map((text, index) => ({
    id: `re.flag.${slug}.${index + 1}`,
    category,
    group,
    text,
    source,
  }))
}

const redFlags: RedFlag[] = [
  ...flags('RE-094', 'customer_behaviour', 'identity', 'Concealing or disguising identity', [
    'The beneficial owner is hidden, or the client is reluctant to say who it is.',
    'The client insists on using intermediaries without a clear reason.',
    'The client refuses to give documents, or asks to put off the beneficial owner check until late in the deal.',
    'Companies, foreign companies or complex structures are used to hide who the client is.',
    'Layered structures or frequent ownership changes appear designed to get round sanctions screening.',
  ]),
  ...flags('RE-095', 'customer_behaviour', 'transparency', 'Suspicious behaviour or lack of transparency', [
    'The client refuses to give information about the source of funds.',
    'The client avoids contact in person.',
    'The client suddenly changes behaviour, or unknown third parties appear.',
    'The declared beneficial owner changes repeatedly.',
    'The client shows little interest in the property or its price.',
    'The client insists on paying cash for a high-value property and has no clear source of funds.',
    'Instructions come wholly through legal representatives.',
    'Ownership is split across family members or entities to stay under screening thresholds or sanctions controls.',
  ]),
  ...flags('RE-096', 'customer_behaviour', 'clients_a', 'Unusual clients and high-risk or criminal associations', [
    'The client is a foreign national with no ties to the UAE and no clear purpose for the purchase.',
    "The transaction does not fit the client's background.",
    'The client does not understand the purpose of the transaction.',
    'The client or beneficial owner is a politically exposed person or has political connections.',
    'A person involved is on trial, has been sentenced, or is publicly linked to crime.',
    'A foreign or domestic company has an unusual or overly complex structure.',
    'Intermediaries, shell companies or trusts are used with no clear purpose.',
  ]),
  ...flags('RE-097', 'customer_behaviour', 'clients_b', 'Unusual clients and high-risk or criminal associations', [
    'The client or a known associate is on a targeted financial sanctions list or under an embargo.',
    'The client is linked to crime, or is under investigation or on trial.',
    'The beneficial owner lives in a different country from the funds or the place of incorporation, with no good reason.',
    'There are links to dual-use goods, sanctioned trade or sensitive technologies.',
    'Opaque entities are linked to countries under UN proliferation financing sanctions.',
    'The property is used as collateral with sanctioned or high-risk counterparties.',
  ]),
  ...flags('RE-098', 'customer_behaviour', 'timing', 'Unusual timing or patterns in transactions', [
    'A plot is sold and a finished building is declared on it soon after.',
    'Several off-plan units are bought and then resold or assigned early.',
    'The deal is urgent for no stated reason.',
    'The same customer buys several properties on successive days with no clear source of funds.',
    'Property is bought and sold in succession within a group at prices away from the market.',
    'The client withdraws as soon as enhanced checks are requested.',
    'The client threatens legal action or harm to reputation.',
    'The client tries to get staff to skip escalation or reporting.',
  ]),
  ...flags('RE-099', 'transaction_behaviour', 'source_of_funds', 'Concealing the source of funds', [
    'The client is unwilling or unable to explain the source of funds.',
    'The funds cannot be verified, or the explanation is suspicious.',
    'A significant amount of cash or virtual assets is used without a clear explanation.',
    "Cash equivalents such as bank drafts, cashier's cheques, bearer instruments or third-party cheques are used with no clear payer.",
    'The deal is settled partly or wholly in cash or foreign currency for no stated reason.',
  ]),
  ...flags('RE-100', 'transaction_behaviour', 'emerging', 'Emerging risks', [
    'Payment is in cryptocurrency, especially where the origin is unexplained or the amount is large.',
    'The deal uses blockchain or distributed ledger transfers with an unclear trail, such as wallet to wallet.',
    'Digital assets are used whose source has no supporting documents or no clear link to a legitimate origin.',
    'Virtual agents or platforms without regulatory oversight are used.',
    'The client insists on alternative payment methods such as digital wallets, peer-to-peer systems or offshore transfers.',
  ]),
  ...flags('RE-101', 'transaction_behaviour', 'mortgage', 'Suspicious use of mortgage or investment schemes', [
    'A fraudulent mortgage or an unusual investment scheme is involved.',
    'The deal is financed by third parties, such as individuals or non-financial institutions, without a good reason.',
    'Valuation reports come from unfamiliar or unlicensed valuers.',
    'There is an unexplained gap between the valuation and the price.',
    'There is pressure to adjust the valuation.',
    'A family office or private vehicle with unclear governance or funding is involved.',
  ]),
  ...flags('RE-102', 'transaction_behaviour', 'frequency', 'Unusual transaction frequency or structure', [
    'Payments are deliberately split into smaller amounts at short intervals.',
    'Several properties are bought, sold or exchanged in a short period with unexplained changes in value.',
    'The property is bought mainly to store value, with no plan to occupy, lease, develop or resell it.',
  ]),
  ...flags('RE-103', 'transaction_behaviour', 'relationships', 'Suspicious relationships and behaviours', [
    'Nominee shareholders or directors have no apparent connection to the deal.',
    'Deals between family members hide the beneficial owner or the source of funds.',
    'There is unusual pressure to finish quickly.',
    'The parties do not appear to act on their own behalf.',
    'The property changes hands at a price well below or above the market.',
    'The escrow account is funded by an unlinked third party.',
    "Payments to the developer come from accounts not in the buyer's name.",
  ]),
  ...flags('RE-104', 'transaction_behaviour', 'contracts', 'Irregularities in contracts or agreements', [
    'A contract is cancelled in disregard of deposit forfeiture clauses, or by a separate document.',
    'Off-plan contracts are cancelled repeatedly, with refunds sent to different accounts or countries.',
    'Names or other contract details change without explanation.',
    'The client asks to backdate a contract or change its dates to before a sanctions designation.',
  ]),
  ...flags('RE-105', 'transaction_behaviour', 'economic_sense', 'Transactions that do not make economic sense', [
    'The deal value is well above or below the market or real value of the property.',
    'One party takes an obvious loss, or the terms are out of line with the market.',
    'The property is sold, bought or exchanged several times in a short period with no good reason.',
  ]),
  ...flags('RE-106', 'transaction_behaviour', 'patterns', 'Other transaction pattern red flags', [
    'The deal is structured to avoid detection, such as breaking large sums into smaller ones or unusual cash payments and settlements.',
    "The transaction hides the buyer's identity or the reasons for the deal.",
  ]),
  ...flags('RE-107', 'geographic', 'geography', 'Geographical risks', [
    'Funds come from a foreign country with no connection to the client, or from a low-tax offshore or high-risk country.',
    'The development is in a high-risk area.',
    'Third parties, overseas accounts or people in high-risk countries send or receive funds for the buyer or seller.',
    'The client asks for sale or rental proceeds to be sent to a high-risk country or to an unconnected third party.',
  ]),
]

// ---------------------------------------------------------------------------
// Payment monitoring (real estate guidance, section 4.4)
// ---------------------------------------------------------------------------

// RE-076 lists, among the practical monitoring measures, reviewing payment
// methods "to identify changes from the original transaction structure". The
// deal records the methods the agent expected when it was started (brief
// section 8, "expected payment methods"); the engine compares them with the
// methods recorded since (engine/payment-methods.ts). RE-031 is the wider duty
// to stay alert to changes in payment methods. Neither row makes a change a
// report trigger or a red flag on its own: the officer looks and judges.
const paymentMonitoring: PaymentMonitoringRule = {
  id: 're.payment_method_change',
  text: 'Review how the deal is paid against how it was expected to be paid, and look at any change from the original structure, such as a payment method nobody expected.',
  source: g('RE-076'),
  supportingSources: [g('RE-031')],
}

// ---------------------------------------------------------------------------
// Retention
// ---------------------------------------------------------------------------

// ER-100 lists six start points and ends "calculated by reference to the most
// recent of such procedures". The pack takes the latest of all of them, the
// reading that never shortens the period (open question 31). The dissolution
// of a company is a start point only in the Guidelines (DG-343), so it cites
// that row.
const retention: RetentionRule = {
  years: 5,
  from: 'latest_of',
  events: [
    { kind: 'relationship_ended', text: 'The business relationship ended or the customer account was closed.' },
    { kind: 'occasional_transaction_completed', text: 'A one-off transaction was completed.' },
    { kind: 'inspection_completed', text: 'A supervisory inspection was completed.' },
    { kind: 'investigation_completed', text: 'An investigation was completed.' },
    { kind: 'final_judgment', text: 'A court issued a final judgment.' },
    {
      kind: 'entity_dissolved',
      text: 'The company or arrangement was dissolved, liquidated or ended.',
      source: g('DG-343'),
    },
  ],
  text: 'Keep records for at least five years from the latest of the six events.',
  source: g('ER-100'),
  supportingSources: [g('FL-058'), g('CR-021'), g('DG-343')],
  extension: {
    text: 'An authority may require a longer period for specific customers, transactions or categories.',
    source: g('DG-344'),
  },
}

// ---------------------------------------------------------------------------
// Gaps
// ---------------------------------------------------------------------------

const ALL_REPORTS = ['REAR', 'STR', 'SAR', 'HRC', 'HRCA', 'CNMR', 'PNMR', 'AIF', 'AIFT', 'RFI', 'RFIT']

const gaps: PackGap[] = [
  {
    openQuestion: 3,
    text: 'No source read defines how several cash payments are linked. The circular says "any single physical cash transaction or several transactions" with no time window. All cash payments on the same deal are added up. Cash across different deals is not added up.',
    affects: ['rear.cash'],
  },
  {
    openQuestion: 4,
    text: 'No source read gives a deadline for the Real Estate Activity Report: not the circular, not the guidance. Deadline not confirmed.',
    affects: ['rear.cash', 'rear.virtual_asset_payment', 'rear.virtual_asset_conversion'],
  },
  {
    openQuestion: 6,
    text: 'The sources say when and where the two sanctions reports are filed, but not what they contain beyond the action taken and the funds frozen. The Executive Office guidance they point to has not been read. The reports have no fields, and the email address for the copy to the Ministry dates from 2021.',
    affects: ['CNMR', 'PNMR', 'tfs.confirmed_match_report', 'tfs.partial_match_report', 'tfs.confirmed_notify_ministry', 'tfs.partial_notify_ministry'],
  },
  {
    openQuestion: 7,
    text: 'The Executive Office publishes the UAE terrorist lists and the UN lists on its website. No source read gives a file format, and the address printed in 2021 has not been checked. No list address is shipped.',
    affects: ['screening'],
  },
  {
    openQuestion: 9,
    text: 'No source read mentions a goAML XML schema for any report type.',
    affects: ['REAR', 'STR', 'SAR', 'HRC', 'HRCA', 'CNMR', 'PNMR'],
  },
  {
    openQuestion: 10,
    text: 'The fields each goAML form requires are not in the sources read. Report types carry no fields.',
    affects: ALL_REPORTS,
  },
  {
    openQuestion: 11,
    text: 'A suspicious transaction or activity report is due "without delay". The law, the Executive Regulations and the guidance give no number of days, so there is no countdown.',
    affects: ['suspicion.str', 'suspicion.sar'],
  },
  {
    openQuestion: 12,
    text: 'The engine ships no high-risk country list and reports a gap when none is supplied. A dated list of the three jurisdictions the 2026 circular names is available as data, but the circular does not name the grey list or mention the high-risk country reports.',
    affects: ['hrc.high_risk_country', 're.high_risk_jurisdiction', 're.payment_high_risk_country', 'HRC', 'HRCA'],
  },
  {
    openQuestion: 13,
    text: 'The circular tells businesses to take the lists from the latest FATF publications and names no address or format. They reach the engine through the same supplied country list.',
    affects: ['re.high_risk_jurisdiction', 're.payment_high_risk_country'],
  },
  {
    openQuestion: 14,
    text: 'Whether the console tracks FIU requests (AIF, AIFT, RFI, RFIT) awaits a decision. The report types exist with no trigger, and no source read gives a reply deadline.',
    affects: ['AIF', 'AIFT', 'RFI', 'RFIT'],
  },
  {
    openQuestion: 15,
    text: 'The guidance does not define "connected counterparties". The circular asks for documents from "the buyer or seller". The pack takes the stricter reading: every party on both sides is verified.',
    affects: ['identity'],
  },
  {
    openQuestion: 26,
    text: 'The guidance says "the amount is AED 55,000 or more" without saying whether it means the cash paid or the value of the deal. The circular speaks of cash transactions "equal or exceeding AED 55,000", which supports reading it as the cash paid. The engine reads it that way and asks the officer to confirm whenever cash below the threshold is paid on a freehold deal.',
    affects: ['rear.cash'],
  },
  {
    openQuestion: 27,
    text: 'The sources do not define "working days" or "business days" or name a holiday calendar. The engine counts Monday to Friday unless told otherwise, and knows only the holidays it is given.',
    affects: ['HRC', 'HRCA', 'proceed.high_risk_country_hold', 'tfs.partial_match_report', 'tfs.confirmed_match_report'],
  },
  {
    openQuestion: 28,
    text: 'No source read says what makes a transaction "related to" a high-risk country. The Executive Regulations speak of a person "from" a listed country. The engine counts a payment from a listed country, and a party who lives in, is a national of, or is registered in one. Where the only link is a party, the officer should confirm.',
    affects: ['hrc.high_risk_country'],
  },
  {
    openQuestion: 29,
    text: 'The sources disagree on when a confirmed match is reported: at once, within two business days, or within five business days of the freeze or the rejection. The engine says at once and shows the other periods. The Executive Office guidance has not been read.',
    affects: ['tfs.confirmed_match_report', 'CNMR'],
  },
  {
    openQuestion: 30,
    text: 'The Executive Regulations count a person who held a prominent function in the past as a politically exposed person, with no time limit. The Guidelines say full enhanced checks are not automatic for former ones. The pack follows the Guidelines for a person recorded as former. Record a former foreign office holder as foreign unless the officer decides otherwise.',
    affects: ['source_of_wealth', 're.pep', 're.pep_domestic_or_former'],
  },
  {
    openQuestion: 31,
    text: 'The Executive Regulations and the Guidelines list different events that start the five years. The pack takes the latest of all six, which never shortens the period.',
    affects: ['ae.real_estate.retention'],
  },
  {
    openQuestion: 32,
    text: 'Cabinet Resolution 74 of 2020 and the circulars of 2021 and 2022 were issued under the earlier law. The 2025 law keeps them in force so far as they do not conflict with it. No source read says whether any has been replaced.',
    affects: ['REAR', 'CNMR', 'PNMR', 'rear.cash', 'rear.virtual_asset_payment', 'tfs.confirmed_match_report', 'tfs.partial_match_report'],
  },
  {
    openQuestion: 33,
    text: 'The real estate guidance asks for the source of funds on every property transaction. The Executive Regulations ask for it where necessary and as an enhanced measure. The pack keeps the stricter guidance rule. The pack also verifies every party whatever the amount: the AED 55,000 rule for one-off transactions in the Guidelines is not used as an exemption.',
    affects: ['source_of_funds', 'identity'],
  },
  {
    openQuestion: 34,
    text: 'The Executive Regulations require the supervisor to approve the compliance officer before the appointment. Only the Guidelines say the approval is written.',
    affects: ['ae.real_estate.compliance_officer'],
  },
  {
    openQuestion: 35,
    text: 'The guidance points to an FIU guide on the Real Estate Activity Report that has not been read. It may hold the deadline and the form fields.',
    affects: ['REAR'],
  },
]

// ---------------------------------------------------------------------------
// The pack
// ---------------------------------------------------------------------------

export const aeRealEstate: SectorPack = {
  id: 'ae.real_estate',
  status: 'built',
  jurisdiction: 'AE',
  supervisor: {
    name: 'Ministry of Economy and Tourism',
    shortName: 'MoET',
    scope: 'Mainland and commercial free zones only. Firms in the DIFC and ADGM have other supervisors and need a different pack.',
    // Only the guidance names the Ministry as the supervisor of this sector.
    source: g('DG-001'),
    supportingSources: [g('GA-002')],
  },
  scope,
  complianceOfficer,
  version: '0.3.0',
  effectiveDate: '2026-12-10',
  colourToken: 'lagoon',
  sources: [
    GUIDANCE_DOCUMENTS['decree-law-10-2025'],
    GUIDANCE_DOCUMENTS['cabinet-resolution-134-2025'],
    GUIDANCE_DOCUMENTS['cabinet-resolution-74-2020'],
    GUIDANCE_DOCUMENTS['circular-05-2021'],
    GUIDANCE_DOCUMENTS['circular-02-2022'],
    GUIDANCE_DOCUMENTS['circular-07-2025'],
    GUIDANCE_DOCUMENTS['circular-05-2022'],
    GUIDANCE_DOCUMENTS['dnfbp-guidelines'],
    GUIDANCE_DOCUMENTS['goaml-registration'],
    GUIDANCE_DOCUMENTS['str-sar-guidance'],
    GUIDANCE_DOCUMENTS['re-supplemental'],
  ],
  requiredChecks: {
    individual: [identityCheck, representativeCheck, screeningCheck, sourceOfFundsCheck, sourceOfWealthCheck],
    company: [
      identityCheck,
      representativeCheck,
      beneficialOwnershipCheck,
      seniorManagingOfficialCheck,
      nomineeCheck,
      screeningCheck,
      sourceOfFundsCheck,
      sourceOfWealthCheck,
    ],
    legal_arrangement: [
      identityCheck,
      representativeCheck,
      arrangementPartiesCheck,
      beneficialOwnershipCheck,
      nomineeCheck,
      screeningCheck,
      sourceOfFundsCheck,
      sourceOfWealthCheck,
    ],
  },
  reportTypes,
  triggers,
  sanctionsRules,
  proceedRules,
  riskFactors,
  redFlags,
  paymentMonitoring,
  retention,
  gaps,
}
