// ae.real_estate: real estate agents and brokers supervised by the Ministry of
// Economy and Tourism (mainland and commercial free zones only).
//
// Every rule cites a row of docs/regulatory/requirements.json through g(),
// or is marked unconfirmed() with an open question number. Flag and reason
// texts are plain-English restatements of the cited row. Where the sources
// are silent the pack says so in `gaps` and does not fill the hole.

import { guidance as g, GUIDANCE_DOCUMENTS } from './guidance-rows'
import type {
  DealScope,
  PackGap,
  ProceedRule,
  RedFlag,
  RedFlagCategory,
  ReportTrigger,
  ReportTypeDef,
  RequiredCheck,
  RetentionRule,
  RiskFactor,
  RuleSource,
  SanctionsRule,
  ScreeningList,
  SectorPack,
} from './types'

function unconfirmed(openQuestion: number, note: string): RuleSource {
  return { kind: 'unconfirmed', openQuestion, note }
}

/** The cash threshold for the Real Estate Activity Report, in AED (RE-112). */
export const REAR_CASH_THRESHOLD_AED = 55_000

/** A person holding this percentage or more is a beneficial owner (DG-202). */
export const BENEFICIAL_OWNER_THRESHOLD_PERCENT = 25

/** The REAR applies to the sale or purchase of freehold property (RE-112). */
const FREEHOLD_SCOPE: DealScope = {
  dealTypes: ['sale', 'purchase'],
  tenures: ['freehold'],
  unknownTenureTreatedAs: 'freehold',
}

// ---------------------------------------------------------------------------
// Required checks
// ---------------------------------------------------------------------------

/**
 * The two lists the guidance names as the minimum (RE-026). The official
 * source and format of the UAE list is open question 7, so no address is given.
 */
export const AE_MANDATORY_SCREENING_LISTS: ScreeningList[] = [
  { id: 'ae_terrorist_lists', name: 'UAE terrorist lists' },
  { id: 'unsc_consolidated', name: 'UN Security Council consolidated sanctions list' },
]

const identityCheck: RequiredCheck = {
  id: 'identity',
  appliesWhen: 'always',
  text: 'Verify the identity of every party on both sides of the deal before the relationship starts.',
  spec: { kind: 'identity_verification' },
  source: g('RE-015'),
}

const representativeCheck: RequiredCheck = {
  id: 'representatives',
  appliesWhen: 'always',
  text: 'Identify and verify anyone acting on behalf of a party.',
  spec: { kind: 'representative_verification' },
  source: g('DG-192'),
}

const screeningCheck: RequiredCheck = {
  id: 'screening',
  appliesWhen: 'always',
  text: 'Screen the party, its beneficial owners and other relevant parties against at least the UAE terrorist lists and the UN Security Council consolidated list, before the relationship starts or any transaction goes ahead.',
  spec: { kind: 'sanctions_screening', requiredLists: AE_MANDATORY_SCREENING_LISTS },
  // RE-026 names the two minimum lists but speaks only of customers and
  // transactions. RE-052 is the row that extends screening to beneficial
  // owners and relevant parties, and sets the timing.
  source: g('RE-026'),
  supportingSources: [g('RE-052')],
}

const sourceOfFundsCheck: RequiredCheck = {
  id: 'source_of_funds',
  appliesWhen: 'always',
  text: 'Verify the source of funds. This applies to every property transaction, not only higher-risk ones.',
  spec: { kind: 'source_of_funds' },
  source: g('RE-030'),
}

const sourceOfWealthCheck: RequiredCheck = {
  id: 'source_of_wealth',
  appliesWhen: 'high_risk_or_pep',
  text: 'Verify the source of wealth for a high-risk customer, and for a politically exposed person. For a domestic or former politically exposed person this applies once the officer has assessed the relationship as high risk.',
  // DG-220 covers high-risk customers. DG-226 covers politically exposed
  // persons. DG-228 says full enhanced checks are not automatic for domestic
  // and former ones, so those two categories are left out of pepCategories.
  spec: {
    kind: 'source_of_wealth',
    pepCategories: ['foreign', 'international_organisation', 'family_or_close_associate', 'unspecified'],
  },
  source: g('DG-220'),
  supportingSources: [g('DG-226'), g('DG-228')],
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
  source: g('DG-202'),
}

const seniorManagingOfficialCheck: RequiredCheck = {
  id: 'senior_managing_official',
  appliesWhen: 'always',
  text: 'Where nobody meets the ownership or control threshold, identify and verify the senior managing official.',
  spec: { kind: 'senior_managing_official' },
  source: g('DG-203'),
}

