// ae.auditors: independent accountants and auditors supervised by the Ministry
// of Economy and Tourism (mainland and commercial free zones only).
//
// Built the same way as ae-real-estate.ts and ae-csp.ts. Every rule cites a
// row of docs/regulatory/requirements.json through row(). Where the law, the
// Executive Regulations, a cabinet resolution or a circular states a rule,
// that row is the rule's `source` and the guidance rows that restate it are
// `supportingSources`. Rules only the guidance states cite the guidance. Texts
// are plain-English restatements of the cited row. Where the sources are
// silent or disagree the pack says so in `gaps` and does not fill the hole.
//
// What is particular to this sector:
// - An accountant falls under the rules for five activities, listed in
//   Article 3(4) of the Executive Regulations, when it prepares, conducts or
//   executes financial transactions for a customer. No amount applies. The
//   sector guidance lists more services and says its list does not widen the
//   sector (open question 47).
// - The sources name no sector report and no AED threshold for this sector,
//   so the pack has none (open question 50). Its reports are the ones every
//   DNFBP files.
// - The law exempts independent legal auditors from the suspicion report for
//   information held under professional secrecy. The exemption is recorded in
//   AE_AUDITORS_REPORTING_CARVE_OUT with its rows. The engine never applies
//   it: the officer reads it before recording a suspicion (open question 48).
// - What the guidance expects by kind of work is in
//   AE_AUDITORS_ENGAGEMENT_EXPECTATIONS. The pack types have no place for it
//   and the engine does not evaluate it (open question 47).
//
// After citing a new row id here, run
// node scripts/regulatory/sync-pack-rows.mjs to copy the row into
// rows/ae-auditors.rows.ts. Never type a quote by hand.

import { AE_MANDATORY_SCREENING_LISTS, BENEFICIAL_OWNER_THRESHOLD_PERCENT } from './ae-real-estate'
import { GUIDANCE_DOCUMENTS } from './guidance-rows'
import { row } from './rows/ae-auditors.rows'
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

/** The five activities of Article 3(4) of the Executive Regulations, in the order the article lists them. */
export const AE_AUDITORS_ACTIVITY_IDS = [
  'real_estate',
  'customer_funds',
  'accounts',
  'company_contributions',
  'legal_persons_and_commercial_entities',
] as const

export type AeAuditorsActivityId = (typeof AE_AUDITORS_ACTIVITY_IDS)[number]

// The activity texts follow Article 3(4)(a) to (e) of the Executive
// Regulations. The article covers lawyers, notaries, other independent legal
// professionals and independent accountants alike. The sector guidance lists
// thirteen services taken from the FATF and says that a service being in its
// list does not put it in the sector (AA-004), so none is added here.
const scope: ScopeRule[] = [
  {
    id: 'scope.independent_accountants',
    text: 'An independent accountant, practising alone, as a partner or within a firm, falls under the rules when it prepares, conducts or executes financial transactions on behalf of a customer in relation to one of five activities. The article sets no amount. Audit, bookkeeping, tax work and advice are not named on their own.',
    activities: [
      { id: 'real_estate', text: 'Buying and selling real estate.' },
      { id: 'customer_funds', text: 'Managing funds owned by the customer.' },
      { id: 'accounts', text: 'Managing bank accounts, savings accounts or securities accounts.' },
      {
        id: 'company_contributions',
        text: 'Organising contributions for the establishment, operation or management of companies.',
      },
      {
        id: 'legal_persons_and_commercial_entities',
        text: 'Establishing, operating or managing legal persons or legal arrangements, or selling or purchasing commercial entities.',
      },
    ],
    thresholdAed: null,
    thresholdBasis: null,
    source: row('ER-018'),
    supportingSources: [row('AA-001'), row('AA-002'), row('AA-003'), row('AA-004')],
  },
]

const complianceOfficer: ComplianceOfficerRule = {
  text: 'Appoint a compliance officer at management level, who decides independently and has suitable competence and experience. The supervisor must approve the appointment before it is made.',
  level: 'management',
  supervisorApproval: 'prior',
  // The Executive Regulations say "prior approval". Only the Guidelines say
  // "prior written approval".
  approvalInWritingPerPrimarySource: false,
  note: 'The Executive Regulations require prior approval. The Guidelines ask for prior written approval. Ask for the approval in writing: it meets both (open question 34). The sector guidance asks for a qualified officer with knowledge of the sector.',
  source: row('ER-087'),
  supportingSources: [row('ER-093'), row('DG-083'), row('AA-016'), row('AA-089')],
}

// ---------------------------------------------------------------------------
// Required checks
// ---------------------------------------------------------------------------

const identityCheck: RequiredCheck = {
  id: 'identity',
  appliesWhen: 'always',
  text: 'Verify the identity of the customer before or while the relationship is set up, and before any transaction for a customer with no relationship.',
  // Timing as ER-038 gives it: "before or during" the relationship. The
  // sector guidance names no earlier point, so the pack claims none.
  spec: { kind: 'identity_verification' },
  source: row('FL-051'),
  supportingSources: [row('ER-046'), row('ER-038'), row('AA-021'), row('AA-165')],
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
  text: 'Screen the customer, its beneficial owners and the people who control it against the UAE terrorist lists and the UN Security Council consolidated list, before the relationship starts or any transaction goes ahead, and again whenever a list changes.',
  spec: { kind: 'sanctions_screening', requiredLists: AE_MANDATORY_SCREENING_LISTS },
  // The duty, who is screened and the timing come from Cabinet Resolution 74
  // of 2020. The sector guidance adds the people who exercise management
  // control, and names the UAE and UN lists.
  source: row('TF-015'),
  supportingSources: [row('TF-016'), row('TF-017'), row('AA-053'), row('AA-054'), row('AA-057')],
}

const sourceOfFundsCheck: RequiredCheck = {
  id: 'source_of_funds',
  appliesWhen: 'always',
  text: 'Verify the source of funds. The sector guidance says to refuse or end a relationship where the source of funds cannot be reasonably verified.',
  spec: { kind: 'source_of_funds' },
  // The sector guidance does not list this as a check on every customer in so
  // many words. It says a firm must refuse or exit where the source of funds
  // cannot be reasonably verified. The Executive Regulations ask for the
  // source of funds "where necessary" and as an enhanced measure. The pack
  // takes the stricter reading, so the guidance row stays the source (open
  // question 49).
  source: row('AA-065'),
  supportingSources: [row('AA-061')],
}

