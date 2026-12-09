// ae.dpms: dealers in precious metals and stones supervised by the Ministry of
// Economy and Tourism (mainland and commercial free zones only).
//
// Built the same way as ae-real-estate.ts. Every rule cites a row of
// docs/regulatory/requirements.json through row(). Where the law, the
// Executive Regulations, a cabinet resolution, a ministerial decision or a
// circular states a rule, that row is the rule's `source` and the guidance
// rows that restate it are `supportingSources`. Rules only the guidance
// states cite the guidance. Texts are plain-English restatements of the cited
// row. Where the sources are silent or disagree the pack says so in `gaps`
// and does not fill the hole.
//
// The pack serves two party contexts:
// - customers of a dealer: the checks, the dealer report (DPMSR), the risk
//   factors and the red flags of the 2026 sector guidance;
// - suppliers of a gold refiner: supply chain due diligence under Ministerial
//   Decree 68 of 2024 and the Due Diligence Regulations for Responsible
//   Sourcing of Gold. The SectorPack type has no place for the steps of those
//   regulations, so they are held in AE_DPMS_SUPPLY_CHAIN, with the same
//   sourcing rule. Supplier risk factors and red flags are also in the pack's
//   own lists, so the engine scores them. AE_DPMS_RULE_CONTEXT says which
//   context each risk factor and red flag belongs to.
//
// After citing a new row id here, run
// node scripts/regulatory/sync-pack-rows.mjs to copy the row into
// rows/ae-dpms.rows.ts. Never type a quote by hand.

import { AE_MANDATORY_SCREENING_LISTS } from './ae-real-estate'
import { GUIDANCE_DOCUMENTS } from './guidance-rows'
import { row } from './rows/ae-dpms.rows'
import type {
  ComplianceOfficerRule,
  PackGap,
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
  SectorPack,
} from './types'

/**
 * The amount, in AED, at or above which a dealer falls under the rules
 * (ER-016) and the dealer report is due (DP-192, DP-194, DP-196).
 */
export const DPMSR_THRESHOLD_AED = 55_000

/** A person holding this percentage or more is a beneficial owner (ER-055, GS-037). */
export const AE_DPMS_BENEFICIAL_OWNER_THRESHOLD_PERCENT = 25

/** Whose file a rule is used on: a customer of a dealer, or a supplier of a gold refiner. */
export type DpmsPartyContext = 'customer' | 'supplier' | 'both'

// ---------------------------------------------------------------------------
// Scope and compliance officer
// ---------------------------------------------------------------------------

// The Executive Regulations bring a dealer into scope by one rule only: the
// AED 55,000 cash rule of ER-016. Ministerial Decree 68 of 2024 (GS-001)
// tells refiners and recyclers to follow the responsible sourcing policy. That
// is a further duty, not a second way into scope, and the Regulations define
// the refinery they bind as one that falls under the dealer definition
// (GS-011, GS-009). So the refiner rule is held in AE_DPMS_SUPPLY_CHAIN, not
// here (open question 45).
const scope: ScopeRule[] = [
  {
    id: 'scope.dealers_precious_metals_stones',
    text: 'A dealer in precious metals and stones falls under the rules when it carries out a single cash transaction, or several transactions that appear to be linked, worth AED 55,000 or more. The guidance words the rule without the word cash and counts cash equivalents. The amount is a trigger, not an exemption for smaller deals where risk is present.',
    activities: [
      {
        id: 'single_or_linked_transactions',
        text: 'Any single cash transaction, or several transactions that appear to be linked, whose value equals or exceeds AED 55,000.',
      },
    ],
    thresholdAed: DPMSR_THRESHOLD_AED,
    thresholdBasis: 'single_or_linked_cash_transactions',
    source: row('ER-016'),
    // GS-009 repeats the definition in the gold regulations. DP-053 is the
    // guidance wording, which is not limited to cash (open question 42).
    // DP-054 says what "related" may mean, DP-176 counts cash equivalents,
    // DP-061 tests the price actually paid, and DP-002 says the amount is a
    // minimum trigger, not an exemption.
    supportingSources: [row('GS-009'), row('DP-053'), row('DP-054'), row('DP-176'), row('DP-061'), row('DP-002')],
  },
]

const complianceOfficer: ComplianceOfficerRule = {
  text: 'Appoint a compliance officer at management level, who decides independently and has suitable competence and experience. The supervisor must approve the appointment before it is made.',
  level: 'management',
  supervisorApproval: 'prior',
  // ER-093 says "prior approval". Only the Guidelines (DG-083) say "prior written approval".
  approvalInWritingPerPrimarySource: false,
  note: 'The Executive Regulations require prior approval. The Guidelines ask for prior written approval. Ask for the approval in writing: it meets both (open question 34). The sector guidance asks for an officer with knowledge of the sector. A gold refiner must also appoint a senior person who reports to the chief executive and has access to the board.',
  source: row('ER-087'),
  supportingSources: [row('ER-093'), row('DG-083'), row('DP-104'), row('GS-023')],
}

// ---------------------------------------------------------------------------
// Required checks. They apply to a customer and to a supplier alike: the
// guidance asks a dealer to identify, verify and screen both (DP-164, DP-115).
// ---------------------------------------------------------------------------

const identityCheck: RequiredCheck = {
  id: 'identity',
  appliesWhen: 'always',
  text: 'Verify the identity of every customer and supplier before the relationship starts or a transaction is carried out.',
  spec: { kind: 'identity_verification' },
  // FL-051 is the duty in the law. ER-046 and ER-038 say what to verify and
  // when. GS-017 is the same duty for the supplier of a refiner. DP-164 says
  // a wholesale dealer verifies all suppliers and counterparties.
  source: row('FL-051'),
  supportingSources: [row('ER-046'), row('ER-038'), row('GS-017'), row('DP-022'), row('DP-164')],
}

const representativeCheck: RequiredCheck = {
  id: 'representatives',
  appliesWhen: 'always',
  text: 'Identify anyone acting on behalf of a party, verify their identity and check that they are authorised to act.',
  spec: { kind: 'representative_verification' },
  source: row('ER-051'),
  supportingSources: [row('GS-032'), row('DG-192')],
}

const screeningCheck: RequiredCheck = {
  id: 'screening',
  appliesWhen: 'always',
  text: 'Screen every customer and supplier, their beneficial owners and other related parties against the UAE terrorist lists and the UN Security Council consolidated list, before the relationship starts or any transaction goes ahead, whatever the amount or the payment method, and again whenever a list changes.',
  spec: { kind: 'sanctions_screening', requiredLists: AE_MANDATORY_SCREENING_LISTS },
  // TF-015 is the duty to screen constantly and on every list change. TF-016
  // lists who is screened. TF-017 sets the timing. DP-115 names customers and
  // suppliers. DP-091 says screening does not depend on the amount. GS-063 is
  // the same screening in the gold regulations.
  source: row('TF-015'),
  supportingSources: [row('TF-016'), row('TF-017'), row('GS-063'), row('DP-115'), row('DP-091')],
}

const sourceOfFundsCheck: RequiredCheck = {
  id: 'source_of_funds',
  appliesWhen: 'always',
  text: 'Establish the source of funds and corroborate it from reliable independent sources, in line with the risk. The sector guidance says this should be done for ongoing relationships and for high-risk one-off transactions. identlayer asks for it on every party until the question is answered.',
  spec: { kind: 'source_of_funds' },
  // The guidance says "should", "considering the risk involved", for ongoing
  // relationships and high-risk one-off transactions. The Executive
  // Regulations ask for the source of funds "where necessary" (ER-044) and as
  // an enhanced measure (ER-029). No source read asks for it on every party:
  // asking for it always is an identlayer choice, held until the owner
  // answers open question 44. The guidance row stays the source.
  source: row('DP-093'),
  supportingSources: [row('DP-095'), row('DP-098')],
}

const sourceOfWealthCheck: RequiredCheck = {
  id: 'source_of_wealth',
  appliesWhen: 'high_risk_or_pep',
  text: 'Verify the source of wealth for a high-risk party, and for a politically exposed person. For a domestic or former politically exposed person this applies once the officer has assessed the relationship as high risk.',
  // Same rows and same reading as the real estate pack (open question 30).
  spec: {
    kind: 'source_of_wealth',
    pepCategories: ['foreign', 'international_organisation', 'family_or_close_associate', 'unspecified'],
  },
  source: row('ER-067'),
  supportingSources: [row('ER-069'), row('ER-029'), row('DG-220'), row('DG-226'), row('DG-228')],
}

const beneficialOwnershipCheck: RequiredCheck = {
  id: 'beneficial_owners',
  appliesWhen: 'always',
  text: 'Trace ownership through every layer to the people who hold 25% or more of the shares or voting rights, or who control the party by other means, and verify each of them.',
  spec: {
    kind: 'beneficial_ownership',
    thresholdPercent: AE_DPMS_BENEFICIAL_OWNER_THRESHOLD_PERCENT,
    bases: ['shares', 'voting_rights', 'other_control'],
  },
  // ER-055 sets 25% or more. ER-056 adds control by other means. GS-037 is
  // the 25% rule for the supplier of a refiner. Voting rights and looking
  // through every layer come from the Guidelines (DG-202). DP-093 asks for
  // particular care over the true beneficial owner.
  source: row('ER-055'),
  supportingSources: [row('ER-056'), row('GS-037'), row('DG-202'), row('DP-093')],
}

const seniorManagingOfficialCheck: RequiredCheck = {
  id: 'senior_managing_official',
  appliesWhen: 'always',
  text: 'Where nobody meets the ownership or control threshold, identify and verify the senior managing official.',
  spec: { kind: 'senior_managing_official' },
  source: row('ER-057'),
  supportingSources: [row('DG-203')],
}

const nomineeCheck: RequiredCheck = {
  id: 'nominees',
  appliesWhen: 'always',
  text: 'Where a nominee holds shares or a directorship, identify and verify both the nominee and the owner behind them.',
  spec: { kind: 'nominee_disclosure' },
  // Stated in this form only in the Guidelines.
  source: row('DG-199'),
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
  source: row('ER-058'),
  supportingSources: [row('DG-204')],
}

// ---------------------------------------------------------------------------
// Report types
// ---------------------------------------------------------------------------

const GOAML_FOR_SUSPICION: ReportPlatform = {
  name: 'goAML',
  text: 'Sent through the electronic system the FIU designates. The guidance names it: goAML.',
  source: row('FL-045'),
  supportingSources: [row('ER-071'), row('SR-059')],
}

const GOAML_FOR_SANCTIONS: ReportPlatform = {
  name: 'goAML',
  text: 'Filed through goAML, where it reaches the Executive Office.',
  source: row('TF-079'),
  supportingSources: [row('SR-068')],
}

const GOAML_PER_GUIDANCE: ReportPlatform = {
  name: 'goAML',
  text: 'Filed through goAML.',
  source: row('SR-059'),
}

/**
 * What Circular 08/AML/2021 tells a dealer to obtain for a reportable
 * transaction, by kind of counterparty. It lists nothing for a trust or other
 * legal arrangement and asks for no beneficial owner document (open question
 * 43). The last entry is the only data the 2026 guidance names for the report.
 */