const nomineeCheck: RequiredCheck = {
  id: 'nominees',
  appliesWhen: 'always',
  text: 'Where a nominee holds shares or a directorship, identify and verify both the nominee and the owner behind them.',
  spec: { kind: 'nominee_disclosure' },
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
  source: g('DG-204'),
}

// ---------------------------------------------------------------------------
// Report types
// ---------------------------------------------------------------------------

const reportTypes: ReportTypeDef[] = [
  {
    code: 'REAR',
    name: 'Real Estate Activity Report',
    description: 'A threshold report for qualifying freehold property deals. It is due whether or not anything looks suspicious.',
    raisedBy: 'engine_trigger',
    fields: null,
    holdAfterReporting: null,
    source: g('RE-111'),
  },
  {
    code: 'STR',
    name: 'Suspicious Transaction Report',
    description: 'Filed when the officer suspects a transaction. Only an officer can raise it.',
    raisedBy: 'officer_decision',
    fields: null,
    holdAfterReporting: null,
    source: g('DG-312'),
  },
  {
    code: 'SAR',
    name: 'Suspicious Activity Report',
    description: 'Filed when the officer suspects an activity or an attempted transaction. Only an officer can raise it.',
    raisedBy: 'officer_decision',
    fields: null,
    holdAfterReporting: null,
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
    source: g('DG-317'),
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
    source: g('DG-318'),
  },
  {
    code: 'CNMR',
    name: 'CNMR',
    description: 'Named in the Guidelines as a report the compliance officer files. The sources read do not expand the name or say when, how or with what content it is filed.',
    raisedBy: 'officer_decision',
    fields: null,
    holdAfterReporting: null,
    source: g('DG-094'),
  },
  {
    code: 'PNMR',
    name: 'PNMR',
    description: 'Named in the Guidelines as a report the compliance officer files. The sources read do not expand the name or say when, how or with what content it is filed.',
    raisedBy: 'officer_decision',
    fields: null,
    holdAfterReporting: null,
    source: g('DG-094'),
  },
  {
    code: 'AIF',
    name: 'Additional Information File without Transactions',
    description: 'A reply to an FIU request for more information on a filed STR or SAR, without transaction details.',
    raisedBy: 'fiu_request',
    fields: null,
    holdAfterReporting: null,
    source: g('DG-314'),
  },
  {
    code: 'AIFT',
    name: 'Additional Information File with Transactions',
    description: 'A reply to an FIU request for more information on a filed STR or SAR, with transaction details.',
    raisedBy: 'fiu_request',
    fields: null,
    holdAfterReporting: null,
    source: g('DG-315'),
  },
  {
    code: 'RFI',
    name: 'Request for Information',
    description: 'A reply to an FIU request sent to several businesses, not only the one that reported.',
    raisedBy: 'fiu_request',
    fields: null,
    holdAfterReporting: null,
    source: g('DG-316'),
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
    deadline: null,
    text: 'Sale or purchase of freehold property where cash of AED 55,000 or more is paid, in one payment or several.',
    source: g('RE-112'),
    openQuestions: [3, 4, 26],
  },
  {
    id: 'rear.virtual_asset_payment',
    reportType: 'REAR',
    raisedBy: 'engine',
    condition: { kind: 'payment_method', method: 'virtual_asset', scope: FREEHOLD_SCOPE },
    deadline: null,
    text: 'Sale or purchase of freehold property where any part of the price is paid in a virtual asset. There is no minimum amount.',
    source: g('RE-113'),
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
    source: g('RE-114'),
    openQuestions: [4],
  },
  {
    id: 'hrc.high_risk_country',
    reportType: 'HRC',
    raisedBy: 'engine',
    condition: { kind: 'high_risk_country_link' },
    // The Guidelines give a hold after reporting, not a filing deadline.
    deadline: null,
    text: 'A transaction related to a high-risk country as defined by the National Committee. The country list is supplied to the engine with its date and source.',
    source: g('DG-317'),
    openQuestions: [12, 28],
  },
  {
    id: 'suspicion.str',
    reportType: 'STR',
    raisedBy: 'officer_decision',
    condition: { kind: 'officer_flagged_suspicion' },
    deadline: { kind: 'without_delay' },
    deadlineSource: g('DG-308'),
    text: 'The officer has recorded a suspicion about a transaction. File without delay.',
    source: g('DG-312'),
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
    deadline: { kind: 'without_delay' },
    deadlineSource: g('DG-260'),
    text: 'The officer has confirmed a sanctions match. A report is due without delay.',
    source: unconfirmed(
      6,
      'The Guidelines require a report to the FIU without delay after a match (DG-260) and name CNMR once in a list (DG-094). No source read says that a confirmed match is reported as a CNMR, to whom, or with what content.',
    ),
    openQuestions: [6],
  },
  {
    id: 'tfs.partial_match_report',
    reportType: 'PNMR',
    raisedBy: 'officer_decision',
    condition: { kind: 'sanctions_match_decision', decision: 'partial' },
    deadline: { kind: 'business_days', days: 5, from: 'officer_decision' },
    text: 'The officer has recorded a partial name match. The brief asks for a report within five business days.',
    source: unconfirmed(
      5,
      'The five business day deadline for a partial name match is in the build brief and in none of the sources read. The Guidelines place sanctions procedure in EOCN guidance, which has not been read.',
    ),
    openQuestions: [5, 6],
  },
]