const sourceOfWealthCheck: RequiredCheck = {
  id: 'source_of_wealth',
  appliesWhen: 'high_risk_or_pep',
  text: 'Verify the source of wealth for a high-risk customer, and for a politically exposed person. For a domestic or former politically exposed person this applies once the officer has assessed the relationship as high risk.',
  // Same reading as the real estate pack: fixed for a foreign politically
  // exposed person, conditional on high risk for domestic ones, and the
  // Guidelines followed where they are stricter or the only source (open
  // questions 30 and 51).
  spec: {
    kind: 'source_of_wealth',
    pepCategories: ['foreign', 'international_organisation', 'family_or_close_associate', 'unspecified'],
  },
  source: row('ER-067'),
  supportingSources: [row('ER-069'), row('ER-029'), row('DG-226'), row('DG-228'), row('AA-023')],
}

const beneficialOwnershipCheck: RequiredCheck = {
  id: 'beneficial_owners',
  appliesWhen: 'always',
  text: 'Trace ownership through every layer to the people who hold 25% or more of the shares or voting rights, or who control the customer by other means, and verify each of them. Check what the customer says against reliable independent sources where possible.',
  spec: {
    kind: 'beneficial_ownership',
    thresholdPercent: BENEFICIAL_OWNER_THRESHOLD_PERCENT,
    bases: ['shares', 'voting_rights', 'other_control'],
  },
  // The Executive Regulations set 25% or more of an ownership interest or
  // shares, then control by other means. Voting rights and every layer come
  // from the Guidelines. The sector guidance asks for a risk-based method and
  // for corroboration.
  source: row('ER-055'),
  supportingSources: [row('ER-056'), row('DG-202'), row('AA-058'), row('AA-060')],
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
  // Stated in this form only in the Guidelines. The sector guidance names
  // nominees among the structures that can hide the owner.
  source: row('DG-199'),
  supportingSources: [row('AA-039')],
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
// the reports every DNFBP the Ministry supervises may have to file. The
// sector guidance says accountants submit suspicion reports "and any other
// types of reports, where applicable".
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
    supportingSources: [row('ER-071'), row('DG-312'), row('AA-075')],
  },
  {
    code: 'SAR',
    name: 'Suspicious Activity Report',
    description: 'Filed when the officer suspects an activity or an attempted transaction, including where the firm declined to start or continue a relationship. Only an officer can raise it. The law names only the Suspicious Transaction Report: this report type comes from the guidance.',
    raisedBy: 'officer_decision',
    fields: null,
    holdAfterReporting: null,
    platform: GOAML_PER_GUIDANCE,
    source: row('DG-313'),
    supportingSources: [row('AA-075'), row('AA-076')],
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
// The professional secrecy exemption from the suspicion report
// ---------------------------------------------------------------------------

/**
 * One statement of the sources on professional secrecy and the suspicion
 * report.
 * - 'exemption': when the duty to report does not apply.
 * - 'limit': what the exemption does not cover.
 * - 'not_disclosure': an act the sources say is not tipping off.
 */
export interface AeAuditorsCarveOutStatement {
  id: string
  kind: 'exemption' | 'limit' | 'not_disclosure'
  /** Plain-English statement, as the cited row gives it. */
  text: string
  source: RuleSource
  supportingSources?: RuleSource[]
}

/**
 * The professional secrecy exemption, as the sources state it and no wider.
 *
 * The engine does not apply it. A suspicion report is raised only by an
 * officer's recorded decision, and the officer reads these statements before
 * recording one. The law says "independent legal auditors", the Executive
 * Regulations say "independent statutory auditors" and the scope rule says
 * "independent accountants": no source read says whether the three are the
 * same people (open question 48). It covers the suspicion report only.
 */
export const AE_AUDITORS_REPORTING_CARVE_OUT: {
  /** The report types the exemption speaks of. No other report is covered. */
  reportTypes: readonly ['STR', 'SAR']
  /** The triggers that name it. */
  triggerIds: readonly ['suspicion.str', 'suspicion.sar']
  /** Number of the item in docs/OPEN_QUESTIONS.md. */
  openQuestion: number
  statements: AeAuditorsCarveOutStatement[]
} = {
  reportTypes: ['STR', 'SAR'],
  triggerIds: ['suspicion.str', 'suspicion.sar'],
  openQuestion: 48,
  statements: [
    {
      id: 'secrecy.exemption',
      kind: 'exemption',
      text: 'The duty to report a suspicion does not apply to an independent legal auditor where the information about the transaction was obtained in circumstances subject to professional secrecy.',
      source: row('FL-047'),
    },
    {
      id: 'secrecy.circumstances',
      kind: 'exemption',
      text: 'The Executive Regulations name the holder of the exemption as an independent statutory auditor, and the circumstances: assessing a customer\'s legal position, defending or representing the customer before courts or in arbitration or mediation, giving a legal opinion relating to judicial proceedings, including advice on starting or avoiding them, whether the information was obtained before, during or after the proceedings, or other circumstances subject to professional secrecy.',
      source: row('ER-074'),
      supportingSources: [row('DG-303')],
    },
    {
      id: 'secrecy.cannot_be_invoked_otherwise',
      kind: 'limit',
      text: 'Outside the exemption, professional secrecy, banking secrecy and contractual liability cannot be invoked against the duty to report, whatever the value involved.',
      source: row('ER-072'),
      supportingSources: [row('DG-020'), row('DG-026')],
    },
    {
      id: 'secrecy.sector_guidance_states_none',
      kind: 'limit',
      text: 'The sector guidance states no exemption. It says accountants and auditors are required to report where there are reasonable grounds to suspect, whether the transaction or activity was completed, attempted or dropped.',
      source: row('AA-075'),
      supportingSources: [row('AA-074'), row('AA-076')],
    },
    {
      id: 'secrecy.dissuading_is_not_disclosure',
      kind: 'not_disclosure',
      text: 'An attempt by an independent statutory auditor to dissuade a customer from committing an unlawful act does not count as telling the customer about a report.',
      source: row('ER-076'),
    },
  ],
}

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
    text: 'The officer has recorded a suspicion about a transaction or funds. File without delay, whatever the value, and whether the transaction was completed, attempted or dropped. Before recording the suspicion, the officer considers whether the information was obtained in circumstances subject to professional secrecy: the law exempts an independent legal auditor from the report in that case only.',
    source: row('FL-044'),
    // FL-047 and ER-074 are the exemption. ER-072 is its limit.
    supportingSources: [
      row('FL-047'),
      row('ER-071'),
      row('ER-072'),
      row('ER-074'),
      row('DG-312'),
      row('DG-308'),
      row('AA-025'),
      row('AA-074'),
      row('AA-079'),
    ],
    openQuestions: [11, 48],
  },
  {
    id: 'suspicion.sar',
    reportType: 'SAR',
    raisedBy: 'officer_decision',
    condition: { kind: 'officer_flagged_suspicion' },
    deadline: { kind: 'without_delay' },
    deadlineSource: row('DG-308'),
    text: 'The officer has recorded a suspicion about an activity or an attempted transaction, including where the firm declined to start or continue a relationship. File without delay. Before recording the suspicion, the officer considers the professional secrecy exemption, which the law gives to independent legal auditors under one condition only, as the Guidelines restate it. The law speaks of the suspicious transaction report, not of this one.',
    // The report type exists only in the guidance, so the guidance row is the
    // source and the Guidelines row on the exemption stands behind it. The
    // law and Executive Regulations rows on the exemption are in
    // AE_AUDITORS_REPORTING_CARVE_OUT.
    source: row('DG-313'),
    supportingSources: [row('DG-303'), row('AA-075'), row('AA-076'), row('AA-079')],
    openQuestions: [11, 48],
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
    supportingSources: [row('TF-020'), row('TF-079'), row('TF-043'), row('SR-068'), row('AA-012')],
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
    // TF-055 shows that Circular 2 of 2022 is addressed to auditing and
    // accounting firms.
    supportingSources: [row('TF-079'), row('TF-061'), row('TF-055'), row('SR-072')],
    openQuestions: [6, 27],
  },
]