const DPMSR_DOCUMENTS: ReportDocument[] = [
  {
    id: 'individual.resident_id',
    appliesTo: 'individual',
    text: 'For a resident individual: Emirates ID or passport.',
    source: row('DP-193'),
  },
  {
    id: 'individual.non_resident_id',
    appliesTo: 'individual',
    text: 'For a non-resident individual: ID or passport.',
    source: row('DP-195'),
  },
  {
    id: 'company.trade_licence',
    appliesTo: 'company',
    text: 'A copy of the trade licence.',
    source: row('DP-197'),
  },
  {
    id: 'company.representative_id',
    appliesTo: 'company',
    text: 'Emirates ID or passport of the person representing the company.',
    source: row('DP-197'),
  },
  {
    id: 'transaction.records',
    appliesTo: 'transaction',
    text: 'Accurate records of the transaction value, the payment method, the parties involved and the dates.',
    source: row('DP-037'),
  },
]

const SANCTIONS_REPORT_RECIPIENTS: ReportRecipient[] = [
  {
    id: 'executive_office',
    name: 'Executive Office',
    text: 'Receives the report through goAML.',
    source: row('TF-079'),
  },
  {
    id: 'ministry',
    name: 'Ministry of Economy and Tourism',
    text: 'Circular 5 of 2021 says a sanctions report filed on goAML reaches the Executive Office and the Ministry at the same time.',
    source: row('TF-041'),
  },
]

const reportTypes: ReportTypeDef[] = [
  {
    code: 'DPMSR',
    // The name as Circular 08/AML/2021 prints it.
    name: 'Dealers in Precious Metals and Stones Report',
    description: 'A threshold report registered on goAML for a cash transaction of AED 55,000 or more with an individual, and for a transaction of AED 55,000 or more in cash or by wire transfer with a company. It is due whether or not anything looks suspicious.',
    raisedBy: 'engine_trigger',
    fields: null,
    holdAfterReporting: null,
    platform: {
      name: 'goAML',
      text: 'Registered on the goAML platform of the Financial Intelligence Unit, using the DPMSR.',
      source: row('DP-192'),
      supportingSources: [row('SR-059')],
    },
    requiredDocuments: DPMSR_DOCUMENTS,
    // DP-191 is the opening of the circular with its start date. DP-035 says
    // the report does not depend on risk. DG-094 names it among the reports
    // the compliance officer files.
    source: row('DP-192'),
    supportingSources: [row('DP-191'), row('DP-194'), row('DP-196'), row('DP-035'), row('DG-094')],
  },
  {
    code: 'STR',
    name: 'Suspicious Transaction Report',
    description: 'Filed when the officer suspects a transaction or funds. Only an officer can raise it. Where a deal is also over the threshold of the dealer report, both reports are due.',
    raisedBy: 'officer_decision',
    fields: null,
    holdAfterReporting: null,
    platform: GOAML_FOR_SUSPICION,
    source: row('FL-044'),
    supportingSources: [row('ER-071'), row('DG-312'), row('DP-038')],
  },
  {
    code: 'SAR',
    name: 'Suspicious Activity Report',
    description: 'Filed when the officer suspects an activity or an attempted transaction. Only an officer can raise it. The law names only the Suspicious Transaction Report: this report type comes from the guidance.',
    raisedBy: 'officer_decision',
    fields: null,
    holdAfterReporting: null,
    platform: GOAML_PER_GUIDANCE,
    source: row('DG-313'),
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
      source: row('DG-317'),
    },
    platform: GOAML_PER_GUIDANCE,
    source: row('DG-317'),
    supportingSources: [row('SR-075'), row('SR-076')],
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
      source: row('DG-318'),
    },
    platform: GOAML_PER_GUIDANCE,
    source: row('DG-318'),
    supportingSources: [row('SR-078')],
  },
  {
    code: 'CNMR',
    name: 'Confirmed Name Match Report',
    description: 'Filed on goAML when a sanctions match is confirmed. It states what the business did (relationship or transaction rejected) and what it froze. The 2021 circular calls the same report the Funds Freeze Report.',
    raisedBy: 'officer_decision',
    fields: null,
    holdAfterReporting: null,
    formerNames: [{ name: 'Funds Freeze Report (FFR)', source: row('TF-040') }],
    platform: GOAML_FOR_SANCTIONS,
    recipients: SANCTIONS_REPORT_RECIPIENTS,
    source: row('TF-079'),
    supportingSources: [row('SR-068'), row('SR-069'), row('SR-070'), row('DG-094')],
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
    source: row('TF-079'),
    supportingSources: [row('TF-048'), row('TF-061'), row('SR-072'), row('DG-094')],
  },
  {
    code: 'AIF',
    name: 'Additional Information File without Transactions',
    description: 'A reply to an FIU request for more information on a filed STR or SAR, without transaction details.',
    raisedBy: 'fiu_request',
    fields: null,
    holdAfterReporting: null,
    platform: GOAML_PER_GUIDANCE,
    source: row('DG-314'),
    supportingSources: [row('SR-060')],
  },
  {
    code: 'AIFT',
    name: 'Additional Information File with Transactions',
    description: 'A reply to an FIU request for more information on a filed STR or SAR, with transaction details.',
    raisedBy: 'fiu_request',
    fields: null,
    holdAfterReporting: null,
    platform: GOAML_PER_GUIDANCE,
    source: row('DG-315'),
    supportingSources: [row('SR-061')],
  },
  {
    code: 'RFI',
    name: 'Request for Information',
    description: 'A reply to an FIU request sent to several businesses, not only the one that reported.',
    raisedBy: 'fiu_request',
    fields: null,
    holdAfterReporting: null,
    platform: GOAML_PER_GUIDANCE,
    source: row('DG-316'),
    supportingSources: [row('SR-073')],
  },
  {
    code: 'RFIT',
    name: 'Request for Information with Transactions',
    description: 'A reply to an FIU request sent to several businesses, where the information asked for includes transactions.',
    raisedBy: 'fiu_request',
    fields: null,
    holdAfterReporting: null,
    platform: GOAML_PER_GUIDANCE,
    source: row('SR-074'),
  },
]

// ---------------------------------------------------------------------------
// Triggers
// ---------------------------------------------------------------------------

const triggers: ReportTrigger[] = [
  {
    id: 'dpmsr.individual_cash',
    reportType: 'DPMSR',
    raisedBy: 'engine',
    condition: {
      kind: 'payment_total_at_least',
      thresholdAed: DPMSR_THRESHOLD_AED,
      methods: ['cash'],
      counterpartyKinds: ['individual'],
      // The circular says "cash transactions equal to or exceeding AED
      // 55,000". The payments of one deal are read as one transaction and
      // added up (open question 41).
      aggregation: 'all_on_same_deal_no_time_window',
    },
    // No source read gives a deadline for the report (open question 40).
    deadline: null,
    text: 'A cash transaction of AED 55,000 or more with an individual, resident or not. Obtain the identity document and register the transaction on goAML using the DPMSR.',
    // DP-192 is the circular's rule for residents and DP-194 for
    // non-residents. The 2026 guidance restates both (DP-032, DP-033, SR-062).
    source: row('DP-192'),
    supportingSources: [row('DP-194'), row('DP-032'), row('DP-033'), row('SR-062')],
    openQuestions: [32, 40, 41, 43],
  },
  {
    id: 'dpmsr.entity_cash_or_wire',
    reportType: 'DPMSR',
    raisedBy: 'engine',
    condition: {
      kind: 'payment_total_at_least',
      thresholdAed: DPMSR_THRESHOLD_AED,
      // A wire transfer is a transfer made through a financial institution
      // (DP-227): the engine's bank transfer.
      methods: ['cash', 'bank_transfer'],
      // The circular says "entities / companies". A legal arrangement is
      // counted as an entity, the stricter reading (open question 43).
      counterpartyKinds: ['company', 'legal_arrangement'],
      aggregation: 'all_on_same_deal_no_time_window',
    },
    deadline: null,
    text: 'A transaction of AED 55,000 or more, in cash or by wire transfer, with a company or other entity. Obtain the trade licence and the identity document of the person representing it, and register the transaction on goAML using the DPMSR.',
    source: row('DP-196'),
    supportingSources: [row('DP-034'), row('SR-063'), row('DP-227')],
    openQuestions: [32, 40, 41, 43],
  },
  {
    id: 'hrc.high_risk_country',
    reportType: 'HRC',
    raisedBy: 'engine',
    condition: { kind: 'high_risk_country_link' },
    // The sources give a hold after reporting, not a filing deadline.
    deadline: null,
    text: 'A transaction related to a high-risk country as defined by the National Committee. The country list is supplied to the engine with its date and source.',
    source: row('DG-317'),
    supportingSources: [row('SR-075')],
    openQuestions: [12, 28],
  },
  {
    id: 'suspicion.str',
    reportType: 'STR',
    raisedBy: 'officer_decision',
    condition: { kind: 'officer_flagged_suspicion' },
    deadline: { kind: 'without_delay' },
    deadlineSource: row('FL-044'),
    text: 'The officer has recorded a suspicion about a transaction or funds. File without delay, whatever the value.',
    source: row('FL-044'),
    supportingSources: [row('ER-071'), row('DG-312'), row('DG-308'), row('DP-026')],
    openQuestions: [11],
  },
  {
    id: 'suspicion.sar',
    reportType: 'SAR',
    raisedBy: 'officer_decision',
    condition: { kind: 'officer_flagged_suspicion' },
    deadline: { kind: 'without_delay' },
    deadlineSource: row('DG-308'),
    text: 'The officer has recorded a suspicion about an activity or an attempted transaction. File without delay.',
    source: row('DG-313'),
    openQuestions: [11],
  },
  {
    id: 'tfs.confirmed_match_report',
    reportType: 'CNMR',
    raisedBy: 'officer_decision',
    condition: { kind: 'sanctions_match_decision', decision: 'confirmed' },
    // The sources give several periods for reporting a confirmed match. The
    // engine holds the strictest, from the strongest source: at once. The
    // others are kept below so the officer sees all of them.
    deadline: { kind: 'without_delay' },
    deadlineSource: row('TF-020'),
    otherStatedDeadlines: [
      {
        text: 'Circular 5 of 2021: report on goAML within two business days. It gives no start point.',
        deadline: { kind: 'business_days', days: 2, from: 'not_stated' },
        source: row('TF-043'),
      },
      {
        text: 'Cabinet Resolution 74 of 2020: anyone who freezes funds notifies the Executive Office within five working days of the freeze.',
        deadline: { kind: 'business_days', days: 5, from: 'freeze_or_rejection' },
        source: row('TF-011'),
      },
      {
        text: 'Circular 2 of 2022, for matches under UN Security Council resolutions 1718 and 2231: within five business days of applying the freeze.',
        deadline: { kind: 'business_days', days: 5, from: 'freeze_or_rejection' },
        source: row('TF-060'),
      },
      {
        text: 'STR/SAR guidance of 2026, for an existing customer: within five business days of applying the freeze.',
        deadline: { kind: 'business_days', days: 5, from: 'freeze_or_rejection' },
        source: row('SR-068'),
      },
      {
        text: 'STR/SAR guidance of 2026, for a possible customer or a counterparty: within five business days of rejecting the transaction.',
        deadline: { kind: 'business_days', days: 5, from: 'freeze_or_rejection' },
        source: row('SR-069'),
      },
    ],
    text: 'The officer has confirmed a sanctions match. Report the match and what was done about it at once, and file a Confirmed Name Match Report on goAML.',
    source: row('TF-021'),
    supportingSources: [row('TF-020'), row('TF-079'), row('TF-043'), row('SR-068')],
    openQuestions: [6, 29],
  },
  {
    id: 'tfs.partial_match_report',
    reportType: 'PNMR',
    raisedBy: 'officer_decision',
    condition: { kind: 'sanctions_match_decision', decision: 'partial' },
    deadline: { kind: 'business_days', days: 5, from: 'suspension_or_rejection' },
    deadlineSource: row('SR-072'),
    otherStatedDeadlines: [
      {
        text: 'Circular 2 of 2022, for matches under UN Security Council resolutions 1718 and 2231: within five business days of suspending.',
        deadline: { kind: 'business_days', days: 5, from: 'suspension_or_rejection' },
        source: row('TF-061'),
      },
      {
        text: 'Cabinet Resolution 74 of 2020 says any match is reported to the supervisor at once. It does not tell a confirmed match from a possible one.',
        deadline: { kind: 'without_delay' },
        source: row('TF-021'),
      },
    ],
    text: 'The officer has recorded a partial name match. File a Partial Name Match Report on goAML within five business days of suspending or rejecting the transaction.',
    source: row('TF-048'),
    supportingSources: [row('TF-079'), row('TF-061'), row('SR-072')],
    openQuestions: [6, 27],
  },
]