// ---------------------------------------------------------------------------
// Sanctions and proceed rules
// ---------------------------------------------------------------------------

const sanctionsRules: SanctionsRule[] = [
  {
    id: 'tfs.freeze_without_delay',
    onDecision: 'confirmed',
    action: 'freeze_without_delay',
    text: 'On a confirmed match, freeze the funds or assets at once and without telling the customer.',
    source: g('DG-259'),
  },
  {
    id: 'tfs.do_not_proceed',
    onDecision: 'confirmed',
    action: 'do_not_proceed',
    text: 'On a confirmed match, the transaction must not go ahead.',
    source: g('DG-260'),
  },
]

const proceedRules: ProceedRule[] = [
  {
    id: 'proceed.high_rating_needs_enhanced_checks',
    kind: 'high_rating_needs_enhanced_checks',
    text: 'The risk rating is high. Record enhanced checks before a decision to proceed.',
    absolute: false,
    visibility: 'all',
    source: g('DG-147'),
  },
  {
    id: 'proceed.cdd_incomplete',
    kind: 'cdd_incomplete',
    text: 'Customer checks are not complete. They must be finished before any transaction goes ahead.',
    absolute: false,
    visibility: 'all',
    source: g('RE-064'),
  },
  {
    id: 'proceed.anonymity_enhanced_payment',
    kind: 'anonymity_enhanced_payment',
    text: 'A payment uses a mixer, a privacy coin or another anonymity-enhancing technology. Deals paid this way are barred where the owner of the funds cannot be determined.',
    absolute: true,
    visibility: 'all',
    source: g('DG-222'),
  },
  {
    id: 'proceed.confirmed_sanctions_match',
    kind: 'confirmed_sanctions_match',
    text: 'A sanctions match is confirmed. The transaction must not go ahead.',
    absolute: true,
    visibility: 'officer_only',
    source: g('DG-260'),
  },
  {
    id: 'proceed.sanctions_match_unresolved',
    kind: 'sanctions_match_unresolved',
    text: 'A possible sanctions match has not been ruled on. The guidance asks for screening before any transaction goes ahead, so the match needs an officer to record a decision first.',
    absolute: false,
    visibility: 'officer_only',
    source: g('RE-052'),
  },
  {
    id: 'proceed.high_risk_country_hold',
    kind: 'high_risk_country_hold',
    text: 'A high-risk country report applies. The transaction may only go ahead three working days after the report, and only if the FIU does not object.',
    absolute: false,
    visibility: 'officer_only',
    source: g('DG-317'),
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
      text: 'Enhanced measures must be applied to any customer related to a high-risk country.',
      source: g('DG-236'),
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
    visibility: 'all',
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
// Retention
// ---------------------------------------------------------------------------

const retention: RetentionRule = {
  years: 5,
  from: 'latest_of',
  events: [
    { kind: 'relationship_ended', text: 'The business relationship ended or the customer account was closed.' },
    { kind: 'occasional_transaction_completed', text: 'A one-off transaction was completed.' },
    { kind: 'inspection_completed', text: 'A supervisory inspection was completed.' },
    { kind: 'final_judgment', text: 'A court issued a final judgment.' },
    { kind: 'entity_dissolved', text: 'The company or arrangement was dissolved, liquidated or ended.' },
  ],
  text: 'Keep records for at least five years from the latest of the five events.',
  source: g('DG-343'),
  extension: {
    text: 'An authority may require a longer period for specific customers, transactions or categories.',
    source: g('DG-344'),
  },
}

// ---------------------------------------------------------------------------
// Gaps
// ---------------------------------------------------------------------------

const gaps: PackGap[] = [
  {
    openQuestion: 2,
    text: 'MoE Circular 05/2022 on the Real Estate Activity Report could not be read. The pack holds no filing platform and no document list for it.',
    affects: ['REAR'],
  },
  {
    openQuestion: 3,
    text: 'The guidance does not define how several cash payments are linked. All cash payments on the same deal are added up, with no time window. Cash across different deals is not added up.',
    affects: ['rear.cash'],
  },
  {
    openQuestion: 4,
    text: 'No source read gives a deadline for the Real Estate Activity Report. Deadline not confirmed.',
    affects: ['rear.cash', 'rear.virtual_asset_payment', 'rear.virtual_asset_conversion'],
  },
  {
    openQuestion: 5,
    text: 'The five business day deadline for a partial name match is not in any source read.',
    affects: ['tfs.partial_match_report'],
  },
  {
    openQuestion: 6,
    text: 'The sources name CNMR and PNMR once and say nothing about when, by whom or with what content they are filed. They have no fields.',
    affects: ['CNMR', 'PNMR', 'tfs.confirmed_match_report', 'tfs.partial_match_report'],
  },
  {
    openQuestion: 7,
    text: 'The official source and format of the UAE terrorist lists is not given in the sources read.',
    affects: ['screening'],
  },
  {
    openQuestion: 9,
    text: 'No source read mentions a goAML XML schema for any report type.',
    affects: ['REAR', 'STR', 'SAR', 'HRC', 'HRCA', 'CNMR', 'PNMR'],
  },
  {
    openQuestion: 10,
    text: 'The fields each goAML form requires are not in the public sources. Report types carry no fields.',
    affects: ['REAR', 'STR', 'SAR', 'HRC', 'HRCA', 'CNMR', 'PNMR', 'AIF', 'AIFT', 'RFI'],
  },
  {
    openQuestion: 11,
    text: 'A suspicious transaction or activity report is due "without delay". The sources give no number of days, so there is no countdown.',
    affects: ['suspicion.str', 'suspicion.sar'],
  },
  {
    openQuestion: 12,
    text: 'The high-risk country list is not shipped. The engine needs a dated list with its source, and reports a gap when none is supplied.',
    affects: ['hrc.high_risk_country', 're.high_risk_jurisdiction', 're.payment_high_risk_country', 'HRC', 'HRCA'],
  },
  {
    openQuestion: 13,
    text: 'The source for the FATF lists is not confirmed. They reach the engine through the same supplied country list.',
    affects: ['re.high_risk_jurisdiction', 're.payment_high_risk_country'],
  },
  {
    openQuestion: 14,
    text: 'Whether the console tracks FIU requests (AIF, AIFT, RFI) awaits a decision. The report types exist with no trigger.',
    affects: ['AIF', 'AIFT', 'RFI'],
  },
  {
    openQuestion: 15,
    text: 'The guidance does not define "connected counterparties". The pack takes the stricter reading: every party on both sides is verified.',
    affects: ['identity'],
  },
  {
    openQuestion: 17,
    text: 'Every rule cites guidance. The law and its Executive Regulations have not been read, and the Guidelines say the law prevails.',
    affects: ['ae.real_estate'],
  },
  {
    openQuestion: 26,
    text: 'The guidance says "the amount is AED 55,000 or more" without saying whether it means the cash paid or the value of the deal. The engine reads it as the cash paid and asks the officer to confirm whenever cash below the threshold is paid on a freehold deal.',
    affects: ['rear.cash'],
  },
  {
    openQuestion: 27,
    text: 'The sources do not define "working days" for the three-working-day hold or name a holiday calendar. The engine counts Monday to Friday unless told otherwise, and knows only the holidays it is given.',
    affects: ['HRC', 'HRCA', 'proceed.high_risk_country_hold', 'tfs.partial_match_report'],
  },
  {
    openQuestion: 28,
    text: 'The guidance does not say what makes a transaction "related to" a high-risk country. The engine counts a payment from a listed country, and a party who lives in, is a national of, or is registered in one. Where the only link is a party, the officer should confirm.',
    affects: ['hrc.high_risk_country'],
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
    source: g('DG-001'),
  },
  version: '0.1.0',
  effectiveDate: '2026-12-08',
  colourToken: 'lagoon',
  sources: [GUIDANCE_DOCUMENTS['dnfbp-guidelines'], GUIDANCE_DOCUMENTS['re-supplemental']],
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