// ---------------------------------------------------------------------------
// Sanctions and proceed rules
// ---------------------------------------------------------------------------

// The same steps as for every DNFBP the Ministry supervises, in the order
// the sources give them. Cabinet Resolution 74 of 2020 speaks of "any match".
// Circular 5 of 2021 tells a confirmed match (freeze) from a possible one
// (suspend). The sector guidance sets no step of its own: it sends
// accountants to the Executive Office guidelines (AA-011, AA-012).
const sanctionsRules: SanctionsRule[] = [
  {
    id: 'tfs.freeze_without_delay',
    onDecision: 'confirmed',
    action: 'freeze_without_delay',
    text: 'On a confirmed match, freeze the funds or assets without delay and without telling the person. The Resolution defines without delay as at once and in any case within 24 hours of the listing decision.',
    withinHours: 24,
    source: row('TF-018'),
    supportingSources: [row('TF-001'), row('TF-042'), row('SR-068'), row('DG-259'), row('AA-024')],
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
    supportingSources: [row('DG-147'), row('AA-021')],
  },
  {
    id: 'proceed.cdd_incomplete',
    kind: 'cdd_incomplete',
    text: 'Customer checks are not complete. Identity must be verified before or while a relationship is set up, and before any transaction for a customer with no relationship.',
    absolute: false,
    visibility: 'all',
    // Shown outside the officer view with its source, so the row on timing
    // is the one shown. The outright prohibition mentions a suspicious
    // transaction report and stays a supporting source.
    source: row('ER-038'),
    supportingSources: [row('ER-062'), row('AA-021')],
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
    supportingSources: [row('AA-054')],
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
 * Default weights for the ae.auditors risk factors.
 *
 * These numbers are identlayer defaults. The guidance lists risk factors and
 * gives no weights. A firm's senior management must formally approve its own
 * customer risk methodology before relying on it (DG-175: "The methodology
 * must be formally approved by senior management and communicated across all
 * relevant departments within the organisation."). The sector guidance says
 * the same of whatever method a firm uses (AA-042). Treat these as a starting
 * point for that approval, not as figures from the regulator.
 */
export const AE_AUDITORS_DEFAULT_WEIGHTS = {
  'aa.financial_profile_mismatch': 30,
  'aa.complex_or_opaque_structure': 25,
  'aa.nominee_arrangement': 25,
  'aa.control_through_third_party': 20,
  'aa.pep': 40,
  'aa.pep_domestic_or_former': 30,
  'aa.adverse_information': 25,
  'aa.high_risk_jurisdiction': 40,
  'aa.foreign_legal_person': 15,
  'aa.non_resident': 15,
  'aa.unusual_urgency_or_fees': 15,
  'aa.funds_not_traceable': 25,
  'aa.third_party_payer': 20,
  'aa.cash_payment': 20,
  'aa.cash_equivalent_payment': 20,
  'aa.virtual_asset': 20,
  'aa.funds_from_unconnected_country': 20,
  'aa.payment_high_risk_country': 40,
  'aa.non_face_to_face': 10,
  'aa.introduced_by_referral': 10,
  'aa.partial_sanctions_match': 30,
  'aa.red_flags_recorded': 25,
  'aa.suspicion_reported': 60,
} as const

export type AeAuditorsRiskFactorId = keyof typeof AE_AUDITORS_DEFAULT_WEIGHTS

/** The row that requires senior management to approve the risk methodology. */
export const AE_AUDITORS_RISK_METHODOLOGY_APPROVAL_SOURCE: RuleSource = row('DG-175')

/** The sector guidance row that says the same of an accountant's own method. */
export const AE_AUDITORS_RISK_METHODOLOGY_SECTOR_SOURCE: RuleSource = row('AA-042')

const W = AE_AUDITORS_DEFAULT_WEIGHTS

const riskFactors: RiskFactor[] = [
  // Customer factors (sector guidance, key risk factors and sector vulnerabilities).
  {
    id: 'aa.financial_profile_mismatch',
    category: 'customer',
    weight: W['aa.financial_profile_mismatch'],
    reason: "The customer's funds are out of proportion to what is known of them, such as their age, income, occupation or wealth, with no explanation.",
    condition: { kind: 'observation', code: 'financial_profile_mismatch' },
    visibility: 'all',
    source: row('AA-045'),
  },
  {
    id: 'aa.complex_or_opaque_structure',
    category: 'customer',
    weight: W['aa.complex_or_opaque_structure'],
    reason: 'Ownership runs through two or more layers of companies, or an offshore or opaque structure is recorded. The guidance names structures that make the owner hard to identify, such as unexplained shell or shelf companies, nominee or bearer shares or nominee directors, as higher risk.',
    // Two layers is an identlayer reading, as in the other packs: no row
    // gives a number of layers. The engine cannot tell whether a structure
    // has a legitimate reason, so the officer judges that.
    condition: {
      kind: 'any_of',
      conditions: [
        { kind: 'ownership_layers_at_least', layers: 2 },
        { kind: 'observation', code: 'offshore_or_opaque_structure' },
      ],
    },
    visibility: 'all',
    source: row('AA-044'),
  },
  {
    id: 'aa.nominee_arrangement',
    category: 'customer',
    weight: W['aa.nominee_arrangement'],
    reason: 'A nominee is part of the ownership. The guidance names nominees among the structures that can hide the beneficial owner.',
    condition: { kind: 'nominee_in_ownership' },
    visibility: 'all',
    source: row('AA-039'),
  },
  {
    id: 'aa.control_through_third_party',
    category: 'customer',
    weight: W['aa.control_through_third_party'],
    reason: 'Someone other than the customer appears to give the instructions or to hold actual control, without appearing as a party.',
    condition: { kind: 'observation', code: 'acts_through_third_party' },
    visibility: 'all',
    // A red flag row of the sector guidance, used here as a risk factor.
    source: row('AA-175'),
  },
  {
    id: 'aa.pep',
    category: 'customer',
    weight: W['aa.pep'],
    reason: 'A politically exposed person is involved, as the customer, an owner or a controller. The guidance counts such customers as higher risk.',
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
    source: row('AA-043'),
  },
  {
    id: 'aa.pep_domestic_or_former',
    category: 'customer',
    weight: W['aa.pep_domestic_or_former'],
    reason: 'A domestic or former politically exposed person is involved. Full enhanced checks are not automatic, but the officer must assess whether the relationship is high risk.',
    // The sector guidance makes no exception for domestic or former office
    // holders. The Executive Regulations and the Guidelines do, and the law
    // and regulations prevail over the guidance (open questions 30 and 51).
    condition: { kind: 'pep', categories: ['domestic', 'former'] },
    visibility: 'all',
    source: row('DG-228'),
  },
  {
    id: 'aa.adverse_information',
    category: 'customer',
    weight: W['aa.adverse_information'],
    reason: 'The customer is under investigation, has known criminal connections or convictions, or is the subject of adverse information in reliable public sources.',
    condition: { kind: 'observation', code: 'adverse_media' },
    visibility: 'all',
    // A red flag row of the sector guidance, used here as a risk factor. The
    // guidance asks for screening against adverse media (AA-053).
    source: row('AA-104'),
  },
  {
    id: 'aa.high_risk_jurisdiction',
    category: 'geographic',
    weight: W['aa.high_risk_jurisdiction'],
    reason: 'The customer, an owner or a controller lives in, is a national of, or is registered in a country on the high-risk country list supplied.',
    condition: { kind: 'party_country_on_high_risk_list' },
    minimumRating: {
      rating: 'high',
      text: 'Enhanced checks must be applied, in proportion to the risk, to a customer from a country the National Committee lists as high risk.',
      source: row('ER-094'),
    },
    visibility: 'all',
    source: row('AA-047'),
  },
  {
    id: 'aa.foreign_legal_person',
    category: 'customer',
    weight: W['aa.foreign_legal_person'],
    reason: 'The customer is a company or arrangement registered outside the UAE. The guidance asks firms to consider the country of origin of the customer and of the people behind it.',
    condition: { kind: 'foreign_legal_person', homeCountry: 'AE' },
    visibility: 'all',
    source: row('AA-035'),
  },
  {
    id: 'aa.non_resident',
    category: 'customer',
    weight: W['aa.non_resident'],
    reason: 'The customer does not live in the UAE. The guidance says a non-resident customer should warrant enhanced checks.',
    condition: { kind: 'non_resident', homeCountry: 'AE' },
    visibility: 'all',
    source: row('AA-067'),
  },
  {
    id: 'aa.unusual_urgency_or_fees',
    category: 'customer',
    weight: W['aa.unusual_urgency_or_fees'],
    reason: 'The customer asks for unusually fast service without a good reason, or offers unusually high fees without a clear commercial reason.',
    condition: { kind: 'observation', code: 'unusual_urgency_or_funding_pattern' },
    visibility: 'all',
    source: row('AA-051'),
  },
  // Transaction factors.
  {
    id: 'aa.funds_not_traceable',
    category: 'transaction',
    weight: W['aa.funds_not_traceable'],
    reason: 'Fees or other funds come from a source the firm has not checked, such as a foreign account or an unknown source.',
    condition: { kind: 'observation', code: 'funds_not_traceable' },
    visibility: 'all',
    source: row('AA-071'),
  },
  {
    id: 'aa.third_party_payer',
    category: 'transaction',
    weight: W['aa.third_party_payer'],
    reason: 'A payment comes from a third party, or through a complex chain of payments, without a clear reason.',
    condition: { kind: 'third_party_payer' },
    visibility: 'all',
    source: row('AA-049'),
  },
  {
    id: 'aa.cash_payment',
    category: 'transaction',
    weight: W['aa.cash_payment'],
    reason: 'A payment is made in cash. The guidance names cash that does not show the true payer among the payments that call for a closer look.',
    condition: { kind: 'payment_method', method: 'cash' },
    visibility: 'all',
    // A red flag row of the sector guidance, used here as a risk factor.
    source: row('AA-115'),
  },
  {
    id: 'aa.cash_equivalent_payment',
    category: 'transaction',
    weight: W['aa.cash_equivalent_payment'],
    reason: 'A payment is made by a method that is hard to trace, such as a postal money order, a prepaid card or a cheque endorsed by a third party.',
    condition: { kind: 'observation', code: 'paid_with_cash_equivalent' },
    visibility: 'all',
    source: row('AA-072'),
  },
  {
    id: 'aa.virtual_asset',
    category: 'transaction',
    weight: W['aa.virtual_asset'],
    reason: 'A virtual asset is used to pay, or funds were converted from or to a virtual asset. The guidance names an unusual preferred means of payment, virtual currencies among them, as calling for a closer look.',
    condition: { kind: 'virtual_asset_involved' },
    visibility: 'all',
    // A red flag row of the sector guidance, used here as a risk factor.
    source: row('AA-113'),
  },
  // Geographic factors.
  {
    id: 'aa.funds_from_unconnected_country',
    category: 'geographic',
    weight: W['aa.funds_from_unconnected_country'],
    reason: 'Funds are sent to or received from a foreign country with no apparent connection to the customer.',
    condition: { kind: 'observation', code: 'funds_from_unconnected_jurisdiction' },
    visibility: 'all',
    // A red flag row of the sector guidance, used here as a risk factor.
    source: row('AA-117'),
  },
  {
    id: 'aa.payment_high_risk_country',
    category: 'geographic',
    weight: W['aa.payment_high_risk_country'],
    reason: 'A payment comes from a country on the high-risk country list supplied.',
    condition: { kind: 'payment_country_on_high_risk_list' },
    minimumRating: {
      rating: 'high',
      text: 'Enhanced measures must be applied to any transaction related to a high-risk country.',
      source: row('DG-236'),
    },
    visibility: 'all',
    source: row('AA-047'),
  },
  // Channel factors.
  {
    id: 'aa.non_face_to_face',
    category: 'channel',
    weight: W['aa.non_face_to_face'],
    reason: 'The customer was taken on without meeting in person.',
    condition: { kind: 'non_face_to_face' },
    visibility: 'all',
    source: row('AA-036'),
  },
  {
    id: 'aa.introduced_by_referral',
    category: 'channel',
    weight: W['aa.introduced_by_referral'],
    reason: 'The customer came through a referral or an intermediary.',
    condition: { kind: 'observation', code: 'introduced_by_intermediary' },
    visibility: 'all',
    source: row('AA-036'),
  },
  // Other factors.
  {
    id: 'aa.partial_sanctions_match',
    category: 'other',
    weight: W['aa.partial_sanctions_match'],
    reason: 'A possible sanctions match is open or was recorded as a partial match.',
    condition: { kind: 'partial_sanctions_match' },
    // Officer only: it shows that a sanctions match is being considered.
    visibility: 'officer_only',
    source: row('DG-180'),
  },
  {
    id: 'aa.red_flags_recorded',
    category: 'other',
    weight: W['aa.red_flags_recorded'],
    reason: 'One or more red flags are recorded on the file. A red flag is not proof: it calls for enhanced checks or a closer look.',
    condition: { kind: 'red_flags_recorded', atLeast: 1 },
    // Officer only: a flag on the file is a step towards a report, and
    // nobody outside the officer view may learn that one is being considered.
    visibility: 'officer_only',
    source: row('AA-097'),
  },
  {
    id: 'aa.suspicion_reported',
    category: 'other',
    weight: W['aa.suspicion_reported'],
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

// Section 6 of the sector guidance and section 9.4 of the STR/SAR guidance of
// 2026 print the same list, word for word. requirements.json holds the
// STR/SAR guidance list as one row per flag and the sector guidance list as
// grouped rows (AA-098 to AA-121 and AA-168 to AA-176), so each flag cites
// its own SR row: the quote shown is then the flag itself. The groups are the
// guidance's own sub-headings. Flags follow the section they come from:
// customer behaviour (9.4.1 individuals, 9.4.2 entities) and transaction
// behaviour (9.4.3). The guidance has no geographic section.
function flags(category: RedFlagCategory, group: string, entries: [string, string | string[]][]): RedFlag[] {
  return entries.flatMap(([requirementId, text]) => {
    const source = row(requirementId)
    const texts = typeof text === 'string' ? [text] : text
    return texts.map((item, index) => ({
      id: texts.length === 1 ? `aa.flag.${requirementId}` : `aa.flag.${requirementId}.${index + 1}`,
      category,
      group,
      text: item,
      source,
    }))
  })
}

const redFlags: RedFlag[] = [
  // 9.4.1 Customer Behaviour - Individual
  ...flags('customer_behaviour', 'Concealing or disguising the identity of the beneficial owner', [
    ['SR-322', 'Companies, trusts or bearer shares are used to hide who the beneficial owner is.'],
    ['SR-323', 'Shell companies are used to place or layer the proceeds of crime.'],
    ['SR-324', 'Professional intermediaries, trustees or nominee shareholders are used to give an appearance of legitimacy or to hide the beneficial owner.'],
    ['SR-325', 'Structures of entities and arrangements across several countries are created or used to disguise the beneficial owner or to help commit an underlying offence.'],
    ['SR-326', 'The entity is owned by or affiliated with an entity set up in a country that does not require companies to report beneficial owners to a central registry.'],
    ['SR-327', 'Ownership is changed without telling the accountant.'],
    ['SR-328', 'Shelf companies or ready-made shell companies are bought or used in countries that allow them and do not require ownership information to be updated.'],
    ['SR-329', 'The person becomes defensive, evasive or hostile when asked about the source of funds, tax history, beneficial ownership or cross-border transactions.'],
  ]),
  ...flags('customer_behaviour', 'Suspicious behaviour or lack of transparency', [
    ['SR-330', 'The customer is reluctant or refuses to give personal information, or the accountant has reasonable doubt that the information given is correct or sufficient.'],
    ['SR-331', "The customer refuses to cooperate or to provide the information and documents an audit usually needs, or is unfamiliar with the details of the company's business."],
    [
      'SR-332',
      [
        'The customer is unable or refuses to explain the business activity and corporate history.',
        'The customer is unable or refuses to explain the identity of the beneficial owners.',
        'The customer is unable or refuses to explain the source of the wealth and funds.',
        'The customer is unable or refuses to explain the nature of its business dealings, mainly with parties in foreign countries.',
        'The customer is unable or refuses to explain why it conducts its activities in a certain manner.',
      ],
    ],
    ['SR-333', 'The customer actively avoids personal contact without sufficient justification.'],
    ['SR-334', 'The customer does not keep in contact after first appointing the accountant, when contact would normally be expected.'],
    ['SR-335', 'The customer is the signatory to several company accounts, especially of unrelated companies, without sufficient explanation.'],
    ['SR-336', 'The customer makes unusual requests of the accountant or its employees, including requests for secrecy.'],
    ['SR-337', 'The customer appears very concerned about, or asks detailed questions about, compliance matters such as customer checks or transaction reporting requirements.'],
    ['SR-338', 'The person claims to be self-employed, to run a cash-based business or to work in an informal sector abroad, but gives no verifiable tax filings, audited financial statements or reliable third-party verification.'],
    ['SR-339', 'The person is unable or unwilling to provide home-country tax returns, tax residency certificates or proof of tax paid on reported income.'],
    ['SR-340', 'The person often claims to be tax exempt or not required to file, without a credible legal reason.'],
    ['SR-341', 'The person asks the accountant or auditor to simplify explanations, to accept management representations without evidence, or to leave certain accounts, transactions or countries out of scope.'],
  ]),
  ...flags('customer_behaviour', 'Unusual customers and high-risk or criminal associations', [
    ['SR-342', 'The customer is under investigation, has known connections with criminals, has a history of criminal charges or convictions, or is the subject of adverse information in reliable public sources.'],
    ['SR-343', 'The customer is a politically exposed person or has family or professional ties to one.'],
    ['SR-344', 'The customer tries to improperly hide beneficial ownership from the authorities.'],
    ['SR-345', 'The customer has previously been prohibited from holding a directorship in a company.'],
    ['SR-346', 'The entity or any of its beneficial owners is on a sanctions list or an international list.'],
    ['SR-347', 'Funds come from or pass through countries with high tax secrecy, known for aggressive tax avoidance schemes, or with weak tax enforcement or transparency.'],
  ]),
  ...flags('customer_behaviour', 'Unusual timing or patterns in transactions', [
    ['SR-348', 'The customer carries out an unusual number or frequency of transactions in a relatively short time.'],
    ['SR-349', 'The customer disposes of assets under unusual conditions, or with unnecessary expense or losses, without a logical explanation.'],
    ['SR-350', 'The customer makes deposits or other payments from several accounts or sources.'],
  ]),
  // 9.4.2 Customer Behaviour - Entity
  ...flags('customer_behaviour', 'Entity customers', [
    ['SR-351', 'The entity cannot show a history or provide evidence of real activity.'],
    ['SR-352', 'The entity suddenly becomes active after a long period of dormancy, without a logical explanation.'],
    ['SR-353', 'The entity cannot be found on the internet, on business network platforms or in the public domain.'],
    ['SR-354', 'The entity is registered at an address that does not fit its profile, or that cannot be found on internet mapping services.'],
    ['SR-355', 'The entity is registered at an address also listed for many other companies or arrangements, which suggests a mailbox service.'],
    ['SR-356', 'The entity has directors or controlling shareholders who cannot be found or contacted, who appear to play no active part, or for whom there is no evidence that they authorised transactions.'],
    ['SR-357', 'The entity has directors, controlling shareholders or beneficial owners who also represent other legal persons or arrangements, which suggests professional nominees.'],
    ['SR-358', 'The entity has an unusually large number of beneficiaries and other controlling interests, or has authorised many signatories for the transaction, without sufficient explanation.'],
    ['SR-359', 'The entity is not normally cash intensive but appears to hold substantial amounts of unexplained cash.'],
    ['SR-360', 'The entity provides falsified records or counterfeit documents.'],
    ['SR-361', 'The entity is owned by or affiliated with an entity set up in a country with weak or absent anti-money laundering laws.'],
    ['SR-362', 'The entity moves its registration or domicile from another country with no evidence of genuine economic activity in the country of origin.'],
    ['SR-363', 'The customer asks for shortcuts, or for the work to be finished in an unreasonably short time, and is ready to pay much higher fees than usual in exchange.'],
    ['SR-364', "The customer's requested or preferred means of payment is unusual, such as precious metals or stones, virtual currencies or other unconventional methods."],
    ['SR-365', 'The same people manage several entities that move funds among themselves with no matching commercial activity.'],
  ]),
  // 9.4.3 Transaction Behaviour
  ...flags('transaction_behaviour', 'Concealing the source of funds', [
    ['SR-366', 'There are unexplained last-minute changes to the identity of the parties, to the amount or terms, or to the financing or the means of payment, such as cash replacing an arranged mortgage.'],
    ['SR-367', 'The transaction involves cash or negotiable instruments that do not state the true payer, especially where the amount is significant against the total value.'],
    ['SR-368', 'The person describes funds as coming from family, friends or community networks, without formal documents.'],
  ]),
  ...flags('transaction_behaviour', 'Suspicious use of investment schemes or financial instruments', [
    ['SR-369', 'The transaction is financed by a third party that is not a financial institution, with no logical explanation or commercial justification.'],
    ['SR-370', 'Loans or other financing come from private third parties without adequate supporting agreements, collateral, or regular interest or principal repayments.'],
    ['SR-371', 'Assets bought with cash are used as collateral for a loan within a short time.'],
    ['SR-372', 'A third party with no apparent connection or legitimate explanation funds the transaction or the fees.'],
    ['SR-373', 'The person puts substantial amounts into UAE entities as shareholder loans, capital contributions, advances or related-party funding, without clear loan agreements, repayment terms or economic justification.'],
  ]),
  ...flags('transaction_behaviour', 'Unusual transaction frequency or structure', [
    ['SR-374', 'Funds are sent to or received from a foreign country with no apparent connection to the customer, or to or from high-risk countries.'],
    ['SR-375', 'Several transactions appear to be linked, or involve the same parties or people with links to one another, such as family or business ties, the same nationality, a shared address or the same representatives.'],
    ['SR-376', 'A recently incorporated company has a significant increase in capital, or successive capital contributions over a short time, with no logical explanation.'],
    ['SR-377', 'Personal funds are passed through corporate accounts and then used for personal spending or to buy assets.'],
  ]),
  ...flags('transaction_behaviour', 'Suspicious relationships and pressures', [
    ['SR-378', 'Transactions involve family members of one or more of the parties without a legitimate business reason.'],
    ['SR-379', 'Transactions appear to involve parties with a questionable connection, or raise doubts the customer cannot sufficiently explain.'],
    ['SR-380', 'Frequent or high-value transactions take place between a small number of related people or entities.'],
    ['SR-381', 'Payments to or from third parties are requested without a substantiating reason or a matching transaction.'],
    ['SR-382', 'Powers of attorney or other delegations are used without explanation.'],
    ['SR-383', 'Transactions appear to be directed by someone who is not a formal party to them and is not a formal legal representative.'],
    ['SR-384', "The person's income, occupation or business in their home country does not fit the level of assets or capital investment seen in the UAE."],
    ['SR-385', 'The person often uses relatives, employees, business partners or offshore contacts to make payments or hold assets on their behalf.'],
    ['SR-386', 'The person avoids appearing as the direct counterparty in transactions although they hold actual control.'],
  ]),
  ...flags('transaction_behaviour', 'Irregularities in contracts or agreements', [
    ['SR-387', 'The same parties appear in several different transactions over a short time, or transfers between the parties run over an unusually long contractual period.'],
    ['SR-388', 'Contracts have terms that are unusual or that make no business sense for the parties.'],
    ['SR-389', "The choice of accountant is unreasonable given the accountant's size, location or specialisation, with no clear explanation."],
    ['SR-390', 'The customer has changed accountant several times in a short space of time without a legitimate reason.'],
  ]),
  ...flags('transaction_behaviour', 'Transactions that do not make economic sense', [
    ['SR-391', 'A person appointed as director, signatory or other authorised representative of the entity does not appear to have the competence or suitability the role needs.'],
    ['SR-392', 'Assets are bought and sold rapidly without a commercial reason, which may be layering.'],
  ]),
  ...flags('transaction_behaviour', 'Other transaction pattern red flags', [
    ['SR-393', 'Transactions are made from a business account but appear to involve personal purchases or sales, or public finances.'],
    ['SR-394', 'Transactions follow complicated routes or use corporate structures across several countries, without sufficient explanation or trade records.'],
    ['SR-395', "Transactions involve foundations, cultural or leisure associations or non-profit organisations, and do not match the organisation's goals."],
    ['SR-396', 'The explanations given for the commercial purpose of foreign transactions are inconsistent.'],
    ['SR-397', 'The customer claims to export technical equipment but has no manufacturing capacity.'],
    ['SR-398', 'Financial statements show payments to unknown suppliers in high-risk countries.'],
    ['SR-399', 'The customer refuses to give end-use or end-user information, customs documents or the names of supply chain partners.'],
  ]),
]

// ---------------------------------------------------------------------------
// Retention
// ---------------------------------------------------------------------------

// The general rule of the Executive Regulations, read as in the real estate
// pack (open question 31). The sector guidance repeats five years and lists
// four of the events: the end of the relationship, the completion of a
// one-off transaction, a final judgment and the dissolution of the entity.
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
  supportingSources: [row('DG-343'), row('AA-027'), row('AA-026')],
  extension: {
    text: 'An authority may require a longer period for specific customers, transactions or categories.',
    source: row('DG-344'),
  },
}

// ---------------------------------------------------------------------------
// Expectations by kind of work
// ---------------------------------------------------------------------------

/**
 * Something the sector guidance expects of an accountant in a kind of work.
 * - 'before_acceptance': to settle before the work is taken on or continued.
 * - 'monitoring': to watch for while the work runs.
 * - 'governance': internal review and oversight.
 */
export interface AeAuditorsEngagementExpectation {
  id: string
  kind: 'before_acceptance' | 'monitoring' | 'governance'
  /**
   * How strongly the cited row puts it, in its own words.
   * - 'must': the row says "must".
   * - 'should': the row says "should".
   * - 'example': the row is one of the examples the guidance gives of how a
   *   firm "may" do something it should do. Not a duty in itself.
   */
  strength: 'must' | 'should' | 'example'
  /** Plain-English statement of the expectation, as the cited row gives it, no stronger. */
  text: string
  source: RuleSource
}

/**
 * What the sector guidance expects beyond the checks the engine runs. The
 * pack types have no place for these and the engine does not evaluate them:
 * the officer confirms them (open question 47). Every entry cites its row.
 * The guidance does not tie them to the five activities of the scope rule.
 * Most are "should" or examples in the guidance, and the texts keep that.
 */
export const AE_AUDITORS_ENGAGEMENT_EXPECTATIONS: AeAuditorsEngagementExpectation[] = [
  {
    id: 'refuse_or_exit',
    kind: 'before_acceptance',
    strength: 'must',
    text: 'The firm must refuse or end a relationship where beneficial ownership or the source or origin of funds cannot be reasonably verified, or where sanctions or proliferation financing risks cannot be reduced.',
    source: row('AA-065'),
  },
  {
    id: 'higher_risk_work',
    kind: 'governance',
    strength: 'should',
    text: 'Work that involves company structuring, complex cross-border arrangements, liquidation or insolvency linked to unexplained wealth, or non-routine financial transactions should get closer scrutiny and management oversight.',
    source: row('AA-069'),
  },
  {
    id: 'document_authenticity',
    // While the work runs: the row speaks of the approval or opinion itself.
    kind: 'monitoring',
    strength: 'should',
    text: 'When approving or giving an opinion on an acquisition, disposal, transfer or financing of an entity or arrangement, the firm should pay particular attention to whether the documents and financial instruments are authentic.',
    source: row('AA-066'),
  },
  {
    id: 'scrutinise_records',
    kind: 'monitoring',
    strength: 'should',
    text: "Documents and accounts the customer supplies should get an appropriate level of scrutiny. The guidance gives as best practice checking them for consistency and escalating where records appear backdated, fabricated, commercially inconsistent or at odds with what is known of the customer's business.",
    source: row('AA-094'),
  },
  {
    id: 'customer_own_checks',
    kind: 'monitoring',
    strength: 'should',
    text: "A firm is not required to examine every counterparty of a customer during standard audit work, but should, when relevant, assess whether the customer's own due diligence is sufficient and properly carried out.",
    source: row('AA-059'),
  },
  {
    id: 'ownership_changes',
    kind: 'monitoring',
    strength: 'example',
    text: 'An example the guidance gives of reasonable monitoring: watching changes in ownership, dividend payments, capital contributions, lending and borrowing and powers of attorney for signs of who really owns or controls the customer.',
    source: row('AA-073'),
  },
  {
    id: 'transactions_against_profile',
    kind: 'monitoring',
    strength: 'should',
    text: 'The firm should make reasonable efforts to examine the nature, size, frequency and consistency of the transactions the customer is involved in.',
    source: row('AA-070'),
  },
  {
    id: 'fee_sources',
    kind: 'monitoring',
    strength: 'example',
    text: 'An example the guidance gives of reasonable monitoring: when collecting fees or expenses, making sure the funds come from sources the firm has checked, and not from third parties, foreign accounts or unknown sources.',
    source: row('AA-071'),
  },
  {
    id: 'fee_payment_methods',
    kind: 'monitoring',
    strength: 'example',
    text: "An example the guidance gives of reasonable monitoring: making sure the way fees are paid fits the customer's profile and is not one that could disguise where the funds come from, such as cash, postal money orders, prepaid cards, cheques endorsed by a third party or cryptocurrencies.",
    source: row('AA-072'),
  },
  {
    id: 'escalation_and_record',
    kind: 'governance',
    strength: 'should',
    text: 'The firm should escalate issues to senior management regularly, and document and review decisions on higher-risk customers or work.',
    source: row('AA-092'),
  },
]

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
    affects: ['hrc.high_risk_country', 'aa.high_risk_jurisdiction', 'aa.payment_high_risk_country', 'HRC', 'HRCA'],
  },
  {
    openQuestion: 13,
    text: 'The circular tells businesses to take the lists from the latest FATF publications and names no address or format. They reach the engine through the same supplied country list.',
    affects: ['aa.high_risk_jurisdiction', 'aa.payment_high_risk_country'],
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
    affects: ['source_of_wealth', 'aa.pep', 'aa.pep_domestic_or_former'],
  },
  {
    openQuestion: 31,
    text: 'The Executive Regulations and the Guidelines list different events that start the five years, and the sector guidance lists four of them. The pack takes the latest of all six, which never shortens the period.',
    affects: ['ae.auditors.retention'],
  },
  {
    openQuestion: 32,
    text: 'Cabinet Resolution 74 of 2020 and the circulars of 2021 and 2022 were issued under the earlier law. The 2025 law keeps them in force so far as they do not conflict with it. No source read says whether any has been replaced.',
    affects: ['CNMR', 'PNMR', 'tfs.confirmed_match_report', 'tfs.partial_match_report'],
  },
  {
    openQuestion: 34,
    text: 'The Executive Regulations require the supervisor to approve the compliance officer before the appointment. Only the Guidelines say the approval is written.',
    affects: ['ae.auditors.compliance_officer'],
  },
  {
    openQuestion: 35,
    text: 'The Executive Office guidance on targeted financial sanctions has not been read. The sector guidance says it governs every operational step of screening, freezing and reporting. It may settle what the two sanctions reports contain and when a confirmed match is reported.',
    affects: ['CNMR', 'PNMR', 'screening'],
  },
  {
    openQuestion: 47,
    text: 'The Executive Regulations bring an accountant under the rules for five activities. Audit, bookkeeping, tax work and advice are not in the list, and no source read says whether an audit-only engagement is covered. The engine was built around a property deal and does not record which activity an engagement involves: it runs the same checks on every customer recorded. What the guidance expects by kind of work is listed with its rows and is not evaluated: the officer confirms it. Signs of falsified records can only be recorded as red flags.',
    affects: ['scope.independent_accountants', 'aa.red_flags_recorded'],
  },
  {
    openQuestion: 48,
    text: 'The law exempts "independent legal auditors" from the suspicion report where the information is subject to professional secrecy. The Executive Regulations say "independent statutory auditors" and the scope rule says "independent accountants". No source read says whether an accountant who is not an auditor is covered, or which audit information is subject to professional secrecy. The engine never applies the exemption: the officer reads it before recording a suspicion. It is not applied to any other report. Needs legal advice.',
    affects: ['suspicion.str', 'suspicion.sar', 'STR', 'SAR'],
  },
  {
    openQuestion: 49,
    text: 'The sector guidance says to refuse or exit where the source of funds cannot be reasonably verified, without listing it as a check on every customer in so many words. The Executive Regulations ask for it where necessary and as an enhanced measure. The pack takes the stricter reading, and verifies every customer whatever the amount.',
    affects: ['source_of_funds', 'identity'],
  },
  {
    openQuestion: 50,
    text: 'The glossary of the sector guidance says cash equivalents count toward a threshold of 55,000 dirhams "for covered transactions". No rule of the guidance or of the Executive Regulations sets an amount for accountants, and the glossary of the dealers guidance has the same sentence. The pack holds no amount: none in scope, no sector report and no trigger by value.',
    affects: ['scope.independent_accountants', 'aa.cash_equivalent_payment'],
  },
  {
    openQuestion: 51,
    text: 'The sector guidance says politically exposed persons are higher risk and that non-resident customers and intermediaries with an unclear role should warrant enhanced checks. The Executive Regulations make enhanced measures fixed for foreign politically exposed persons only. The pack scores a non-resident, a foreign legal person and a referred customer and does not force the rating to high. The officer should consider enhanced checks whenever one of these factors applies.',
    affects: ['aa.non_resident', 'aa.foreign_legal_person', 'aa.introduced_by_referral', 'aa.pep', 'aa.pep_domestic_or_former', 'source_of_wealth'],
  },
]

// ---------------------------------------------------------------------------
// The pack
// ---------------------------------------------------------------------------

/** Independent accountants and auditors. */
export const aeAuditors: SectorPack = {
  id: 'ae.auditors',
  status: 'built',
  jurisdiction: 'AE',
  supervisor: {
    name: 'Ministry of Economy and Tourism',
    shortName: 'MoET',
    scope: 'Mainland and commercial free zones only. Firms in the DIFC and ADGM have other supervisors and need a different pack.',
    // Only the guidance names the Ministry as the supervisor of this sector.
    source: row('DG-001'),
    supportingSources: [row('GA-002'), row('AA-005')],
  },
  scope,
  complianceOfficer,
  version: '0.1.0',
  effectiveDate: '2026-12-09',
  colourToken: 'rose',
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
    GUIDANCE_DOCUMENTS['iaa-supplemental'],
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