// ---------------------------------------------------------------------------
// Sanctions and proceed rules. The same rows as the real estate pack: Cabinet
// Resolution 74 of 2020 and the sanctions circulars are addressed to every
// DNFBP, dealers included (TF-055).
// ---------------------------------------------------------------------------

const sanctionsRules: SanctionsRule[] = [
  {
    id: 'tfs.freeze_without_delay',
    onDecision: 'confirmed',
    action: 'freeze_without_delay',
    text: 'On a confirmed match, freeze the funds or assets without delay and without telling the person. The Resolution defines without delay as at once and in any case within 24 hours of the listing decision.',
    withinHours: 24,
    source: row('TF-018'),
    supportingSources: [row('TF-001'), row('TF-042'), row('SR-068'), row('DG-259')],
  },
  {
    id: 'tfs.do_not_proceed',
    onDecision: 'confirmed',
    action: 'do_not_proceed',
    text: 'On a confirmed match, the transaction must not go ahead. Making funds or services available to a listed person is prohibited unless the Executive Office permits it.',
    source: row('TF-012'),
    supportingSources: [row('SR-069'), row('DG-260')],
  },
  {
    id: 'tfs.keep_freeze_until_instructed',
    onDecision: 'confirmed',
    action: 'keep_in_place_until_instructed',
    text: 'Keep the freeze in place until the Executive Office gives further instructions.',
    source: row('TF-045'),
  },
  {
    id: 'tfs.confirmed_notify_ministry',
    onDecision: 'confirmed',
    action: 'notify_by_email',
    text: 'Notify the Ministry and send it a copy of the report by email, to the address printed in Circular 5 of 2021.',
    source: row('TF-046'),
  },
  {
    id: 'tfs.confirmed_do_not_tell',
    onDecision: 'confirmed',
    action: 'do_not_tell_anyone',
    text: 'Staff are prohibited from telling the customer or anyone else, directly or indirectly, that a freeze or any other measure will be applied.',
    source: row('TF-027'),
    supportingSources: [row('TF-031')],
  },
  {
    id: 'tfs.partial_suspend',
    onDecision: 'partial',
    action: 'suspend_without_delay',
    text: 'On a partial match, suspend any transaction without delay and offer no funds or services.',
    source: row('TF-047'),
    supportingSources: [row('SR-072')],
  },
  {
    id: 'tfs.partial_keep_suspension',
    onDecision: 'partial',
    action: 'keep_in_place_until_instructed',
    text: 'Keep the suspension in place until the Executive Office says, through goAML, whether to cancel it or to freeze.',
    source: row('TF-050'),
  },
  {
    id: 'tfs.partial_notify_ministry',
    onDecision: 'partial',
    action: 'notify_by_email',
    text: 'Notify the Ministry and send it a copy of the report by email, to the address printed in Circular 5 of 2021.',
    source: row('TF-051'),
  },
  {
    id: 'tfs.partial_do_not_tell',
    onDecision: 'partial',
    action: 'do_not_tell_anyone',
    text: 'Staff are prohibited from telling the customer or anyone else, directly or indirectly, that a measure is being applied.',
    source: row('TF-027'),
    supportingSources: [row('TF-031')],
  },
]

const proceedRules: ProceedRule[] = [
  {
    id: 'proceed.high_rating_needs_enhanced_checks',
    kind: 'high_rating_needs_enhanced_checks',
    text: 'The risk rating is high. Record enhanced checks before a decision to proceed.',
    absolute: false,
    visibility: 'all',
    source: row('ER-026'),
    supportingSources: [row('DG-147'), row('DP-022')],
  },
  {
    id: 'proceed.cdd_incomplete',
    kind: 'cdd_incomplete',
    text: 'Customer checks are not complete. They must be finished before any transaction goes ahead.',
    absolute: false,
    visibility: 'all',
    // ER-062 is the outright prohibition, but its text mentions a suspicious
    // transaction report, so the row on timing is the one shown. DP-098 is
    // the guidance rule to refuse or exit where owners or funds cannot be
    // verified. GS-035 is the same stop for the supplier of a refiner.
    source: row('ER-038'),
    supportingSources: [row('ER-062'), row('GS-035'), row('DP-098')],
  },
  {
    id: 'proceed.anonymity_enhanced_payment',
    kind: 'anonymity_enhanced_payment',
    text: 'A payment uses a mixer, a privacy coin or another anonymity-enhancing technology. Dealing in virtual assets that hide the parties or block tracing is an offence, and the Guidelines bar such deals where the owner of the funds cannot be determined.',
    absolute: true,
    visibility: 'all',
    source: row('FL-082'),
    supportingSources: [row('DG-222')],
  },
  {
    id: 'proceed.confirmed_sanctions_match',
    kind: 'confirmed_sanctions_match',
    text: 'A sanctions match is confirmed. The transaction must not go ahead.',
    absolute: true,
    visibility: 'officer_only',
    source: row('TF-012'),
    supportingSources: [row('DG-260')],
  },
  {
    id: 'proceed.sanctions_match_unresolved',
    kind: 'sanctions_match_unresolved',
    text: 'A possible sanctions match has not been ruled on. Screening must be done before any transaction or relationship, so the match needs an officer to record a decision first.',
    absolute: false,
    visibility: 'officer_only',
    source: row('TF-017'),
    supportingSources: [row('DP-115')],
  },
  {
    id: 'proceed.partial_match_suspended',
    kind: 'partial_match_suspended',
    text: 'A partial sanctions match is recorded. The transaction must stay suspended until the Executive Office says, through goAML, whether to cancel the suspension or to freeze.',
    absolute: false,
    visibility: 'officer_only',
    source: row('TF-050'),
    supportingSources: [row('TF-047'), row('SR-072')],
  },
  {
    id: 'proceed.high_risk_country_hold',
    kind: 'high_risk_country_hold',
    text: 'A high-risk country report applies. The transaction may only go ahead three working days after the report, and only if the FIU does not object.',
    absolute: false,
    visibility: 'officer_only',
    source: row('DG-317'),
    supportingSources: [row('SR-076')],
  },
]

// ---------------------------------------------------------------------------
// Risk factors
// ---------------------------------------------------------------------------

/**
 * Default weights for the ae.dpms risk factors.
 *
 * These numbers are identlayer defaults. The guidance and the gold
 * regulations list risk factors and give no weights. The sector guidance says
 * a rating may come from a weighted scoring model or a simpler profile, so
 * long as the method is documented and applied consistently (DP-088). A
 * dealer's senior management must formally approve its own customer risk
 * methodology before relying on it (DG-175: "The methodology must be formally
 * approved by senior management and communicated across all relevant
 * departments within the organisation."). Treat these as a starting point for
 * that approval, not as figures from the regulator.
 */
export const AE_DPMS_DEFAULT_WEIGHTS = {
  'dpms.pep': 40,
  'dpms.pep_domestic_or_former': 30,
  'dpms.high_risk_jurisdiction': 40,
  'dpms.acts_for_third_party': 20,
  'dpms.profile_mismatch': 30,
  'dpms.complex_or_opaque_structure': 25,
  'dpms.non_resident': 10,
  'dpms.adverse_media': 30,
  'dpms.cash_payment': 20,
  'dpms.cash_equivalent_payment': 20,
  'dpms.third_party_payer': 20,
  'dpms.virtual_asset': 25,
  'dpms.unusual_transaction': 15,
  'dpms.product_features': 15,
  'dpms.goods_from_high_risk_origin': 40,
  'dpms.origin_not_evidenced': 40,
  'dpms.payment_high_risk_country': 40,
  'dpms.non_face_to_face': 10,
  'dpms.intermediary_unclear_role': 15,
  'dpms.partial_sanctions_match': 30,
  'dpms.red_flags_recorded': 25,
  'dpms.suspicion_reported': 60,
  'dpms.supplier.counterparty_risk': 25,
  'dpms.supplier.location_risk': 40,
  'dpms.supplier.transaction_risk': 25,
  'dpms.supplier.product_risk': 15,
  'dpms.supplier.delivery_channel_risk': 15,
} as const

export type AeDpmsRiskFactorId = keyof typeof AE_DPMS_DEFAULT_WEIGHTS

/** The row that requires senior management to approve the risk methodology. */
export const AE_DPMS_RISK_METHODOLOGY_APPROVAL_SOURCE: RuleSource = row('DG-175')

/** The sector row that allows a weighted scoring model, documented and applied consistently. */
export const AE_DPMS_RISK_METHODOLOGY_SECTOR_SOURCE: RuleSource = row('DP-088')

const W = AE_DPMS_DEFAULT_WEIGHTS

