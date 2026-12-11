// ae.csp: trust and company service providers supervised by the Ministry of
// Economy and Tourism (mainland and commercial free zones only).
//
// Built the same way as ae-real-estate.ts. Every rule cites a row of
// docs/regulatory/requirements.json through row(). Where the law, the
// Executive Regulations, a cabinet resolution or a circular states a rule,
// that row is the rule's `source` and the guidance rows that restate it are
// `supportingSources`. Rules only the guidance states cite the guidance. Texts
// are plain-English restatements of the cited row. Where the sources are
// silent or disagree the pack says so in `gaps` and does not fill the hole.
//
// What is particular to this sector:
// - A provider falls under the rules for five services, listed in Article
//   3(5) of the Executive Regulations. No amount applies to any of them.
// - The sources name no sector report and no AED threshold for this sector,
//   so the pack has none. Its reports are the ones every DNFBP files.
// - Nominee and trust arrangements have their own required checks.
// - The controls the guidance sets per service are in AE_CSP_SERVICE_CONTROLS.
//   The pack types have no place for them and the engine does not evaluate
//   them (open question 38).
//
// After citing a new row id here, run
// node scripts/regulatory/sync-pack-rows.mjs to copy the row into
// rows/ae-csp.rows.ts. Never type a quote by hand.

