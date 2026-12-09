// Inputs and outputs of the engine. Everything is plain data. Dates are ISO
// calendar dates ('2026-12-08'). The engine never reads the clock: any date it
// needs is an argument.

import type {
  ArrangementRole,
  ControlBasis,
  DeadlineRule,
  DealType,
  ObservationCode,
  PartyKind,
  PaymentMethod,
  PepCategory,
  ReportTypeCode,
  RuleSource,
  StatedDeadline,
  Tenure,
  VirtualAssetConversion,
} from '../sectors/types'

/** ISO calendar date, for example '2026-12-08'. */
export type IsoDate = string

/** A pointer to the evidence behind a fact, for example an event id. */
export type EvidenceRef = string

/** Something the engine could not settle. Shown to the officer, never hidden. */
export interface EngineGap {
  code: string
  text: string
  /** Number of the item in docs/OPEN_QUESTIONS.md, when the gap is a regulatory unknown. */
  openQuestion?: number
}

export interface DealInput {
  id: string
  type: DealType
  tenure: Tenure
  priceAed?: number
}

export interface PaymentInput {
  id: string
  dealId: string
  method: PaymentMethod
  amountAed: number
  paidOn?: IsoDate
  payerPartyId?: string
  thirdPartyPayer?: boolean
  virtualAssetConversion?: VirtualAssetConversion
  /** True when a mixer, privacy coin or other anonymity-enhancing technology is used. */
  anonymityEnhanced?: boolean
  /** ISO 3166-1 alpha-2 code of the country the funds come from, when known. */
  originCountry?: string
}

/**
 * A dated, sourced list of high-risk countries. The engine ships none and
 * loads none: the caller passes one (open question 12). Dated data for the
 * jurisdictions a MoET circular names is in sectors/data.
 */
export interface CountryList {
  /** ISO 3166-1 alpha-2 codes. */
  countries: string[]
  asOf: IsoDate
  sourceName: string
  sourceUrl: string
}

// ---------------------------------------------------------------------------
// Parties and ownership
// ---------------------------------------------------------------------------

export interface PepStatus {
  category: PepCategory
  evidenceRefs?: EvidenceRef[]
}

export interface PartyNode {
  id: string
  kind: PartyKind
  displayName?: string
  identityVerified: boolean
  /** Ids of the screening lists the party has been screened against. */
  screening?: { listsCovered: string[]; completedOn?: IsoDate }
  sourceOfFunds?: { verified: boolean }
  sourceOfWealth?: { verified: boolean }
  /** True when the current risk rating is high. */
  highRisk?: boolean
  pep?: PepStatus
  residenceCountry?: string
  nationalityCountry?: string
  incorporationCountry?: string
  onboardingChannel?: 'face_to_face' | 'non_face_to_face'
  /** For an arrangement whose beneficiaries are named as a class, not as people. */
  beneficiaryClassRecorded?: boolean
}

export type PartyLinkRole =
  | 'owner'
  | 'shareholder'
  | 'director'
  | 'signatory'
  | 'representative'
  | 'senior_managing_official'
  | ArrangementRole

/** `holderId` owns, controls or acts for `entityId`. */
export interface PartyLink {
  id: string
  entityId: string
  holderId: string
  role: PartyLinkRole
  ownershipPercent?: number
  controlBasis?: ControlBasis
  isNominee?: boolean
  /** The party the nominee holds for. */
  nomineeForId?: string
}

/** A customer and everyone recorded behind it. Links may form loops: the engine copes. */
export interface PartyGraph {
  rootId: string
  parties: PartyNode[]
  links: PartyLink[]
}

// ---------------------------------------------------------------------------
// Decisions recorded by an officer
// ---------------------------------------------------------------------------

export interface SuspicionDecision {
  kind: 'suspicion'
  id: string
  reportType: 'STR' | 'SAR'
  officerUserId: string
  decidedOn: IsoDate
}

export interface SanctionsMatchDecision {
  kind: 'sanctions_match'
  id: string
  partyId: string
  /** 'undecided' is a possible match no officer has ruled on yet. */
  decision: 'false_positive' | 'partial' | 'confirmed' | 'undecided'
  officerUserId?: string
  decidedOn?: IsoDate
  /**
   * The date the freeze or suspension was applied, or the transaction
   * rejected. Deadlines the sources count from that measure start here.
   * When it is not recorded the engine counts from `decidedOn`.
   */
  measureAppliedOn?: IsoDate
  /**
   * For a partial match: what the Executive Office replied through goAML.
   * Until it says to cancel the suspension, the transaction stays suspended.
   */
  executiveOfficeInstruction?: 'cancel_suspension' | 'implement_freeze'
}

export type OfficerDecision = SuspicionDecision | SanctionsMatchDecision

// ---------------------------------------------------------------------------
// Trigger results
// ---------------------------------------------------------------------------

export interface FiredTrigger {
  triggerId: string
  reportType: ReportTypeCode
  /** Ids of the payments that caused the trigger. Empty when a party or a decision caused it. */
  paymentIds: string[]
  /** Ids of the decisions that caused the trigger. Empty for a trigger fired from deal data. */
  decisionIds: string[]
  /** The deadline rule from the pack. Null when no source read gives one. */
  deadline: DeadlineRule | null
  /** The date the report is due. Null when there is no day count to compute. */
  dueOn: IsoDate | null
  /** False when the deadline rests on an unconfirmed rule. */
  deadlineConfirmed: boolean
  explanation: string
  gaps: EngineGap[]
  source: RuleSource
  /** Other periods the sources state for the same report, as the pack lists them. */
  otherStatedDeadlines?: StatedDeadline[]
}

export interface TriggerEvaluation {
  fired: FiredTrigger[]
  /** Gaps that apply whether or not a trigger fired. */
  gaps: EngineGap[]
}

export interface TriggerContext {
  highRiskCountries?: CountryList
  /**
   * Parties on the deal, used for the high-risk country check. `kind` is
   * read by triggers that depend on the kind of counterparty (the report of
   * dealers in precious metals and stones). It is optional: without it such a
   * trigger still fires and carries a gap.
   */
  parties?: (Pick<PartyNode, 'id' | 'residenceCountry' | 'nationalityCountry' | 'incorporationCountry'> & {
    kind?: PartyKind
  })[]
}