const riskFactors: RiskFactor[] = [
  // The party: customer or supplier (section 2.3 of the sector guidance).
  {
    id: 'dpms.pep',
    category: 'customer',
    weight: W['dpms.pep'],
    reason: 'A politically exposed person is involved, as the party, an owner or a controller.',
    condition: {
      kind: 'pep',
      categories: ['foreign', 'international_organisation', 'family_or_close_associate', 'unspecified'],
    },
    minimumRating: {
      rating: 'high',
      text: 'Enhanced checks must be applied when a politically exposed person is identified.',
      source: row('DG-226'),
    },
    visibility: 'all',
    source: row('DP-024'),
  },
  {
    id: 'dpms.pep_domestic_or_former',
    category: 'customer',
    weight: W['dpms.pep_domestic_or_former'],
    reason: 'A domestic or former politically exposed person is involved. Full enhanced checks are not automatic, but the officer must assess whether the relationship is high risk.',
    // Only the Guidelines relax the checks for former ones (open question 30).
    condition: { kind: 'pep', categories: ['domestic', 'former'] },
    visibility: 'all',
    source: row('DG-228'),
  },
  {
    id: 'dpms.high_risk_jurisdiction',
    category: 'geographic',
    weight: W['dpms.high_risk_jurisdiction'],
    reason: 'The party, an owner or a controller lives in, is a national of, or is registered in a country on the high-risk country list supplied.',
    condition: { kind: 'party_country_on_high_risk_list' },
    minimumRating: {
      rating: 'high',
      text: 'Enhanced checks must be applied, in proportion to the risk, to a customer from a country the National Committee lists as high risk.',
      source: row('ER-094'),
    },
    visibility: 'all',
    source: row('DP-081'),
  },
  {
    id: 'dpms.acts_for_third_party',
    category: 'customer',
    weight: W['dpms.acts_for_third_party'],
    reason: 'The party appears to act for a third party, or a nominee stands in the ownership.',
    condition: {
      kind: 'any_of',
      conditions: [{ kind: 'nominee_in_ownership' }, { kind: 'observation', code: 'acts_through_third_party' }],
    },
    visibility: 'all',
    source: row('DP-079'),
  },
  {
    id: 'dpms.profile_mismatch',
    category: 'customer',
    weight: W['dpms.profile_mismatch'],
    reason: "The size, cost or means of payment of the transaction does not fit the party's profile or local market practice.",
    condition: { kind: 'observation', code: 'financial_profile_mismatch' },
    visibility: 'all',
    source: row('DP-086'),
  },
  {
    id: 'dpms.complex_or_opaque_structure',
    category: 'customer',
    weight: W['dpms.complex_or_opaque_structure'],
    reason: 'Ownership runs through a complex or opaque structure, such as a trust, a foundation, a personal investment company or an offshore company.',
    condition: {
      kind: 'any_of',
      conditions: [
        // Two layers is an identlayer reading of "complex", as in the other
        // packs. DP-097 and GS-048 give no number of layers.
        { kind: 'ownership_layers_at_least', layers: 2 },
        { kind: 'observation', code: 'offshore_or_opaque_structure' },
      ],
    },
    visibility: 'all',
    source: row('DP-097'),
  },
  {
    id: 'dpms.non_resident',
    category: 'customer',
    weight: W['dpms.non_resident'],
    reason: 'The customer does not live in the UAE. The guidance says non-resident customers should get enhanced checks.',
    condition: { kind: 'non_resident', homeCountry: 'AE' },
    visibility: 'all',
    source: row('DP-108'),
  },
  {
    id: 'dpms.adverse_media',
    category: 'customer',
    weight: W['dpms.adverse_media'],
    reason: 'Background checks found adverse information on the party, such as a link to crime.',
    condition: { kind: 'observation', code: 'adverse_media' },
    visibility: 'all',
    source: row('DP-091'),
  },
  // The transaction and the payment.
  {
    id: 'dpms.cash_payment',
    category: 'transaction',
    weight: W['dpms.cash_payment'],
    reason: 'Part of the price is paid in cash. The guidance names cash among the forms of payment that can hide where funds come from, and asks for as much detail as possible to be recorded.',
    condition: { kind: 'payment_method', method: 'cash' },
    visibility: 'all',
    source: row('DP-101'),
  },
  {
    id: 'dpms.cash_equivalent_payment',
    category: 'transaction',
    weight: W['dpms.cash_equivalent_payment'],
    reason: "The deal is funded mainly with a cash equivalent, such as a cashier's cheque, a money order, a bearer instrument or a trade-in. The guidance says such customers should get enhanced checks.",
    // The engine has no payment method for a cash equivalent, so a person
    // records it (open question 41).
    condition: { kind: 'observation', code: 'paid_with_cash_equivalent' },
    visibility: 'all',
    source: row('DP-108'),
  },
  {
    id: 'dpms.third_party_payer',
    category: 'transaction',
    weight: W['dpms.third_party_payer'],
    reason: 'A payment comes from someone who is not the party to the deal. The guidance says third-party payments must be validated.',
    condition: { kind: 'third_party_payer' },
    visibility: 'all',
    source: row('DP-113'),
  },
  {
    id: 'dpms.virtual_asset',
    category: 'transaction',
    weight: W['dpms.virtual_asset'],
    reason: 'A virtual asset is used to pay, or funds were converted from or to a virtual asset.',
    condition: { kind: 'virtual_asset_involved' },
    visibility: 'all',
    source: row('DP-141'),
  },
  {
    id: 'dpms.unusual_transaction',
    category: 'transaction',
    weight: W['dpms.unusual_transaction'],
    reason: 'The transaction or its financing is unusual: a request to rush it beyond what is customary, unusual delivery requirements or unusual requests for secrecy.',
    condition: { kind: 'observation', code: 'unusual_urgency_or_funding_pattern' },
    visibility: 'all',
    source: row('DP-087'),
  },
  {
    id: 'dpms.product_features',
    category: 'transaction',
    weight: W['dpms.product_features'],
    reason: 'The goods raise the risk through their quantity, purity, price, form, rarity, portability or potential for anonymity.',
    condition: { kind: 'observation', code: 'high_risk_product_features' },
    visibility: 'all',
    source: row('DP-085'),
  },
  // Geography.
  {
    id: 'dpms.goods_from_high_risk_origin',
    category: 'geographic',
    weight: W['dpms.goods_from_high_risk_origin'],
    reason: 'The metal or stones come from a high-risk country, or from a transit hub for goods from conflict-affected and high-risk areas.',
    condition: { kind: 'observation', code: 'goods_from_high_risk_origin' },
    visibility: 'all',
    source: row('DP-080'),
  },
  {
    id: 'dpms.origin_not_evidenced',
    category: 'geographic',
    weight: W['dpms.origin_not_evidenced'],
    // DP-075 sets the high rating for an unverifiable scrap claim only. Other
    // doubts about where goods come from are red flags (DP-144, DP-146) and
    // the factor for a high-risk origin, which set no minimum rating.
    reason: 'Bullion or other goods are said to be scrap, and the claim cannot be verified.',
    condition: { kind: 'observation', code: 'origin_of_goods_not_evidenced' },
    minimumRating: {
      rating: 'high',
      text: 'A dealer handling bullion or scrap must treat a scrap claim it cannot verify as high risk.',
      source: row('DP-075'),
    },
    visibility: 'all',
    source: row('DP-075'),
  },
  {
    id: 'dpms.payment_high_risk_country',
    category: 'geographic',
    weight: W['dpms.payment_high_risk_country'],
    reason: 'A payment comes from a country on the high-risk country list supplied.',
    condition: { kind: 'payment_country_on_high_risk_list' },
    minimumRating: {
      rating: 'high',
      text: 'Enhanced measures must be applied to any transaction related to a high-risk country.',
      source: row('DG-236'),
    },
    visibility: 'all',
    source: row('DP-116'),
  },
  // Channel.
  {
    id: 'dpms.non_face_to_face',
    category: 'channel',
    weight: W['dpms.non_face_to_face'],
    reason: 'The party was taken on without meeting in person.',
    condition: { kind: 'non_face_to_face' },
    visibility: 'all',
    source: row('DP-084'),
  },
  {
    id: 'dpms.intermediary_unclear_role',
    category: 'channel',
    weight: W['dpms.intermediary_unclear_role'],
    reason: 'An intermediary is involved whose role is unclear and has no economic reason. The guidance says this should get enhanced checks.',
    condition: { kind: 'observation', code: 'introduced_by_intermediary' },
    visibility: 'all',
    source: row('DP-108'),
  },
  // Other.
  {
    id: 'dpms.partial_sanctions_match',
    category: 'other',
    weight: W['dpms.partial_sanctions_match'],
    reason: 'A possible sanctions match is open or was recorded as a partial match.',
    condition: { kind: 'partial_sanctions_match' },
    // Officer only: it shows that a sanctions match is being considered.
    visibility: 'officer_only',
    source: row('DG-180'),
  },
  {
    id: 'dpms.red_flags_recorded',
    category: 'other',
    weight: W['dpms.red_flags_recorded'],
    // Visible to everyone, so it must not say that a suspicion is being
    // weighed. DP-123 asks the officer to assess the flags; that stays with
    // the officer.
    reason: 'One or more red flags are recorded on the file.',
    condition: { kind: 'red_flags_recorded', atLeast: 1 },
    // Officer only: which red flags are recorded shows that a report is being
    // weighed, and disclosing that is tipping off (FL Art. 29(1)).
    visibility: 'officer_only',
    source: row('DP-123'),
  },
  {
    id: 'dpms.suspicion_reported',
    category: 'other',
    weight: W['dpms.suspicion_reported'],
    reason: 'A suspicion about this party has been reported to the FIU.',
    condition: { kind: 'suspicion_reported' },
    minimumRating: {
      rating: 'high',
      text: 'A customer who has been reported to the FIU should at once be classified as high risk.',
      source: row('DG-328'),
    },
    visibility: 'officer_only',
    source: row('DG-328'),
  },
  // Suppliers of a gold refiner: the risk factor groups of Step 2.1 of the
  // responsible sourcing regulations. A person records which group applies,
  // with the evidence. AE_DPMS_SUPPLY_CHAIN lists what each group holds.
  {
    id: 'dpms.supplier.counterparty_risk',
    category: 'customer',
    weight: W['dpms.supplier.counterparty_risk'],
    reason: 'A counterparty risk factor applies to the supplier or its supply chain, such as weak due diligence practices, no third-party audit, a short time in business or many participants in the chain.',
    condition: { kind: 'observation', code: 'supply_chain_counterparty_risk' },
    visibility: 'all',
    source: row('GS-048'),
  },
  {
    id: 'dpms.supplier.location_risk',
    category: 'geographic',
    weight: W['dpms.supplier.location_risk'],
    reason: 'A geographic risk factor applies to the origin or route of the gold, such as conflict, corruption, sanctions or a conflict-affected and high-risk area.',
    condition: { kind: 'observation', code: 'supply_chain_location_risk' },
    visibility: 'all',
    source: row('GS-051'),
  },
  {
    id: 'dpms.supplier.transaction_risk',
    category: 'transaction',
    weight: W['dpms.supplier.transaction_risk'],
    reason: 'A transaction risk factor applies to the supply, such as a shipment out of line with market practice or earlier shipments, excessive cash, attempted structuring or an unexplained route.',
    condition: { kind: 'observation', code: 'supply_chain_transaction_risk' },
    visibility: 'all',
    source: row('GS-052'),
  },
  {
    id: 'dpms.supplier.product_risk',
    category: 'transaction',
    weight: W['dpms.supplier.product_risk'],
    reason: 'A product risk factor applies: the nature of the gold supplied or its level of concentration.',
    condition: { kind: 'observation', code: 'supply_chain_product_risk' },
    visibility: 'all',
    source: row('GS-053'),
  },
  {
    id: 'dpms.supplier.delivery_channel_risk',
    category: 'channel',
    weight: W['dpms.supplier.delivery_channel_risk'],
    reason: 'A delivery channel risk factor applies, such as delivery to an unrelated third party or a transport company that cannot be relied on.',
    condition: { kind: 'observation', code: 'supply_chain_delivery_risk' },
    visibility: 'all',
    source: row('GS-054'),
  },
]

// ---------------------------------------------------------------------------
// Red flags: section 6 of the sector guidance, and Step 2.2 of the
// responsible sourcing regulations
// ---------------------------------------------------------------------------

/** One group of red flags. Each flag names the row that states it. */
function flags(category: RedFlagCategory, slug: string, group: string, items: [string, string][]): RedFlag[] {
  return items.map(([requirementId, text], index) => ({
    id: `dpms.flag.${slug}.${index + 1}`,
    category,
    group,
    text,
    source: row(requirementId),
  }))
}