import { AE_MANDATORY_SCREENING_LISTS, BENEFICIAL_OWNER_THRESHOLD_PERCENT } from './ae-real-estate'
import { GUIDANCE_DOCUMENTS } from './guidance-rows'
import { row } from './rows/ae-csp.rows'
import type {
  ComplianceOfficerRule,
  PackGap,
  ProceedRule,
  RedFlag,
  RedFlagCategory,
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

// ---------------------------------------------------------------------------
// Scope and compliance officer
// ---------------------------------------------------------------------------

/** The five services of Article 3(5) of the Executive Regulations, in the order the article lists them. */
export const AE_CSP_SERVICE_IDS = [
  'formation_agent',
  'director_secretary_partner',
  'registered_office_or_address',
  'trustee',
  'nominee_shareholder',
] as const

export type AeCspServiceId = (typeof AE_CSP_SERVICE_IDS)[number]

// The activity texts follow Article 3(5)(a) to (e) of the Executive
// Regulations. The sector guidance lists the same five in other words
// ("nominal shareholder", "direct Trust"): rows TC-003 to TC-007.
const scope: ScopeRule[] = [
  {
    id: 'scope.company_and_trust_services',
    text: "A company or trust service provider falls under the rules when it carries out a transaction for a customer, or on a customer's behalf, in one of five services. No amount applies. Other work it does is not named.",
    activities: [
      {
        id: 'formation_agent',
        text: 'Acting as an agent in the incorporation or establishment of legal persons.',
      },
      {
        id: 'director_secretary_partner',
        text: 'Acting, or arranging for another person to act, as a director or secretary of a company, or as a partner or in a similar position in another legal person.',
      },
      {
        id: 'registered_office_or_address',
        text: 'Providing a registered office, business address, place of residence, correspondence address or administrative address for a company, any legal person or a legal arrangement.',
      },
      {
        id: 'trustee',
        text: 'Acting, or arranging for another person to act, as a trustee of an express trust, or performing an equivalent function for another form of legal arrangement.',
      },
      {
        id: 'nominee_shareholder',
        text: 'Acting, or arranging for another person to act, as a nominee shareholder for another person.',
      },
    ],
    thresholdAed: null,
    thresholdBasis: null,
    source: row('ER-019'),
    supportingSources: [row('TC-002'), row('TC-003'), row('TC-004'), row('TC-005'), row('TC-006'), row('TC-007'), row('TC-009')],
  },
]

const complianceOfficer: ComplianceOfficerRule = {
  text: 'Appoint a compliance officer at management level, who decides independently and has suitable competence and experience. The supervisor must approve the appointment before it is made.',
  level: 'management',
  supervisorApproval: 'prior',
  // The Executive Regulations say "prior approval". Only the Guidelines say
  // "prior written approval".
  approvalInWritingPerPrimarySource: false,
  note: 'The Executive Regulations require prior approval. The Guidelines ask for prior written approval. Ask for the approval in writing: it meets both (open question 34). The sector guidance asks for a qualified and independent compliance officer.',
  source: row('ER-087'),
  supportingSources: [row('ER-093'), row('DG-083'), row('TC-025')],
}

// ---------------------------------------------------------------------------
// Required checks
// ---------------------------------------------------------------------------

const identityCheck: RequiredCheck = {
  id: 'identity',
  appliesWhen: 'always',
  // The Executive Regulations say "before or during" the set-up of a
  // relationship. Only the sector guidance says before it (TC-020).
  text: 'Verify the identity of the customer before or while the relationship is set up, and before any transaction for a customer with no relationship. The sector guidance asks for the checks before the relationship starts.',
  spec: { kind: 'identity_verification' },
  source: row('FL-051'),
  supportingSources: [row('ER-046'), row('ER-038'), row('TC-020')],
}

const representativeCheck: RequiredCheck = {
  id: 'representatives',
  appliesWhen: 'always',
  text: 'Identify anyone acting on behalf of the customer, verify their identity and check that they are authorised to act.',
  spec: { kind: 'representative_verification' },
  source: row('ER-051'),
  supportingSources: [row('DG-192')],
}

const screeningCheck: RequiredCheck = {
  id: 'screening',
  appliesWhen: 'always',
  text: 'Screen the customer, its beneficial owners and other related parties against the UAE terrorist lists and the UN Security Council consolidated list, before the relationship starts or any transaction goes ahead, and again whenever a list changes.',
  spec: { kind: 'sanctions_screening', requiredLists: AE_MANDATORY_SCREENING_LISTS },
  source: row('TF-015'),
  supportingSources: [row('TF-016'), row('TF-017'), row('TC-029'), row('TC-072')],
}

const sourceOfFundsCheck: RequiredCheck = {
  id: 'source_of_funds',
  appliesWhen: 'always',
  text: 'Verify the source of funds. For a trust, foundation or similar arrangement, establish and record the source of the assets placed in it.',
  spec: { kind: 'source_of_funds' },
  // Only the sector guidance lists this among the checks on every customer.
  // The Executive Regulations ask for the source of funds "where necessary"
  // and as an enhanced measure. The pack keeps the stricter guidance rule,
  // so the guidance row stays the source (open question 36).
  source: row('TC-021'),
  supportingSources: [row('TC-083'), row('TC-046')],
}

const sourceOfWealthCheck: RequiredCheck = {
  id: 'source_of_wealth',
  appliesWhen: 'high_risk_or_pep',
  text: 'Verify the source of wealth for a high-risk customer, and for a politically exposed person. For a domestic or former politically exposed person this applies once the officer has assessed the relationship as high risk.',
  // Same reading as the real estate pack: fixed for a foreign politically
  // exposed person, conditional on high risk for domestic ones, and the
  // Guidelines followed where they are stricter or the only source (open
  // questions 30 and 37).
  spec: {
    kind: 'source_of_wealth',
    pepCategories: ['foreign', 'international_organisation', 'family_or_close_associate', 'unspecified'],
  },
  source: row('ER-067'),
  supportingSources: [row('ER-069'), row('ER-029'), row('DG-226'), row('DG-228'), row('TC-021')],
}

const beneficialOwnershipCheck: RequiredCheck = {
  id: 'beneficial_owners',
  appliesWhen: 'always',
  text: 'Trace ownership through every layer to the people who hold 25% or more of the shares or voting rights, or who control the customer by other means, and verify each of them. The sector guidance says gaps and inconsistencies should be resolved before an entity is set up.',
  spec: {
    kind: 'beneficial_ownership',
    thresholdPercent: BENEFICIAL_OWNER_THRESHOLD_PERCENT,
    bases: ['shares', 'voting_rights', 'other_control'],
  },
  // The Executive Regulations set 25% or more of an ownership interest or
  // shares, then control by other means. Voting rights and every layer come
  // from the guidance.
  source: row('ER-055'),
  supportingSources: [row('ER-056'), row('ER-054'), row('DG-202'), row('TC-079'), row('TC-036')],
}

const seniorManagingOfficialCheck: RequiredCheck = {
  id: 'senior_managing_official',
  appliesWhen: 'always',
  text: 'Where nobody meets the ownership or control threshold, identify and verify the senior managing official.',
  spec: { kind: 'senior_managing_official' },
  source: row('ER-057'),
  supportingSources: [row('DG-203'), row('TC-082')],
}

// The check for nominee arrangements. The engine verifies the two
// identities. The agreement and the limits of the nominee's authority are
// documents the engine has no record of: the officer confirms them (open
// question 38).
const nomineeCheck: RequiredCheck = {
  id: 'nominees',
  appliesWhen: 'always',
  text: 'Where a nominee holds shares or a directorship, identify and verify both the nominee and the owner behind them. Obtain the documents of the arrangement, and assess what it is for and whether it is legitimate. A provider that supplies or arranges the nominee must also record the agreement between the two and the limits of what the nominee may do.',
  spec: { kind: 'nominee_disclosure' },
  // Stated as a duty on the provider only in the guidance. The Executive
  // Regulations define the nominee and put the duty to disclose on the
  // nominee itself (see AE_CSP_SERVICE_CONTROLS). The check runs on every
  // customer with a nominee in its structure, so its source is the Guidelines
  // row on such customers. The sector rows speak to a provider that supplies
  // or arranges the nominee, and stand behind it.
  source: row('DG-199'),
  supportingSources: [row('TC-039'), row('TC-040')],
}

// The check for trusts, foundations and similar arrangements. The engine
// verifies the parties. The purpose, the deed and the way control works are
// for the officer to confirm (open question 38).
const arrangementPartiesCheck: RequiredCheck = {
  id: 'arrangement_parties',
  appliesWhen: 'always',
  text: 'For a trust, foundation or similar arrangement, identify and verify the trustee, the settlor, any protector, the beneficiaries or classes of beneficiaries, and anyone else who exercises control. Record the purpose of the arrangement and how control is exercised.',
  spec: {
    kind: 'arrangement_parties',
    requiredRoles: ['trustee', 'settlor', 'beneficiary'],
    verifiedIfRecorded: ['protector'],
  },
  source: row('ER-058'),
  supportingSources: [row('ER-132'), row('ER-059'), row('TC-045'), row('TC-046'), row('DG-204')],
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

// No sector report: the sources read name none for this sector. These are
// the reports every DNFBP the Ministry supervises may have to file.
const reportTypes: ReportTypeDef[] = [
  {
    code: 'STR',
    name: 'Suspicious Transaction Report',
    description: 'Filed when the officer suspects a transaction or funds. Only an officer can raise it.',
    raisedBy: 'officer_decision',
    fields: null,
    holdAfterReporting: null,
    platform: GOAML_FOR_SUSPICION,
    source: row('FL-044'),
    supportingSources: [row('ER-071'), row('DG-312'), row('TC-094')],
  },
  {
    code: 'SAR',
    name: 'Suspicious Activity Report',
    description: 'Filed when the officer suspects an activity or an attempted transaction, such as the set-up or restructuring of an entity. Only an officer can raise it. The law names only the Suspicious Transaction Report: this report type comes from the guidance.',
    raisedBy: 'officer_decision',
    fields: null,
    holdAfterReporting: null,
    platform: GOAML_PER_GUIDANCE,
    source: row('DG-313'),
    supportingSources: [row('TC-094'), row('TC-097')],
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
    text: 'The officer has recorded a suspicion about a transaction or funds. File without delay, whatever the value, and whether the transaction was completed, attempted or dropped.',
    source: row('FL-044'),
    supportingSources: [row('ER-071'), row('DG-312'), row('DG-308'), row('TC-023'), row('TC-093'), row('TC-095')],
    openQuestions: [11],
  },
  {
    id: 'suspicion.sar',
    reportType: 'SAR',
    raisedBy: 'officer_decision',
    condition: { kind: 'officer_flagged_suspicion' },
    deadline: { kind: 'without_delay' },
    deadlineSource: row('DG-308'),
    text: 'The officer has recorded a suspicion about an activity or an attempted transaction, including where the provider declined to start or continue a relationship. File without delay.',
    source: row('DG-313'),
    supportingSources: [row('TC-023'), row('TC-095'), row('TC-097')],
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
    supportingSources: [row('TF-020'), row('TF-079'), row('TF-043'), row('SR-068'), row('TC-029')],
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
// Sanctions and proceed rules
// ---------------------------------------------------------------------------

// The same steps as for every DNFBP the Ministry supervises, in the order
// the sources give them. Cabinet Resolution 74 of 2020 speaks of "any match".
// Circular 5 of 2021 tells a confirmed match (freeze) from a possible one
// (suspend).
const sanctionsRules: SanctionsRule[] = [
  {
    id: 'tfs.freeze_without_delay',
    onDecision: 'confirmed',
    action: 'freeze_without_delay',
    text: 'On a confirmed match, freeze the funds or assets without delay and without telling the person. The Resolution defines without delay as at once and in any case within 24 hours of the listing decision.',
    withinHours: 24,
    source: row('TF-018'),
    supportingSources: [row('TF-001'), row('TF-042'), row('SR-068'), row('DG-259'), row('TC-029')],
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
    supportingSources: [row('DG-147'), row('TC-068')],
  },
  {
    id: 'proceed.cdd_incomplete',
    kind: 'cdd_incomplete',
    text: 'Customer checks are not complete. Identity must be verified before or while a relationship is set up, and before any transaction for a customer with no relationship. The sector guidance asks for the checks before either.',
    absolute: false,
    visibility: 'all',
    // Shown outside the officer view with its source, so the row on timing
    // is the one shown. The outright prohibition mentions a suspicious
    // transaction report and stays a supporting source.
    source: row('ER-038'),
    supportingSources: [row('ER-062'), row('TC-020')],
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
    supportingSources: [row('TC-029')],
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
 * Default weights for the ae.csp risk factors.
 *
 * These numbers are identlayer defaults. The guidance lists risk factors and
 * gives no weights. A provider's senior management must formally approve its
 * own customer risk methodology before relying on it (DG-175: "The methodology
 * must be formally approved by senior management and communicated across all
 * relevant departments within the organisation."). Treat these as a starting
 * point for that approval, not as figures from the regulator.
 */
export const AE_CSP_DEFAULT_WEIGHTS = {
  'csp.financial_profile_mismatch': 30,
  'csp.complex_or_layered_structure': 25,
  'csp.nominee_arrangement': 25,
  'csp.control_through_third_party': 20,
  'csp.pep': 40,
  'csp.pep_domestic_or_former': 30,
  'csp.high_risk_jurisdiction': 40,
  'csp.foreign_legal_person': 15,
  'csp.non_resident': 10,
  'csp.unexplained_urgency': 15,
  'csp.funds_not_traceable': 25,
  'csp.third_party_payer': 20,
  'csp.virtual_asset': 20,
  'csp.footprint_does_not_fit': 20,
  'csp.payment_high_risk_country': 40,
  'csp.non_face_to_face': 10,
  'csp.introduced_by_intermediary': 15,
  'csp.partial_sanctions_match': 30,
  'csp.red_flags_recorded': 25,
  'csp.suspicion_reported': 60,
} as const

export type AeCspRiskFactorId = keyof typeof AE_CSP_DEFAULT_WEIGHTS

/** The row that requires senior management to approve the risk methodology. */
export const AE_CSP_RISK_METHODOLOGY_APPROVAL_SOURCE: RuleSource = row('DG-175')

const W = AE_CSP_DEFAULT_WEIGHTS

const riskFactors: RiskFactor[] = [
  // Customer factors (sector guidance, section on the nature and type of customers).
  {
    id: 'csp.financial_profile_mismatch',
    category: 'customer',
    weight: W['csp.financial_profile_mismatch'],
    reason: 'What is known of the customer does not fit the scale of the transaction or of the structure.',
    condition: { kind: 'observation', code: 'financial_profile_mismatch' },
    visibility: 'all',
    source: row('TC-084'),
  },
  {
    id: 'csp.complex_or_layered_structure',
    category: 'customer',
    weight: W['csp.complex_or_layered_structure'],
    reason: 'Ownership or control is hard to identify, or the structure is more complex than its stated purpose needs, such as layered vehicles or an offshore or opaque structure.',
    condition: {
      kind: 'any_of',
      conditions: [
        { kind: 'ownership_layers_at_least', layers: 2 },
        { kind: 'observation', code: 'offshore_or_opaque_structure' },
      ],
    },
    visibility: 'all',
    source: row('TC-215'),
  },
  {
    id: 'csp.nominee_arrangement',
    category: 'customer',
    weight: W['csp.nominee_arrangement'],
    reason: 'A nominee shareholder or director is part of the structure, which can hide the owner behind it.',
    condition: { kind: 'nominee_in_ownership' },
    visibility: 'all',
    source: row('TC-215'),
  },
  {
    id: 'csp.control_through_third_party',
    category: 'customer',
    weight: W['csp.control_through_third_party'],
    reason: 'Someone other than the customer gives the instructions or exercises control, for example under a power of attorney.',
    condition: { kind: 'observation', code: 'acts_through_third_party' },
    visibility: 'all',
    source: row('TC-182'),
  },
  {
    id: 'csp.pep',
    category: 'customer',
    weight: W['csp.pep'],
    reason: 'A politically exposed person is involved, as the customer, an owner or a controller.',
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
    source: row('TC-061'),
  },
  {
    id: 'csp.pep_domestic_or_former',
    category: 'customer',
    weight: W['csp.pep_domestic_or_former'],
    reason: 'A domestic or former politically exposed person is involved. Full enhanced checks are not automatic, but the officer must assess whether the relationship is high risk.',
    // The sector guidance makes no exception for domestic or former office
    // holders. The Executive Regulations and the Guidelines do, and the law
    // and regulations prevail over the guidance (open questions 30 and 37).
    condition: { kind: 'pep', categories: ['domestic', 'former'] },
    visibility: 'all',
    source: row('DG-228'),
  },
  {
    id: 'csp.high_risk_jurisdiction',
    category: 'geographic',
    weight: W['csp.high_risk_jurisdiction'],
    reason: 'The customer, an owner or a controller lives in, is a national of, or is registered in a country on the high-risk country list supplied.',
    condition: { kind: 'party_country_on_high_risk_list' },
    minimumRating: {
      rating: 'high',
      text: 'Enhanced checks must be applied, in proportion to the risk, to a customer from a country the National Committee lists as high risk.',
      source: row('ER-094'),
    },
    visibility: 'all',
    source: row('TC-061'),
  },
  {
    id: 'csp.foreign_legal_person',
    category: 'customer',
    weight: W['csp.foreign_legal_person'],
    reason: 'The customer is a company or arrangement registered outside the UAE.',
    condition: { kind: 'foreign_legal_person', homeCountry: 'AE' },
    visibility: 'all',
    source: row('TC-214'),
  },
  {
    id: 'csp.non_resident',
    category: 'customer',
    weight: W['csp.non_resident'],
    reason: 'The customer does not live in the UAE.',
    condition: { kind: 'non_resident', homeCountry: 'AE' },
    visibility: 'all',
    source: row('TC-059'),
  },
  {
    id: 'csp.unexplained_urgency',
    category: 'customer',
    weight: W['csp.unexplained_urgency'],
    reason: 'The customer presses for speed without a clear reason, gives inconsistent or incomplete information, or cannot explain what the structure is for.',
    condition: { kind: 'observation', code: 'unusual_urgency_or_funding_pattern' },
    visibility: 'all',
    source: row('TC-062'),
  },
  // Transaction factors.
  {
    id: 'csp.funds_not_traceable',
    category: 'transaction',
    weight: W['csp.funds_not_traceable'],
    reason: 'Funds pass through several intermediaries without a clear reason, or are paid in a way that makes them hard to trace.',
    condition: { kind: 'observation', code: 'funds_not_traceable' },
    visibility: 'all',
    source: row('TC-084'),
  },
  {
    id: 'csp.third_party_payer',
    category: 'transaction',
    weight: W['csp.third_party_payer'],
    reason: 'A payment comes from a third party with no apparent connection to the customer.',
    condition: { kind: 'third_party_payer' },
    visibility: 'all',
    // A red flag row of the sector guidance, used here as a risk factor.
    source: row('TC-154'),
  },
  {
    id: 'csp.virtual_asset',
    category: 'transaction',
    weight: W['csp.virtual_asset'],
    reason: 'A virtual asset is used to pay, or funds were converted from or to a virtual asset. The sector guidance names a preference for unusual payment methods, virtual assets among them, as a warning sign.',
    condition: { kind: 'virtual_asset_involved' },
    visibility: 'all',
    // A red flag row of the sector guidance, used here as a risk factor.
    source: row('TC-152'),
  },
  // Geographic factors.
  {
    id: 'csp.footprint_does_not_fit',
    category: 'geographic',
    weight: W['csp.footprint_does_not_fit'],
    reason: "The countries the structure or its funds touch do not fit the customer's business or the stated aims of the structure.",
    condition: { kind: 'observation', code: 'funds_from_unconnected_jurisdiction' },
    visibility: 'all',
    source: row('TC-216'),
  },
  {
    id: 'csp.payment_high_risk_country',
    category: 'geographic',
    weight: W['csp.payment_high_risk_country'],
    reason: 'A payment comes from a country on the high-risk country list supplied.',
    condition: { kind: 'payment_country_on_high_risk_list' },
    minimumRating: {
      rating: 'high',
      text: 'Enhanced measures must be applied to any transaction related to a high-risk country.',
      source: row('DG-236'),
    },
    visibility: 'all',
    source: row('TC-066'),
  },
  // Channel factors.
  {
    id: 'csp.non_face_to_face',
    category: 'channel',
    weight: W['csp.non_face_to_face'],
    reason: 'The customer was taken on without meeting in person.',
    condition: { kind: 'non_face_to_face' },
    visibility: 'all',
    source: row('TC-060'),
  },
  {
    id: 'csp.introduced_by_intermediary',
    category: 'channel',
    weight: W['csp.introduced_by_intermediary'],
    reason: 'The customer came through an intermediary.',
    condition: { kind: 'observation', code: 'introduced_by_intermediary' },
    visibility: 'all',
    source: row('TC-060'),
  },
  // Other factors.
  {
    id: 'csp.partial_sanctions_match',
    category: 'other',
    weight: W['csp.partial_sanctions_match'],
    reason: 'A possible sanctions match is open or was recorded as a partial match.',
    condition: { kind: 'partial_sanctions_match' },
    // Officer only: it shows that a sanctions match is being considered.
    visibility: 'officer_only',
    source: row('DG-180'),
  },
  {
    id: 'csp.red_flags_recorded',
    category: 'other',
    weight: W['csp.red_flags_recorded'],
    reason: 'One or more red flags are recorded on the file. A red flag is not proof: it shows that enhanced checks or a closer look may be warranted.',
    condition: { kind: 'red_flags_recorded', atLeast: 1 },
    // Officer only. The guidance has the compliance officer weigh recorded
    // flags to decide whether to report, so showing that flags exist shows
    // that a report is being considered. The evidence also names the flags,
    // and some of them are about sanctions lists.
    visibility: 'officer_only',
    source: row('TC-113'),
  },
  {
    id: 'csp.suspicion_reported',
    category: 'other',
    weight: W['csp.suspicion_reported'],
    reason: 'A suspicion about this customer has been reported to the FIU.',
    condition: { kind: 'suspicion_reported' },
    minimumRating: {
      rating: 'high',
      text: 'A customer who has been reported to the FIU should at once be classified as high risk.',
      source: row('DG-328'),
    },
    visibility: 'officer_only',
    source: row('DG-328'),
  },
]

// ---------------------------------------------------------------------------
// Red flags
// ---------------------------------------------------------------------------

// The sector guidance prints its list under a heading numbered 7 with
// sub-sections numbered 8.1 to 8.3. requirements.json holds one row per
// flag, except two rows that hold several. The groups are the guidance's own
// sub-headings. The pack types have three categories and no "other": the
// guidance's "Other red flags" are filed under customer behaviour.
function flags(category: RedFlagCategory, group: string, entries: [string, string | string[]][]): RedFlag[] {
  return entries.flatMap(([requirementId, text]) => {
    const source = row(requirementId)
    const texts = typeof text === 'string' ? [text] : text
    return texts.map((item, index) => ({
      id: texts.length === 1 ? `csp.flag.${requirementId}` : `csp.flag.${requirementId}.${index + 1}`,
      category,
      group,
      text: item,
      source,
    }))
  })
}

const redFlags: RedFlag[] = [
  // 8.1. Customer Behaviour - Individual
  ...flags('customer_behaviour', 'Reluctance or refusal to disclose information', [
    ['TC-241', 'Refuses to provide personal, business, or financial information.'],
    ['TC-242', 'Provides insufficient, inconsistent, or suspicious information.'],
    ['TC-243', 'Avoids personal contact or refuses in-person meetings without justification.'],
    ['TC-115', 'Customer does not keep in contact after the legal entity is first established.'],
    [
      'TC-116',
      [
        'Is reluctant or refuses to disclose the identity of the beneficial owner.',
        'Is reluctant or refuses to disclose their business activities and corporate history.',
        'Is reluctant or refuses to disclose their source of wealth or funds.',
        'Is reluctant or refuses to disclose the nature of their dealings with third parties, particularly those in foreign jurisdictions.',
        'Is reluctant or refuses to disclose why they conduct their activities in a certain manner.',
        'Is reluctant or refuses to disclose who they are transacting with.',
      ],
    ],
    ['TC-117', 'Client withdraws, goes silent or ends the relationship after requests for enhanced checks.'],
    ['TC-118', 'Client pressures staff to speed up incorporation or documents while discouraging due diligence.'],
    ['TC-119', 'Attempts to get staff to bypass internal escalation or compliance approval.'],
  ]),
  // 8.1. Customer Behaviour - Individual
  ...flags('customer_behaviour', 'Unclear business activities', [
    ['TC-244', 'Has an unclear rationale for conducting activities in a specific jurisdiction.'],
    ['TC-120', 'Foreign national with no significant dealings in the country and no clear economic reason to use a company service provider.'],
    ['TC-245', 'Expresses interest in establishing or acquiring a legal entity or legal arrangement without a logical explanation or description of the purpose.'],
    ['TC-121', 'Wants to establish multiple inconsistent businesses across different emirates with no clear economic reason.'],
    ['TC-122', 'Repeated requests to amend company activities, licences or constitutional documents without commercial rationale.'],
  ]),
  // 8.1. Customer Behaviour - Individual
  ...flags('customer_behaviour', 'Criminal or adverse background', [
    ['TC-123', 'Under investigation, known criminal connections, or adverse media linked to corruption, fraud or financial crime.'],
    ['TC-246', 'Has a link to an extremist individual, a designated terrorist individual, or organisation.'],
    ['TC-124', 'Previously prohibited from holding a directorship or operating a company service provider.'],
    ['TC-125', 'Listed on sanctions or watchlists.'],
  ]),
  // 8.1. Customer Behaviour - Individual
  ...flags('customer_behaviour', 'Use of intermediaries and avoidance of transparency', [
    ['TC-247', 'Insists on using intermediaries (professional or informal) without a legitimate reason.'],
    ['TC-126', 'Requests nominee directors or shareholders in order to hide ownership.'],
    ['TC-127', 'Requests nominee directors with little experience in the licensed business.'],
    ['TC-128', 'Customer is a family member of, or closely associated with, a foreign individual or entity abroad.'],
    ['TC-129', 'Excessive concern about compliance requirements or anti-money laundering measures.'],
    ['TC-248', 'Appears very concerned about or asks an unusual number of detailed questions about compliance-related matters such as customer due diligence or transaction reporting requirements.'],
    ['TC-130', 'Frequent changes to authorised signatories or powers of attorney.'],
  ]),
  // 8.1. Customer Behaviour - Individual
  ...flags('customer_behaviour', 'Politically exposed persons', [
    ['TC-131', 'Is a politically exposed person or has family or professional ties to one, particularly where the involvement does not fit official duties or declared interests.'],
  ]),
  // 8.1. Customer Behaviour - Individual
  ...flags('customer_behaviour', 'Unusual transaction knowledge or lack thereof', [
    ['TC-249', 'Appears unfamiliar with the details of the requested transaction.'],
    ['TC-250', 'Shows little interest in transaction specifics, costs, or securing better terms.'],
    ['TC-251', 'Engages intermediaries without a clear business rationale, especially if it obscures the identity of the beneficial owner.'],
  ]),
  // 8.1.1. Customer Behaviour - Legal Entities and Arrangements
  ...flags('customer_behaviour', 'Lack of business substance', [
    ['TC-132', 'Entity cannot show actual business activity or evidence of operations.'],
    ['TC-252', 'Has no online presence or business networking profile.'],
    ['TC-133', 'Address is linked to multiple unrelated companies (mailbox service).'],
    ['TC-134', 'Dormant company suddenly becomes active without clear source of funds or rationale.'],
  ]),
  // 8.1.1. Customer Behaviour - Legal Entities and Arrangements
  ...flags('customer_behaviour', 'Complex or unnecessary corporate structures', [
    ['TC-253', 'Uses overly complicated ownership or management structures without justification.'],
    ['TC-254', 'Has frequent changes in ownership or control.'],
    ['TC-135', 'Nominee agreements, shelf companies or offshore trusts used to obscure beneficial ownership.'],
    ['TC-255', 'Requests the use of foreign private foundations that operate in secrecy jurisdictions.'],
    ['TC-136', 'Rapid changes in ownership, management or structure shortly after establishment without justification.'],
    ['TC-137', 'Structures that appear designed to circumvent export controls or UN sanctions regimes.'],
    ['TC-138', 'Layered structures involving jurisdictions subject to UN proliferation financing sanctions.'],
    ['TC-139', 'Frequent changes to ownership, directors or business purpose shortly after sanctions designations affecting related parties.'],
  ]),
  // 8.1.1. Customer Behaviour - Legal Entities and Arrangements
  ...flags('geographic', 'Foreign incorporation in high-risk jurisdictions', [
    ['TC-140', 'Registered in a tax haven or a jurisdiction with weak anti-money laundering rules.'],
    ['TC-256', 'Transfers incorporation or registration to another country without an apparent business reason.'],
    ['TC-141', 'Conducts business in jurisdictions identified as high risk for money laundering and terrorist financing.'],
  ]),
  // 8.1.1. Customer Behaviour - Legal Entities and Arrangements
  ...flags('customer_behaviour', 'Unusual board or management practices', [
    ['TC-257', 'Directors or shareholders are difficult to contact or do not seem actively involved.'],
    ['TC-142', 'Same individuals used as directors or shareholders across multiple companies.'],
    ['TC-258', 'Has an unusually high number of authorised signatories.'],
    ['TC-143', 'Transactions with sanctioned entities or those in high-risk jurisdictions.'],
    ['TC-144', 'Requests to backdate incorporation documents, share transfers or directorship appointments.'],
    ['TC-145', 'Requests to split ownership among several persons or entities to avoid screening thresholds.'],
    ['TC-146', 'Attempts to rapidly dissolve, redomicile or rebrand entities after sanctions announcements.'],
  ]),
  // 8.2. Transaction Behaviour
  ...flags('transaction_behaviour', 'Unexplained or unusual transactions', [
    ['TC-147', 'High-value transactions that do not match profile or financial history.'],
    ['TC-259', 'Uses multiple accounts or sources for deposits and payments without a clear rationale.'],
    ['TC-260', 'Requests transactions with excessive secrecy or anonymous financial instruments.'],
    ['TC-148', 'Frequent or high-value intercompany loans with no clear economic purpose.'],
    ['TC-149', 'Funds sent to or received from high-risk jurisdictions without justification.'],
    ['TC-261', 'Requests offshore accounts or companies in secrecy jurisdictions without a business reason.'],
  ]),
  // 8.2. Transaction Behaviour
  ...flags('transaction_behaviour', 'Unusual loan and investment behaviour', [
    ['TC-262', 'Uses cash as collateral for loans, particularly when the funds originate from foreign institutions.'],
    ['TC-263', 'Makes significant capital contributions inconsistent with company size or industry norms.'],
    ['TC-264', 'Obtains financing from private third parties without proper documentation.'],
    ['TC-265', 'Requests the use of pooled accounts or safe custody arrangements without necessity.'],
    ['TC-266', 'Seeks to open multiple trusts or accounts with the same beneficiary.'],
    ['TC-150', 'Multiple trust accounts, each with a different business declared as the source of funds.'],
    ['TC-267', "Seeks to open trust accounts with high amounts, which are inconsistent with the customer's profile."],
    ['TC-268', 'Repeated establishment of trusts with the same beneficiaries across multiple jurisdictions.'],
  ]),
  // 8.2. Transaction Behaviour
  ...flags('transaction_behaviour', 'Payment methods and funding sources', [
    ['TC-151', 'Large cash transactions or negotiable instruments that do not show the true payer.'],
    ['TC-152', 'Preference for unusual payment methods such as virtual assets or precious metals.'],
    ['TC-153', 'Transactions broken into smaller parts to avoid reporting requirements.'],
    ['TC-154', 'Payments from unrelated third parties with no apparent connection.'],
    ['TC-155', "Uses the provider's client account for transactions without prior notification."],
    ['TC-156', 'Excessive use of power-of-attorney arrangements without explanation.'],
    ['TC-269', 'Requests funding from third parties without logical explanation or business justification.'],
  ]),
  // 8.3. Other Red Flags
  ...flags('customer_behaviour', 'Other red flags', [
    [
      'TC-157',
      [
        'Frequently changes company service providers without a valid reason.',
        'Engages several trust or company service providers for similar services without justification.',
      ],
    ],
    ['TC-158', 'Requests services that obscure beneficial ownership from authorities.'],
    ['TC-270', 'Requests nominee arrangements, shelf companies, or offshore structures without a clear purpose.'],
    ['TC-271', 'Uses legal arrangements that separate ownership and control in an unusual manner.'],
    ['TC-272', 'Lacks transparency in operations, refusing to provide clear information about business activities.'],
    ['TC-273', 'Uses multiple professionals or advisors in the same jurisdiction for the same transaction.'],
    ['TC-274', 'Takes an unusual interest in assisting or helping to facilitate the business arrangements of another party.'],
    ['TC-159', 'Provides falsified documents or counterfeit records.'],
    ['TC-275', 'Attempts to engage in fraudulent transactions, such as multiple invoicing or over- and under-invoicing.'],
    ['TC-160', 'Clients or beneficial owners linked to sectors associated with dual-use goods, sensitive technologies or sanctioned trade.'],
  ]),
  // STR/SAR guidance of 2026, section 9.3, the list for trust and company
  // service providers. It repeats the list above and adds these four.
  ...flags('customer_behaviour', 'Other red flags (STR/SAR guidance)', [
    ['SR-318', 'Customer is linked to export-controlled industries with no legitimate corporate history.'],
    ['SR-319', 'The declared business does not fit the financial behaviour, such as a small consultancy that claims to import industrial machinery.'],
    ['SR-320', 'Frequent changes in ownership, directors or authorised signatories, particularly after sanctions updates.'],
    ['SR-321', 'Capital injections from entities in jurisdictions sensitive for proliferation financing.'],
  ]),
]

// ---------------------------------------------------------------------------
// Retention
// ---------------------------------------------------------------------------

// The general rule of the Executive Regulations, read as in the real estate
// pack (open question 31). The sector guidance gives no number of years: it
// points to "the period prescribed under applicable legislation". The five
// years a trustee keeps beneficial owner information under Article 41(3) is
// a duty of the trustee with its own start date, not this rule: it is in
// AE_CSP_SERVICE_CONTROLS and is not cited here (open question 39).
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
  supportingSources: [row('DG-343'), row('TC-028')],
  extension: {
    text: 'An authority may require a longer period for specific customers, transactions or categories.',
    source: row('DG-344'),
  },
}

// ---------------------------------------------------------------------------
// Controls by service
// ---------------------------------------------------------------------------

/**
 * A control the sources set for one service.
 * - 'before_acceptance': to settle before the service is taken on.
 * - 'monitoring': to watch for while the service runs.
 * - 'governance': internal review and approval.
 * - 'own_duty': a duty the provider carries because it is itself the
 *   nominee, the director or the trustee.
 */
export interface AeCspServiceControl {
  id: string
  kind: 'before_acceptance' | 'monitoring' | 'governance' | 'own_duty'
  /** Plain-English statement of the control, as the cited row gives it. */
  text: string
  source: RuleSource
}

const ACTING_AWARENESS: AeCspServiceControl = {
  id: 'acting.awareness',
  kind: 'monitoring',
  text: 'Where the provider itself acts as director, trustee or authorised signatory, it is expected to keep a closer watch on what is done through the entity, including key financial and operational developments.',
  source: row('TC-086'),
}

const NOMINEE_OWN_DUTY: AeCspServiceControl = {
  id: 'nominee.own_disclosure',
  kind: 'own_duty',
  text: 'A nominee director or nominee shareholder must tell the company that it acts as a nominee, disclose who it acts for, and notify the company of any change within fifteen working days.',
  source: row('ER-107'),
}

const NOMINEE_CONTROLS: AeCspServiceControl[] = [
  {
    id: 'nominee.owner_behind',
    kind: 'before_acceptance',
    text: 'A provider that supplies or arranges a nominee must identify and verify the beneficial owner behind the arrangement, so that ownership and control are fully transparent.',
    source: row('TC-039'),
  },
  {
    id: 'nominee.agreement',
    kind: 'before_acceptance',
    text: "A provider that supplies or arranges a nominee must document the legal and contractual relationship between the nominee and the beneficial owner, and understand the scope and limits of the nominee's authority.",
    source: row('TC-040'),
  },
  {
    id: 'nominee.do_not_accept',
    kind: 'before_acceptance',
    text: 'A nominee arrangement should not be accepted where enough information on the beneficial owner cannot be obtained, or where its purpose is unclear or does not fit a legitimate business need.',
    source: row('TC-041'),
  },
  {
    id: 'nominee.monitoring',
    kind: 'monitoring',
    text: 'The provider should keep track of how the entity is used: changes in control, instructions given to the nominee, and activity that departs from the expected profile.',
    source: row('TC-042'),
  },
  {
    id: 'nominee.oversight',
    kind: 'governance',
    text: 'Nominee arrangements should have internal policies governing their use, an approval process for higher-risk cases, and periodic review.',
    source: row('TC-043'),
  },
]

/**
 * What the sources expect per service, beyond the checks the engine runs.
 * Keys are the activity ids of the scope rule. The pack types have no place
 * for these and the engine does not evaluate them: the officer confirms them
 * (open questions 38 and 39). Every entry cites its row.
 */
export const AE_CSP_SERVICE_CONTROLS: Record<AeCspServiceId, AeCspServiceControl[]> = {
  formation_agent: [
    {
      id: 'formation.purpose',
      kind: 'before_acceptance',
      text: 'The provider is expected to look harder when an entity is formed or structured, and to hold a clear, documented understanding of: the purpose and intended use of the entity, the reason for the legal form and the jurisdictions chosen, the roles of everyone involved, and how ownership and control work in practice.',
      source: row('TC-034'),
    },
    {
      id: 'formation.rationale_for_complexity',
      kind: 'before_acceptance',
      text: 'Where the structure is complex, there should be a clear commercial reason for it, supported by documents.',
      source: row('TC-035'),
    },
    {
      id: 'formation.owners_before_set_up',
      kind: 'before_acceptance',
      text: 'Beneficial ownership should be identified and verified across every layer, and gaps or inconsistencies resolved before the entity is set up.',
      source: row('TC-036'),
    },
    {
      id: 'formation.corroborate',
      kind: 'before_acceptance',
      text: 'What the customer or an intermediary says should be checked against independent sources where feasible.',
      source: row('TC-037'),
    },
    {
      id: 'formation.review_and_approval',
      kind: 'governance',
      text: 'Higher-risk or more complex structures should go through internal review and approval, with escalation to the compliance officer or senior management where appropriate.',
      source: row('TC-038'),
    },
  ],
  director_secretary_partner: [...NOMINEE_CONTROLS, ACTING_AWARENESS, NOMINEE_OWN_DUTY],
  registered_office_or_address: [
    {
      id: 'office.not_only_administrative',
      kind: 'before_acceptance',
      text: "The service should not be treated as purely administrative: the provider should understand what the entity does, verify its beneficial owners and key controllers, and assess whether the use of the address fits the customer's business.",
      source: row('TC-051'),
    },
    {
      id: 'office.minimum_checks',
      kind: 'before_acceptance',
      text: 'Where the service is provided without a wider relationship, the minimum customer checks should still be met and enough information obtained to assess risk.',
      source: row('TC-052'),
    },
    {
      id: 'office.monitoring',
      kind: 'monitoring',
      text: 'The provider should watch for unusual patterns, such as many entities registered at one address or frequent changes in entity details.',
      source: row('TC-053'),
    },
  ],
  trustee: [
    {
      id: 'trust.parties',
      kind: 'before_acceptance',
      text: 'Every relevant party must be identified and verified: settlors, trustees, beneficiaries, protectors and anyone else who exercises control.',
      source: row('TC-045'),
    },
    {
      id: 'trust.purpose_assets_control',
      kind: 'before_acceptance',
      text: 'The purpose of the arrangement, the source of the assets placed in it and how control is exercised must be established and recorded.',
      source: row('TC-046'),
    },
    {
      id: 'trust.deed',
      kind: 'before_acceptance',
      text: 'The trust deed or equivalent document should be reviewed in detail, and anything unclear or inconsistent cleared up before the relationship is accepted.',
      source: row('TC-047'),
    },
    {
      id: 'trust.monitoring',
      kind: 'monitoring',
      text: 'Ongoing monitoring should include a review of distributions, changes in beneficiaries and amendments to the structure.',
      source: row('TC-048'),
    },
    {
      id: 'trust.senior_approval',
      kind: 'governance',
      text: 'Higher-risk arrangements are expected to have senior-level approval and periodic review of the structure and its activities.',
      source: row('TC-049'),
    },
    ACTING_AWARENESS,
    {
      id: 'trustee.own_records',
      kind: 'own_duty',
      text: 'A trustee, or a person in an equivalent position, of an arrangement established or managed in the UAE must keep beneficial owner information on the arrangement accurate, update it within fifteen working days of a change, and keep it for at least five years after its dealings with the arrangement end.',
      source: row('ER-137'),
    },
    {
      id: 'trustee.own_disclosure',
      kind: 'own_duty',
      text: 'A trustee, or a person in an equivalent position, must disclose that status to financial institutions and other regulated businesses when it starts a relationship with them, or carries out a one-off transaction above the threshold the Regulations set.',
      source: row('ER-109'),
    },
  ],
  nominee_shareholder: [...NOMINEE_CONTROLS, NOMINEE_OWN_DUTY],
}

// ---------------------------------------------------------------------------
// Gaps
// ---------------------------------------------------------------------------

const ALL_REPORTS = ['STR', 'SAR', 'HRC', 'HRCA', 'CNMR', 'PNMR', 'AIF', 'AIFT', 'RFI', 'RFIT']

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
    affects: ['STR', 'SAR', 'HRC', 'HRCA', 'CNMR', 'PNMR'],
  },
  {
    openQuestion: 10,
    text: 'The fields each goAML form requires are not in the sources read. Report types carry no fields.',
    affects: ALL_REPORTS,
  },
  {
    openQuestion: 11,
    text: 'A suspicious transaction or activity report is due "without delay". The law, the Executive Regulations and the guidance give no number of days, so there is no countdown. The sector guidance says "promptly" and "in accordance with applicable requirements and timelines" without naming them.',
    affects: ['suspicion.str', 'suspicion.sar'],
  },
  {
    openQuestion: 12,
    text: 'The engine ships no high-risk country list and reports a gap when none is supplied. A dated list of the three jurisdictions the 2026 circular names is available as data, but the circular does not name the grey list or mention the high-risk country reports.',
    affects: ['hrc.high_risk_country', 'csp.high_risk_jurisdiction', 'csp.payment_high_risk_country', 'HRC', 'HRCA'],
  },
  {
    openQuestion: 13,
    text: 'The circular tells businesses to take the lists from the latest FATF publications and names no address or format. They reach the engine through the same supplied country list.',
    affects: ['csp.high_risk_jurisdiction', 'csp.payment_high_risk_country'],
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
    affects: ['source_of_wealth', 'csp.pep', 'csp.pep_domestic_or_former'],
  },
  {
    openQuestion: 31,
    text: 'The Executive Regulations and the Guidelines list different events that start the five years. The pack takes the latest of all six, which never shortens the period.',
    affects: ['ae.csp.retention'],
  },
  {
    openQuestion: 32,
    text: 'Cabinet Resolution 74 of 2020 and the circulars of 2021 and 2022 were issued under the earlier law. The 2025 law keeps them in force so far as they do not conflict with it. No source read says whether any has been replaced.',
    affects: ['CNMR', 'PNMR', 'tfs.confirmed_match_report', 'tfs.partial_match_report'],
  },
  {
    openQuestion: 34,
    text: 'The Executive Regulations require the supervisor to approve the compliance officer before the appointment. Only the Guidelines say the approval is written.',
    affects: ['ae.csp.compliance_officer'],
  },
  {
    openQuestion: 35,
    text: 'The Executive Office guidance on targeted financial sanctions, to which the Guidelines and every sanctions circular defer, has not been read. It may settle what the two sanctions reports contain and when a confirmed match is reported.',
    affects: ['CNMR', 'PNMR'],
  },
  {
    openQuestion: 36,
    text: 'The sector guidance lists verifying the source of funds among the checks on every customer. The Executive Regulations ask for it where necessary and as an enhanced measure. The pack keeps the stricter guidance rule, and verifies every customer whatever the amount.',
    affects: ['source_of_funds', 'identity'],
  },
  {
    openQuestion: 37,
    text: 'The sector guidance names foreign clients, politically exposed persons and layered structures as scenarios in which enhanced checks are required, with no exception. The Executive Regulations make them automatic for foreign politically exposed persons only. The pack scores a non-resident, a foreign legal person and a layered structure and does not force the rating to high. The officer should consider enhanced checks whenever one of these factors applies. For a person with a prominent function in an international organisation the pack goes the other way: the Executive Regulations ask for the enhanced measures only where the relationship is high risk, and the pack follows the Guidelines, which ask for them for every politically exposed person.',
    affects: ['csp.non_resident', 'csp.foreign_legal_person', 'csp.complex_or_layered_structure', 'csp.pep', 'csp.pep_domestic_or_former', 'source_of_wealth'],
  },
  {
    openQuestion: 38,
    text: 'The engine was built around a property deal and does not know which of the five services is provided. The controls the guidance sets per service (purpose and rationale of a new entity, the nominee agreement, the trust deed, registered office monitoring) are listed with their rows and are not evaluated: the officer confirms them. The engine finds a nominee only among shareholders and owners, so a nominee director raises the score but must be verified by hand. Behind a trust the engine traces each party recorded beneath it (trustee, settlor, beneficiary, protector) as control by other means, with no share, so a trust whose parties are recorded and verified, or whose beneficiaries are recorded as a class, shows no item; the powers each party holds over the trust are not recorded and the officer reads them in the trust deed. Patterns across customers, such as many entities set up in a short time or at one address, can only be recorded as red flags.',
    affects: ['scope.company_and_trust_services', 'nominees', 'arrangement_parties', 'beneficial_owners', 'csp.nominee_arrangement', 'csp.red_flags_recorded'],
  },
  {
    openQuestion: 39,
    text: 'A provider that is itself the nominee or the trustee has duties of its own: to disclose its capacity, to notify changes within fifteen working days, and as trustee to keep beneficial owner information for five years after its dealings end. The pack lists them with their rows. The engine does not count the fifteen working days, and the retention rule does not count the five years from the end of a trustee\'s dealings: where that date is later than the six events, the officer must keep the information longer.',
    affects: ['scope.company_and_trust_services', 'ae.csp.retention'],
  },
]

// ---------------------------------------------------------------------------
// The pack
// ---------------------------------------------------------------------------

/** Trust and company service providers. */
export const aeCsp: SectorPack = {
  id: 'ae.csp',
  status: 'built',
  jurisdiction: 'AE',
  supervisor: {
    name: 'Ministry of Economy and Tourism',
    shortName: 'MoET',
    scope: 'Mainland and commercial free zones only. Firms in the DIFC and ADGM have other supervisors and need a different pack.',
    // Only the guidance names the Ministry as the supervisor of this sector.
    source: row('DG-001'),
    supportingSources: [row('GA-002'), row('TC-009')],
  },
  scope,
  complianceOfficer,
  version: '0.1.0',
  effectiveDate: '2026-12-09',
  colourToken: 'iris',
  sources: [
    GUIDANCE_DOCUMENTS['decree-law-10-2025'],
    GUIDANCE_DOCUMENTS['cabinet-resolution-134-2025'],
    GUIDANCE_DOCUMENTS['cabinet-resolution-74-2020'],
    GUIDANCE_DOCUMENTS['circular-05-2021'],
    GUIDANCE_DOCUMENTS['circular-02-2022'],
    GUIDANCE_DOCUMENTS['circular-07-2025'],
    GUIDANCE_DOCUMENTS['dnfbp-guidelines'],
    GUIDANCE_DOCUMENTS['goaml-registration'],
    GUIDANCE_DOCUMENTS['str-sar-guidance'],
    GUIDANCE_DOCUMENTS['tcsp-supplemental'],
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