const redFlags: RedFlag[] = [
  // 6.1 Customer behaviour.
  ...flags('customer_behaviour', 'structuring', 'Structuring', [
    ['DP-124', 'The customer makes many small transactions in a short period, each below the threshold for customer checks, with a substantial total.'],
    ['DP-125', 'The customer goes to different branches of the same dealer in a short period to stay below the reporting threshold.'],
    ['DP-216', 'Structuring is repeated over time, even where each transaction looks compliant on its own.'],
    ['DP-126', 'The customer restructures a transaction or splits payments shortly after being told of reporting, record-keeping or identification requirements.'],
    ['DP-127', 'A group of individuals, especially non-residents, approach the same dealer and make several cash transactions below the reporting threshold.'],
  ]),
  ...flags('customer_behaviour', 'requests', 'Unusual requests and high-risk or criminal association', [
    ['DP-128', 'The customer asks sudden and unusual questions about refunds, then asks for a large refund.'],
    ['DP-128', 'The customer asks to alter or cancel a transaction after being asked for identity or supporting documents.'],
    ['DP-128', 'The customer is in an unusual hurry to complete the transaction.'],
    ['DP-216', 'The customer asks for precious metal to be made into ordinary objects to disguise it.'],
    ['DP-129', "The volume or value of transactions changes suddenly, without explanation, and does not fit the customer's known profile."],
    ['DP-130', 'The customer appears related to a high-risk country, territory or entity associated with gold from conflict-affected and high-risk areas, or to a person designated as a terrorist.'],
    ['DP-131', 'A shell company, or the parent or subsidiary of an offshore company, may be involved and the ultimate beneficial owner is hard or impossible to identify.'],
    ['DP-132', 'The customer is linked to negative news or crime.'],
    ['DP-132', 'A politically exposed person linked to negative news or crime is involved, or a family member or close associate of one.'],
    ['DP-132', 'The customer is linked to a designated terrorist individual or organisation.'],
  ]),
  ...flags('customer_behaviour', 'transparency', 'Lack of transparency or documentation and forgery', [
    ['DP-133', 'The customer does not explain or document the source of funds, for example by using a third-party cheque or card whose owner is doubtful or cannot be traced.'],
    ['SR-168', 'The customer is unable or unwilling to give information for due diligence and record keeping.'],
    ['DP-217', 'The customer is vague about, or refuses to say, why the goods are bought or sold or where they come from.'],
    ['DP-134', 'The customer cannot or will not identify beneficial owners or controlling interests where this would be commercially expected.'],
    ['DP-134', 'The customer is suspected of using forged, false or digitally altered identity documents.'],
    ['DP-217', 'The customer asks repeatedly to change the terms, documents or counterparty details after the first compliance review.'],
  ]),
  ...flags('customer_behaviour', 'secrecy', 'Secrecy and evasion', [
    ['DP-135', 'The customer tries to keep the transaction secret, for example by asking that normal business records not be kept.'],
    ['DP-135', "The customer is unusually concerned with reporting thresholds or the dealer's policies against money laundering."],
    ['DP-217', 'Ownership, management or business names change often without a clear business reason.'],
    ['DP-135', 'The customer shows heightened concern about the thresholds for reporting to the FIU or about internal escalation.'],
  ]),
  ...flags('customer_behaviour', 'other', 'Other behavioural red flags', [
    ['DP-136', 'The customer is accompanied by others who appear suspicious and are evasive when asked for details.'],
    ['DP-136', 'The customer works for a dealer but is transacting in a personal capacity.'],
    ['DP-136', 'The customer volunteers, without need, that the funds are clean.'],
    ['DP-136', 'The customer suddenly ends a long-standing relationship when enhanced checks are applied.'],
  ]),
  // 6.2 Transaction behaviour.
  ...flags('transaction_behaviour', 'payment_arrangements', 'Unusual or complex payment arrangements', [
    ['DP-218', 'The payment arrangements are unusual or complex with no apparent legitimate purpose.'],
    ['DP-218', 'The transaction looks layered for no need, to hide the true origin of the funds.'],
    ['DP-218', "A stolen or fraudulent payment instrument is used, such as a card that looks stolen, altered or not issued in the customer's name."],
  ]),
  ...flags('transaction_behaviour', 'third_parties', 'Involvement of third parties', [
    ['DP-137', 'Third parties pay or receive the payment or the goods without a legitimate business purpose: a third-party payer, several unrelated payers for one transaction, proceeds sent overseas on a domestic deal, or delivery or a refund to a third party.'],
    ['DP-219', 'Payment is made with a third-party cheque or card, with precious metals or stones, or with digital payment tokens.'],
    ['DP-138', 'A third party is brought in late in the transaction with no documented commercial reason.'],
    ['DP-138', 'The payer or the recipient changes straight after questions about the source of funds or ownership.'],
  ]),
  ...flags('transaction_behaviour', 'profile', 'Suspicious transaction profiles or amounts', [
    ['DP-139', "The transaction does not fit the customer's usual profile: it is beyond their means, larger than is typical, or out of line with the known business."],
    ['DP-139', 'A series of transactions is made in different names.'],
    ['DP-219', 'The transaction takes no account of the value, size or colour of the stone, metal or product.'],
  ]),
  ...flags('transaction_behaviour', 'refunds', 'Overpayment and refund requests', [
    ['DP-140', 'The customer overpays and asks for the excess to be refunded to a third party or in cash.'],
    ['DP-140', 'A large transaction is cancelled soon after a deposit or full payment, and the refund is asked for in a different form.'],
    ['DP-140', 'Payment is made in a virtual asset and the refund is asked for by other means, to the customer or to a third party.'],
  ]),
  ...flags('transaction_behaviour', 'volume', 'Unusual transaction volume or frequency', [
    ['DP-141', 'The customer makes many transactions, especially over a short period, each small but with a significant total.'],
    ['DP-141', 'Virtual assets are used, especially where their ownership cannot easily be traced to the customer.'],
  ]),
  ...flags('transaction_behaviour', 'online', 'Suspicious online transactions', [
    ['DP-142', 'Online card payments show a suspicious pattern: one shipping address with different cards, one account with different addresses, one internet address with different cards, or smaller retries after a decline.'],
  ]),
  // 6.3 Supplier behaviour.
  ...flags('customer_behaviour', 'supplier_transparency', 'Supplier: lack of transparency or documentation and forgery', [
    ['DP-143', 'The supplier cannot give information for due diligence and record keeping.'],
    ['DP-143', 'The supplier gives forged, fraudulent or false identity documents.'],
    ['DP-143', 'Contracts, invoices or other trade documents are vague, look counterfeit, were rejected before, or are often amended.'],
    ['DP-143', 'The supplier asks that normal business records not be kept.'],
  ]),
  ...flags('customer_behaviour', 'supplier_origin', 'Supplier: secrecy, suspicious origins and products', [
    ['DP-220', "The supplier is unusually concerned with the dealer's policies against money laundering, terrorist financing or proliferation financing."],
    ['DP-220', 'The supplier tries to keep the transaction secret: it will not identify beneficial owners, asks to be paid through a money services business or other non-bank institution for no apparent reason, or is vague about the reason for the trade or the origin of the goods.'],
    ['DP-144', "The supplier's origins, or the declared country of origin of the material, appear to be fictitious."],
    ['DP-144', 'The goods come from a country with limited production or no mines at all.'],
    ['DP-145', 'Precious metals, especially gold, come directly or indirectly from a conflict-affected or high-risk area, including through neighbouring or intermediary countries that disguise the true origin.'],
    ['DP-146', 'The declared country of origin changes repeatedly across invoices, certificates or shipping documents.'],
    ['DP-146', 'Origin documents are weak or cannot be verified, including unsupported claims about the mine of origin.'],
    ['DP-146', 'Private refinery letters or assurances that cannot be verified are used in place of internationally recognised responsible sourcing documents.'],
    ['DP-221', 'Gold is sourced from or moved through countries known for weak supply chain controls, illicit gold production or conflict financing.'],
    ['DP-221', 'Shipments are often re-routed, including through transshipment hubs with no economic reason.'],
    ['DP-146', 'Recycled or secondary gold is presented as newly mined without supporting evidence.'],
    ['DP-147', 'Rough diamonds come without a valid Kimberley Process certificate: none is attached, it is or appears forged, or its validity period is unusually long.'],
  ]),
  ...flags('customer_behaviour', 'supplier_association', 'Supplier: adverse media or high-risk association', [
    ['DP-148', 'The supplier is traced to credible negative news or to crime.'],
    ['DP-148', "The supplier's owners, shareholders, authorised signatories or counterparties have been the subject of adverse news from a trusted source."],
    ['DP-148', 'The supplier appears related to a high-risk country or territory, to an entity associated with money laundering or terrorism risks, or to a person designated as a terrorist.'],
    ['DP-148', 'The supplier moves goods through a high-risk country or territory with no apparent economic reason.'],
  ]),
  ...flags('customer_behaviour', 'supplier_other', 'Supplier: other behavioural red flags', [
    ['DP-149', 'The supplier is in a hurry to complete, or will sell well below the usual value.'],
    ['DP-149', 'The supplier does not appear to understand the sector, or lacks the equipment or finances for regulated activity in it.'],
    ['DP-149', 'The supplier appears uninterested in, or uninformed about, the structure or transactions of its own business.'],
    ['DP-149', 'The supplier lacks the infrastructure, staff or financial capacity for the high trade volumes it declares.'],
  ]),
  // 6.4 Supplier transaction behaviour.
  ...flags('transaction_behaviour', 'supplier_profile', 'Supplier: inconsistent transaction profiles', [
    ['DP-150', "Transactions do not fit the supplier's usual profile: over or under-invoicing, many invoice requests, shipments insured for too much or too little, consignments out of line with the capacity of the exporter or importer, gold misclassified on customs forms, or front or shell companies."],
  ]),
  ...flags('transaction_behaviour', 'supplier_third_parties', 'Supplier: third-party involvement', [
    ['DP-151', 'Funds are paid to, or goods delivered from, a third party unrelated to the supplier with no legitimate business purpose.'],
    ['DP-151', 'Goods or funds move in a circle between related suppliers, intermediaries or counterparties with no clear economic reason.'],
  ]),
  ...flags('transaction_behaviour', 'supplier_virtual_assets', 'Supplier: virtual asset transactions', [
    ['DP-152', 'Virtual assets are used and their ownership cannot easily be traced to the dealer and the supplier.'],
    ['DP-152', 'The supplier cannot give clear documents, open to checking, for the source and origin of the virtual assets.'],
  ]),
  // 6.5 Proliferation financing.
  ...flags('customer_behaviour', 'pf_behaviour', 'Proliferation financing: inconsistent or evasive behaviour', [
    ['DP-153', 'The party is vague and resistant when more information is sought.'],
    ['DP-153', 'Relationships between companies are hidden through nominees and complex shareholding structures.'],
    ['DP-153', 'The end use, the end user or the final destination of the value is unclear.'],
  ]),
  ...flags('customer_behaviour', 'pf_mismatch', 'Proliferation financing: mismatched activity', [
    ['DP-153', "The activity does not match the entity's line of business, or the end user does not match the business profile."],
    ['DP-153', "The transaction value does not match the customer's financial profile."],
  ]),
  ...flags('geographic', 'pf_geography', 'Proliferation financing: high-risk geographies and unusual routes', [
    ['DP-153', 'The transaction involves higher-risk countries or jurisdictions.'],
    ['DP-153', 'The shipment or the transaction takes a circuitous route.'],
  ]),
  ...flags('transaction_behaviour', 'pf_documents', 'Proliferation financing: inconsistencies in information', [
    ['DP-153', 'Trade documents, financial flows, destinations, ports or addresses are inconsistent.'],
    ['DP-153', 'The declared value of the goods does not match the shipping documents.'],
  ]),
  // Responsible sourcing regulations, Step 2.2: gold refiners.
  ...flags('geographic', 'sourcing_location', 'Gold supply chain: location-based red flags', [
    ['GS-055', 'The gold comes from, or has been moved through, a conflict-affected and high-risk area or a country under international sanctions.'],
    ['GS-055', 'The gold comes from a country known to have limited reserves and expected production.'],
    ['GS-055', 'The gold comes from a country through which gold from conflict-affected and high-risk areas is known or reasonably suspected to pass.'],
    ['GS-055', 'The gold is said to be recyclable, scrap or from mixed sources and was refined in a country through which gold from such areas is known or reasonably suspected to pass.'],
    ['GS-055', 'The gold comes from or was moved through a country known for weak oversight of money laundering, corruption, bribery, informal banking and a cash-intensive economy.'],
  ]),
  ...flags('customer_behaviour', 'sourcing_supplier', 'Gold supply chain: supplier red flags', [
    ['GS-056', 'The supplier or another known upstream entity operates in a red flag location, or has a shareholding or other interest in a supplier of gold from one.'],
    ['GS-056', 'The supplier or another known upstream entity is known to have sourced gold from a red flag location in the last 12 months.'],
    ['GS-057', 'Identification and verification of the supplier gave discrepant or inconsistent information, or the supplier refused to give documents asked for.'],
    ['GS-058', 'The supplier or its beneficial owners are on a government list for money laundering, fraud or terrorism, or are listed under international sanctions.'],
    ['GS-056', 'The supplier has no policies or practices on ethics, integrity, and combating money laundering, bribery and corruption.'],
    ['GS-056', "There is no effective assessment of how the supplier's counterparties assess risk in the upstream supply chain."],
  ]),
]

/** Red flag groups that are used on a supplier file. Their slugs start with these prefixes. */
const SUPPLIER_FLAG_PREFIXES = ['dpms.flag.supplier_', 'dpms.flag.sourcing_']
const BOTH_CONTEXT_FLAG_PREFIX = 'dpms.flag.pf_'
/**
 * Factors whose row speaks of customers only. DP-108 names "non-resident
 * customers" and "customers using cash or cash equivalents as primary funding
 * instruments".
 */
const CUSTOMER_ONLY_FACTORS = new Set<string>(['dpms.non_resident', 'dpms.cash_equivalent_payment'])

/**
 * Which party context each risk factor and red flag belongs to. 'both' means
 * the rule is used on a customer file and on a supplier file. The sector
 * guidance speaks of "the counterparty or customer" for its risk factors, so
 * all of them are 'both' except the supply chain groups of the gold
 * regulations and the two factors whose row names customers only.
 */
export const AE_DPMS_RULE_CONTEXT: Record<string, DpmsPartyContext> = Object.fromEntries([
  ...riskFactors.map((factor): [string, DpmsPartyContext] => [
    factor.id,
    factor.id.startsWith('dpms.supplier.') ? 'supplier' : CUSTOMER_ONLY_FACTORS.has(factor.id) ? 'customer' : 'both',
  ]),
  ...redFlags.map((flag): [string, DpmsPartyContext] => [
    flag.id,
    SUPPLIER_FLAG_PREFIXES.some((prefix) => flag.id.startsWith(prefix))
      ? 'supplier'
      : flag.id.startsWith(BOTH_CONTEXT_FLAG_PREFIX)
        ? 'both'
        : 'customer',
  ]),
])

// ---------------------------------------------------------------------------
// Retention
// ---------------------------------------------------------------------------

// The same rule and the same reading as the real estate pack: the latest of
// the six events (open question 31). Circular 08/AML/2021 asks for the
// records of reported transactions to be kept at least five years and gives
// no start point (DP-198). The gold regulations count five years from the
// completion of a transaction or the end of the relationship with the
// supplier (GS-041). Both fit inside the general rule.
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
      source: row('DG-343'),
    },
  ],
  text: 'Keep records for at least five years from the latest of the six events.',
  source: row('ER-100'),
  supportingSources: [row('GS-041'), row('DP-198'), row('DG-343'), row('DP-028')],
  extension: {
    text: 'An authority may require a longer period for specific customers, transactions or categories.',
    source: row('DG-344'),
  },
}

// ---------------------------------------------------------------------------
// Suppliers of a gold refiner: supply chain due diligence
// ---------------------------------------------------------------------------

/** A sourced statement of the supply chain rules. */
export interface DpmsSourcedItem {
  id: string
  /** Plain-English statement of the rule, as the cited row gives it. */
  text: string
  source: RuleSource
  supportingSources?: RuleSource[]
}

/** One group of risk factors of Step 2.1, with what it holds and the pack factors that score it. */
export interface DpmsSupplierRiskFactorGroup extends DpmsSourcedItem {
  category: 'counterparty' | 'geographic' | 'transaction' | 'product' | 'delivery_channel'
  /** The factors the regulations list under the group, restated. */
  items: string[]
  /** Ids of the pack risk factors that apply when a factor of the group is present. */
  riskFactorIds: AeDpmsRiskFactorId[]
}

export interface AeDpmsSupplyChain {
  /** Who the rules are addressed to. */
  appliesTo: DpmsSourcedItem[]
  /** What to obtain and check on every supplier, before a transaction. */
  supplierChecks: DpmsSourcedItem[]
  riskFactorGroups: DpmsSupplierRiskFactorGroup[]
  /** The two groups of red flags of Step 2.2. The flags themselves are in the pack's redFlags. */
  redFlagGroups: (DpmsSourcedItem & { kind: 'location' | 'supplier'; redFlagIds: string[] })[]
  enhancedDueDiligence: {
    /** When enhanced due diligence is called for. */
    when: DpmsSourcedItem
    /** What it consists of and how often it is repeated. */
    conduct: DpmsSourcedItem[]
    /** What to gather. Only the items the regulatory map holds a row for. */
    items: DpmsSourcedItem[]
    /** What the list above leaves out. */
    note: string
  }
  /** What to do once the risk is known: continue, suspend or end. */
  riskResponses: DpmsSourcedItem[]
  /** The yearly audit by an accredited reviewer. */
  audit: DpmsSourcedItem[]
  /** The reports that follow the audit, with the periods the sources state. */
  reporting: DpmsSourcedItem[]
  records: DpmsSourcedItem[]
}

const flagIds = (slug: string): string[] =>
  redFlags.filter((flag) => flag.id.startsWith(`dpms.flag.${slug}.`)).map((flag) => flag.id)

/**
 * Supply chain due diligence for the suppliers of a gold refiner, under
 * Ministerial Decree 68 of 2024 and the Due Diligence Regulations for
 * Responsible Sourcing of Gold. Data only: the engine does not evaluate these
 * steps. A "should" in a text is a "should" in the cited row.
 */
export const AE_DPMS_SUPPLY_CHAIN: AeDpmsSupplyChain = {
  appliesTo: [
    {
      id: 'refiners_and_recyclers',
      text: 'Every business that refines gold or recycles gold products, and supply chain stakeholders operating in the UAE, commercial free zones included, must follow the due diligence policy attached to the Decree. The Decree states no amount. The Regulations define the refinery they bind as one that falls under the definition of a dealer, which carries the AED 55,000 cash rule. No source read says whether a refiner below that amount is bound (open question 45).',
      source: row('GS-001'),
      supportingSources: [row('GS-011'), row('GS-015'), row('GS-009')],
    },
    {
      id: 'other_supply_chain_entities',
      text: 'Other supply chain entities and precious metals dealers must set up management systems with their own gold supply chain policy, identify and assess supply chain risks, and design and apply a strategy to respond to them. The audit and the report are for refiners and recyclers.',
      source: row('GS-002'),
      supportingSources: [row('GS-003'), row('GS-004')],
    },
  ],
  supplierChecks: [
    {
      id: 'verify_before_transaction',
      text: 'Verify the identity of the supplier and its beneficial owner before a transaction is carried out.',
      source: row('GS-017'),
    },
    {
      id: 'each_supply',
      text: 'Due diligence should be carried out on each supply of gold, whatever earlier supplies from the same supplier showed.',
      source: row('GS-020'),
    },
    {
      id: 'immediate_counterparty_and_origin',
      text: 'Due diligence should cover the immediate counterparty in every case and reach back to the origin of the gold where any risk is found. The findings must be documented.',
      source: row('GS-028'),
    },
    {
      id: 'natural_person_details',
      text: 'For a natural person: the name as in the identity card or travel document, nationality and address, with a copy of the valid document.',
      source: row('GS-029'),
    },
    {
      id: 'legal_person_details',
      text: 'For a legal person or arrangement: name, legal form, memorandum of association or equivalent, commercial licence, country of incorporation, countries of operation, head office or principal place of business, and the names of senior managers and authorised representatives with their authorisation letters.',
      source: row('GS-031'),
    },
    {
      id: 'representative',
      text: 'Check through official documents, such as a power of attorney, that anyone acting for the supplier is authorised, and verify that person.',
      source: row('GS-032'),
    },
    {
      id: 'beneficial_owners',
      text: 'Identify and verify the entities and the ultimate beneficial owners who own 25% or more, directly or indirectly.',
      source: row('GS-037'),
      supportingSources: [row('GS-033')],
    },
    {
      id: 'pep_approval',
      text: 'Senior management approval is needed where the supplier or any beneficial owner is a politically exposed person.',
      source: row('GS-030'),
    },
    {
      id: 'artisanal_gold',
      text: 'For gold from artisanal and small-scale mining the policy should provide for more information: the local exporter, the mine location, and whether the mining is lawful or willing to become so.',
      source: row('GS-034'),
    },
    {
      id: 'cannot_complete',
      text: 'Where the checks on a supplier cannot be carried out, do not start or keep the relationship or carry out a transaction, and consider a report to the FIU.',
      source: row('GS-035'),
    },
    {
      id: 'payments',
      text: 'Payments for gold should go through official banking channels where possible. Where cash cannot be avoided, the origin of the cash should be verified and reported to the FIU where applicable.',
      source: row('GS-039'),
    },
  ],
  riskFactorGroups: [
    {
      id: 'counterparty',
      category: 'counterparty',
      text: 'Counterparty risk factors.',
      items: [
        'The identity and due diligence information of the supplier, including the origin and transport of the gold.',
        'Red flags found in the supply chain.',
        'The number of participants in the supply chain.',
        "The extent and effectiveness of the counterparty's due diligence practices, and whether it follows the OECD guidance.",
        "Whether a qualified third party has audited the counterparty's due diligence practices.",
        'How long the supplier or other counterparties have been established.',
        'A complex ownership structure, such as several layers or a trust used for anonymity.',
        'The size of the mining operations of the supplier, where it applies.',
        'Involvement of a politically exposed person or someone closely related to one.',
        'Adverse media or sanctions findings from screening the suppliers and other actors.',
      ],
      riskFactorIds: [
        'dpms.supplier.counterparty_risk',
        'dpms.complex_or_opaque_structure',
        'dpms.pep',
        'dpms.adverse_media',
        'dpms.partial_sanctions_match',
        'dpms.red_flags_recorded',
      ],
      source: row('GS-048'),
      supportingSources: [row('GS-049')],
    },
    {
      id: 'geographic',
      category: 'geographic',
      text: 'Geographic risk factors. The origin of the gold must be identified on evidence.',
      items: [
        "The regulatory environment against money laundering in the supplier's jurisdiction or in a location that is part of the supply chain.",
        'The level of conflict or human rights abuses in any location that is part of the supply chain.',
        'The level of widespread bribery and corruption.',
        'The involvement or possible involvement of a criminal organisation.',
        'How easily a location reaches markets or processing in a conflict-affected and high-risk area.',
        'How well laws against significant crime are enforced.',
        'The payment mechanism used: the formal banking system or not.',
        'Sanctions or embargoes of the UN Security Council or the UAE against the country, or against people or entities in it.',
        'Involvement of a country identified as a conflict-affected and high-risk area.',
      ],
      riskFactorIds: ['dpms.supplier.location_risk', 'dpms.goods_from_high_risk_origin', 'dpms.high_risk_jurisdiction'],
      source: row('GS-051'),
      supportingSources: [row('GS-050')],
    },
    {
      id: 'transaction',
      category: 'transaction',
      text: 'Transaction risk factors.',
      items: [
        'A transaction out of line with local or market practice.',
        'Volumes, types or concentrations of material out of line with earlier shipments from the same client.',
        'Use of excessive cash.',
        'Attempted structuring of payments to avoid government thresholds.',
        'The risks identified and how severe and likely their adverse effects are.',
        'Gold whose transport cannot reasonably be reconciled with the declared place of origin.',
        'Unexplained geographic distance in the supply chain.',
      ],
      riskFactorIds: ['dpms.supplier.transaction_risk', 'dpms.cash_payment'],
      source: row('GS-052'),
    },
    {
      id: 'product',
      category: 'product',
      text: 'Product risk factors.',
      items: [
        'The nature of the gold supplied: from artisanal or larger mining, a by-product, melted recyclable gold or unprocessed recyclable gold.',
        'The level of concentration of gold in what is supplied.',
      ],
      riskFactorIds: ['dpms.supplier.product_risk'],
      source: row('GS-053'),
    },
    {
      id: 'delivery_channel',
      category: 'delivery_channel',
      text: 'Delivery channel risk factors.',
      items: [
        'Physical delivery of gold to unrelated third parties, out of line with normal business practice.',
        'Courier and transport risks, including physical security such as sealed boxes.',
        'How reliable third-party transport companies are and what is known about them.',
      ],
      riskFactorIds: ['dpms.supplier.delivery_channel_risk'],
      source: row('GS-054'),
    },
  ],
  redFlagGroups: [
    {
      id: 'red_flag_locations',
      kind: 'location',
      text: 'Location-based red flags: where the gold comes from or passes through.',
      redFlagIds: flagIds('sourcing_location'),
      source: row('GS-055'),
    },
    {
      id: 'red_flag_suppliers',
      kind: 'supplier',
      text: 'Supplier red flags: where the supplier operates or sources, what its checks showed, and whether it is listed.',
      redFlagIds: flagIds('sourcing_supplier'),
      source: row('GS-056'),
      supportingSources: [row('GS-057'), row('GS-058'), row('GS-102')],
    },
  ],
  enhancedDueDiligence: {
    when: {
      id: 'edd_when',
      text: 'Where high-risk elements, red flags or unknown information are found in the supply chain, enhanced due diligence should be carried out before engaging with the supplier.',
      source: row('GS-059'),
    },
    conduct: [
      {
        id: 'edd_what_and_how_often',
        text: 'Enhanced due diligence consists of site visits, desk-based reviews and reviews of sample transactions. For a high-risk relationship it should be done when the relationship starts and then on an ongoing basis, at least on a "bi-annual" basis. The source does not define that term.',
        source: row('GS-060'),
      },
      {
        id: 'edd_site_visits',
        text: 'Site visits to suppliers should be made alone or with a joint assessment team, using competent and independent assessors, to substantiate the documented information. The refiner stays responsible.',
        source: row('GS-061'),
      },
    ],
    items: [
      {
        id: 'edd_ownership',
        text: 'Identify and verify the ownership of each entity in the supply chain, direct or indirect, at 25% and above, and its connected parties: the board and senior management.',
        source: row('GS-062'),
      },
      {
        id: 'edd_independent_verification',
        text: 'Verify the identity of the entities from reliable, independent documents, data or information, such as a business register extract or a certificate of incorporation, and verify sample documents of the transactions the supplier carried out.',
        source: row('GS-064'),
      },
      {
        id: 'edd_government_or_armed_group_links',
        text: 'Identify any link with the government, political parties, the military, criminal networks or non-state armed groups, through screening or public information.',
        source: row('GS-100'),
      },
      {
        id: 'edd_screening',
        text: 'Screen the name of the entity, its owners down to the ultimate beneficial owners and its connected parties against government watch lists for sanctions listings or adverse media. At least the UN sanctions lists and the UAE local terrorist list should be used.',
        source: row('GS-063'),
      },
      {
        id: 'edd_supply_chain_actors',
        text: 'Obtain identity and due diligence information on the gold exporter and every actor in the supply chain, including international gold traders and the third parties that handle the gold or provide security.',
        source: row('GS-099'),
      },
    ],
    note: 'Step 2.3.3 of the Regulations lists further items to gather, such as the mines of origin, the transport routes, the methods of processing, mine capacity against production, and payments to governments and security forces. The regulatory map holds no row for them, so they are not listed here. Read the section itself.',
  },
  riskResponses: [
    {
      id: 'continue_with_improvement_plan',
      text: 'A relationship may start or continue where the supplier manages the risks to a reasonable extent, under an improvement plan approved by senior management and the compliance officer. Significant improvement should be sought within 6 months of adopting the plan. After failed attempts the relationship should be suspended or ended.',
      source: row('GS-065'),
    },
    {
      id: 'suspend',
      text: 'Where enhanced due diligence finds a founded suspicion of money laundering, terrorist financing, human rights abuses, environmental damage, support to illegitimate armed groups or a false statement of origin, engagement should be suspended until the risk is adequately dealt with.',
      source: row('GS-066'),
    },
    {
      id: 'terminate_and_report',
      text: 'On finding instances of money laundering, terrorist financing, human rights abuse or support to armed conflict, the relationship with the supplier should be ended at once and an appropriate report made to the FIU. An officer decides on the report.',
      source: row('GS-067'),
    },
    {
      id: 'disengage',
      text: 'The risk control plan provides for disengaging from a supplier for at least 3 months where it fails to comply with the controls within 6 months, or entirely where the controls are not feasible.',
      source: row('GS-069'),
      supportingSources: [row('GS-068')],
    },
    {
      id: 'report_to_board',
      text: 'The supply chain risks found and the risk control plan should be reported to the board and senior management at least every 3 months, including the counterparties identified as high risk.',
      source: row('GS-071'),
    },
  ],
  audit: [
    {
      id: 'appoint_auditor',
      text: 'A business that refines gold or recycles gold products must appoint an independent third-party auditor for gold supply chain due diligence.',
      source: row('GS-003'),
    },
    {
      id: 'annual_audit_by_accredited_reviewer',
      text: "Compliance with the Regulations is subject to a yearly independent third-party audit by an accredited reviewer under the Review Protocol, at the refiner's own cost.",
      source: row('GS-072'),
      supportingSources: [row('GS-005')],
    },
    {
      id: 'reviewer_approved_by_ministry',
      text: 'The review must be carried out by a reviewer approved by the Ministry. The Ministry publishes a list of reviewers.',
      source: row('GS-078'),
    },
    {
      id: 'reviewer_independent',
      text: 'The reviewer must be independent of the refiner, its subsidiaries, licensees, contractors and suppliers, with no conflict of interest, and should not have given it compliance consultancy in the past 12 months.',
      source: row('GS-074'),
    },
    {
      id: 'audit_scope',
      text: 'The audit should cover the policy and procedures, the processes and systems, the supply chain risk assessment and its mitigation, supplier engagement, and chain of custody and other traceability information.',
      source: row('GS-073'),
      supportingSources: [row('GS-075')],
    },
    {
      id: 'accurate_information',
      text: 'The refiner is responsible for giving the reviewer accurate and complete information.',
      source: row('GS-080'),
    },
    {
      id: 'reports_may_go_to_ministry',
      text: "The refiner must make sure the reviewer's terms of engagement let the reviewer send copies of the review reports straight to the Ministry.",
      source: row('GS-085'),
    },
    {
      id: 'ratings',
      text: 'The reviewer concludes with one of four ratings: fully compliant, compliant with low risk deviations, not compliant with medium risk deviations, or not compliant with high risk deviations.',
      source: row('GS-082'),
    },
    {
      id: 'follow_up_review',
      text: 'A rating of high risk deviations calls for a follow-up review within 90 days of the issue of the review reports. The refiner must confirm to the Ministry that a reviewer is engaged and has started within that period.',
      source: row('GS-090'),
    },
  ],
  reporting: [
    {
      id: 'due_diligence_report',
      text: 'A business that refines gold or recycles gold products must submit a report on due diligence in the gold supply chain. The Decree gives no period or recipient.',
      source: row('GS-004'),
    },
    {
      id: 'annual_submission',
      text: 'The audit reports should be submitted to the Ministry every year.',
      source: row('GS-076'),
    },
    {
      id: 'three_review_reports',
      text: "The review reports are three documents: the comprehensive management report, the refiner's compliance report and the reviewer's assurance report. The reviewer submits them every year to the refiner and to the Ministry.",
      source: row('GS-084'),
      supportingSources: [row('GS-087')],
    },
    {
      id: 'ninety_calendar_days',
      text: 'Within 90 calendar days of the end of the review period, the reviewer is expected to finish the on-site review and give copies of the review reports to the Ministry and to the refiner.',
      source: row('GS-083'),
    },
  ],
  records: [
    {
      id: 'inventory',
      text: 'Keep an inventory of supply chain due diligence documents, open to the refiner and the regulator in good time: the form and description of the gold, proof of origin, weight and assay, supplier checks with beneficial owners, reference numbers, dates, shipping documents and payment details.',
      source: row('GS-036'),
      supportingSources: [row('GS-038')],
    },
    {
      id: 'five_years',
      text: 'All supply chain due diligence records should be kept for not less than five years from the completion of a transaction or the end of the relationship with the supplier.',
      source: row('GS-041'),
      supportingSources: [row('GS-042')],
    },
  ],
}

/**
 * Circular MOEAML 02/2023: the notice to customers. The circular asks dealers
 * to display it. The notice itself is not in the file read, so no wording is
 * shipped (open question 46).
 */
export const AE_DPMS_DATA_DISCLOSURE_NOTICE: DpmsSourcedItem = {
  id: 'data_disclosure_notice',
  text: 'Display the notice the Ministry prepared about customers disclosing their data, in the premises and where customers can see it.',
  source: row('DP-200'),
  supportingSources: [row('DP-201')],
}

/** Every sourced statement held outside the pack's own lists, flattened. Used by tests and by the source drawer. */
export function listAeDpmsExtraSources(): { id: string; source: RuleSource }[] {
  const out: { id: string; source: RuleSource }[] = []
  const add = (prefix: string, item: DpmsSourcedItem): void => {
    out.push({ id: `${prefix}.${item.id}`, source: item.source })
    for (const [index, source] of (item.supportingSources ?? []).entries()) {
      out.push({ id: `${prefix}.${item.id}.supporting.${index + 1}`, source })
    }
  }
  const chain = AE_DPMS_SUPPLY_CHAIN
  for (const item of chain.appliesTo) add('supply_chain.applies_to', item)
  for (const item of chain.supplierChecks) add('supply_chain.supplier_check', item)
  for (const item of chain.riskFactorGroups) add('supply_chain.risk_factor_group', item)
  for (const item of chain.redFlagGroups) add('supply_chain.red_flag_group', item)
  add('supply_chain.edd', chain.enhancedDueDiligence.when)
  for (const item of chain.enhancedDueDiligence.conduct) add('supply_chain.edd', item)
  for (const item of chain.enhancedDueDiligence.items) add('supply_chain.edd_item', item)
  for (const item of chain.riskResponses) add('supply_chain.risk_response', item)
  for (const item of chain.audit) add('supply_chain.audit', item)
  for (const item of chain.reporting) add('supply_chain.reporting', item)
  for (const item of chain.records) add('supply_chain.records', item)
  add('notice', AE_DPMS_DATA_DISCLOSURE_NOTICE)
  out.push({ id: 'risk_methodology.approval', source: AE_DPMS_RISK_METHODOLOGY_APPROVAL_SOURCE })
  out.push({ id: 'risk_methodology.sector', source: AE_DPMS_RISK_METHODOLOGY_SECTOR_SOURCE })
  return out
}

// ---------------------------------------------------------------------------
// Gaps
// ---------------------------------------------------------------------------

const ALL_REPORTS = ['DPMSR', 'STR', 'SAR', 'HRC', 'HRCA', 'CNMR', 'PNMR', 'AIF', 'AIFT', 'RFI', 'RFIT']
const DPMSR_RULES = ['DPMSR', 'dpmsr.individual_cash', 'dpmsr.entity_cash_or_wire']
/** The id listAeDpmsExtraSources() gives the statement of who must follow the gold sourcing rules. */
const REFINER_APPLIES_TO = 'supply_chain.applies_to.refiners_and_recyclers'

const gaps: PackGap[] = [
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
    affects: ['DPMSR', 'STR', 'SAR', 'HRC', 'HRCA', 'CNMR', 'PNMR'],
  },
  {
    openQuestion: 10,
    text: 'The fields each goAML form requires are not in the sources read. Report types carry no fields. For the dealer report the sources name only the identity documents, the trade licence, and records of the value, the payment method, the parties and the dates.',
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
    affects: ['hrc.high_risk_country', 'dpms.high_risk_jurisdiction', 'dpms.payment_high_risk_country', 'HRC', 'HRCA'],
  },
  {
    openQuestion: 13,
    text: 'The circular tells businesses to take the lists from the latest FATF publications and names no address or format. They reach the engine through the same supplied country list.',
    affects: ['dpms.high_risk_jurisdiction', 'dpms.payment_high_risk_country'],
  },
  {
    openQuestion: 14,
    text: 'Whether the console tracks FIU requests (AIF, AIFT, RFI, RFIT) awaits a decision. The report types exist with no trigger, and no source read gives a reply deadline.',
    affects: ['AIF', 'AIFT', 'RFI', 'RFIT'],
  },
  {
    openQuestion: 27,
    text: 'The sources do not define "working days" or "business days" or name a holiday calendar. The engine counts Monday to Friday unless told otherwise, and knows only the holidays it is given.',
    affects: ['HRC', 'HRCA', 'proceed.high_risk_country_hold', 'tfs.partial_match_report', 'tfs.confirmed_match_report'],
  },
  {
    openQuestion: 28,
    text: 'No source read says what makes a transaction "related to" a high-risk country. The Executive Regulations speak of a person "from" a listed country. The engine counts a payment from a listed country, and a party who lives in, is a national of, or is registered in one. Where the only link is a party, the officer should confirm. The origin of the goods does not reach the engine as a country: a person records it.',
    affects: ['hrc.high_risk_country', 'dpms.goods_from_high_risk_origin'],
  },
  {
    openQuestion: 29,
    text: 'The sources disagree on when a confirmed match is reported: at once, within two business days, or within five business days of the freeze or the rejection. The engine says at once and shows the other periods. The Executive Office guidance has not been read.',
    affects: ['tfs.confirmed_match_report', 'CNMR'],
  },
  {
    openQuestion: 30,
    text: 'The Executive Regulations count a person who held a prominent function in the past as a politically exposed person, with no time limit. The Guidelines say full enhanced checks are not automatic for former ones. The pack follows the Guidelines for a person recorded as former. Record a former foreign office holder as foreign unless the officer decides otherwise.',
    affects: ['source_of_wealth', 'dpms.pep', 'dpms.pep_domestic_or_former'],
  },
  {
    openQuestion: 31,
    text: 'The Executive Regulations and the Guidelines list different events that start the five years, the dealer circular gives no start point, and the gold regulations count from the transaction or the end of the supplier relationship. The pack takes the latest of all six events, which never shortens the period.',
    affects: ['ae.dpms.retention'],
  },
  {
    openQuestion: 32,
    text: 'Cabinet Resolution 74 of 2020, the circulars of 2021 to 2023, Ministerial Decree 68 of 2024 and the gold regulations were issued under the earlier law. The 2025 law keeps them in force so far as they do not conflict with it. No source read says whether any has been replaced. The 2026 guidance restates the three cases of the dealer report.',
    affects: [...DPMSR_RULES, 'CNMR', 'PNMR', 'tfs.confirmed_match_report', 'tfs.partial_match_report', REFINER_APPLIES_TO],
  },
  {
    openQuestion: 34,
    text: 'The Executive Regulations require the supervisor to approve the compliance officer before the appointment. Only the Guidelines say the approval is written.',
    affects: ['ae.dpms.compliance_officer'],
  },
  {
    openQuestion: 40,
    text: 'No source read gives a deadline for the dealer report: not the circular, not the guidance. The guidance speaks of "predefined parameters and timelines" and does not state them. Deadline not confirmed.',
    affects: DPMSR_RULES,
  },
  {
    openQuestion: 41,
    text: 'The circular does not say whether instalments or other linked payments are added up for the dealer report, whether cash equivalents count, or which rate turns a foreign currency into dirhams. The engine adds up every counted payment on the same deal, with no time window, and nothing across deals or across associated customers. It cannot see a cash equivalent such as a cashier\'s cheque or a trade-in: a person records it, and the officer checks the report by hand.',
    affects: [...DPMSR_RULES, 'dpms.cash_equivalent_payment'],
  },
  {
    openQuestion: 42,
    text: 'The Executive Regulations bring a dealer under the rules for a cash transaction, or linked transactions, of AED 55,000 or more. The guidance words the same rule without the word cash and counts cash equivalents. The pack keeps the wording of the Executive Regulations as the scope rule and uses no amount as an exemption: every party is verified and screened whatever the value.',
    affects: ['scope.dealers_precious_metals_stones', 'identity', 'screening'],
  },
  {
    openQuestion: 43,
    text: 'The circular names resident individuals, non-resident individuals, and entities or companies. No source read says whether a legal arrangement is an entity, how residence is tested, or which party counts when a third party pays. The pack has one trigger for individuals and one for companies and legal arrangements. The engine takes the parties passed with the deal as the counterparties and does not test residence.',
    affects: DPMSR_RULES,
  },
  {
    openQuestion: 44,
    text: 'The sector guidance says the source of funds should be corroborated in line with the risk, for ongoing relationships and for high-risk one-off transactions. The Executive Regulations ask for it where necessary and as an enhanced measure. No source read asks for it on every party. Until the question is answered, identlayer asks for it on every party: that is a product choice, not a rule of the sources.',
    affects: ['source_of_funds'],
  },
  {
    openQuestion: 45,
    text: 'The supply chain rules for gold are held as data for gold refiners and recyclers and the engine does not evaluate their steps. They are not a scope rule of the pack: the Executive Regulations bring a dealer into scope only by the AED 55,000 cash rule, and the Regulations define the refinery they bind as one that falls under the definition of a dealer. No source read says whether a refiner below that amount is bound, or how far a dealer that is not a refiner must follow the rules. No source read lists the conflict-affected and high-risk areas or defines "bi-annual", and the list of accredited reviewers has not been read. No area list and no reviewer list is shipped, and no date is computed for the audit, the reports or the repeat of enhanced due diligence.',
    affects: [
      REFINER_APPLIES_TO,
      'dpms.supplier.counterparty_risk',
      'dpms.supplier.location_risk',
      'dpms.supplier.transaction_risk',
      'dpms.supplier.product_risk',
      'dpms.supplier.delivery_channel_risk',
      'dpms.goods_from_high_risk_origin',
    ],
  },
  {
    openQuestion: 46,
    text: 'Circular MOEAML 02/2023 asks dealers to display a notice to customers about disclosing their data. The notice was not in the file read, so no wording is shipped.',
    affects: ['data_disclosure_notice'],
  },
]

// ---------------------------------------------------------------------------
// The pack
// ---------------------------------------------------------------------------

/** Dealers in precious metals and stones, and the suppliers of gold refiners. */
export const aeDpms: SectorPack = {
  id: 'ae.dpms',
  status: 'built',
  jurisdiction: 'AE',
  supervisor: {
    name: 'Ministry of Economy and Tourism',
    shortName: 'MoET',
    scope: 'Mainland and commercial free zones only. Firms in the DIFC and ADGM have other supervisors and need a different pack.',
    // Only the guidance names the Ministry as the supervisor of this sector
    // with the limit of its remit.
    source: row('DG-001'),
  },
  scope,
  complianceOfficer,
  version: '0.1.0',
  effectiveDate: '2026-12-09',
  colourToken: 'saffron',
  sources: [
    GUIDANCE_DOCUMENTS['decree-law-10-2025'],
    GUIDANCE_DOCUMENTS['cabinet-resolution-134-2025'],
    GUIDANCE_DOCUMENTS['cabinet-resolution-74-2020'],
    GUIDANCE_DOCUMENTS['decree-68-2024'],
    GUIDANCE_DOCUMENTS['gold-sourcing'],
    GUIDANCE_DOCUMENTS['circular-05-2021'],
    GUIDANCE_DOCUMENTS['circular-02-2022'],
    GUIDANCE_DOCUMENTS['circular-07-2025'],
    GUIDANCE_DOCUMENTS['circular-08-2021'],
    GUIDANCE_DOCUMENTS['circular-02-2023'],
    GUIDANCE_DOCUMENTS['dnfbp-guidelines'],
    GUIDANCE_DOCUMENTS['str-sar-guidance'],
    GUIDANCE_DOCUMENTS['dpms-supplemental'],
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
  retention,
  gaps,
}
