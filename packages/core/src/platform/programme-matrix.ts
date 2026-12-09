/**
 * What the officer records in the business risk assessment, and the rating
 * arithmetic, with no imports, so a client component can show suggestions
 * and what is left to do as the officer types. The
 * methods here are ours, not rules: the Guidelines ask for likelihood and
 * impact and a high, medium or low result (DG-154), and leave the method to
 * the business (DG-156).
 */
export const RISK_LEVELS = ['low', 'medium', 'high'] as const
export type RiskLevel = (typeof RISK_LEVELS)[number]

export const CONTROL_STRENGTHS = ['strong', 'adequate', 'weak'] as const
export type ControlStrength = (typeof CONTROL_STRENGTHS)[number]

const RANK: Record<RiskLevel, number> = { low: 1, medium: 2, high: 3 }

export function levelRank(level: RiskLevel): number {
  return RANK[level]
}

/**
 * Inherent risk from likelihood and impact. Our matrix, not a rule: the
 * Guidelines ask for likelihood and impact and a high, medium or low result
 * (DG-154) and give no table. Each axis scores 1 to 3; the product reads low
 * at 1 or 2, medium at 3 or 4, high at 6 or 9.
 */
export function suggestInherent(likelihood: RiskLevel | null, impact: RiskLevel | null): RiskLevel | null {
  if (likelihood === null || impact === null) return null
  const score = RANK[likelihood] * RANK[impact]
  if (score <= 2) return 'low'
  if (score <= 4) return 'medium'
  return 'high'
}

/**
 * Residual risk after controls. Our method, not a rule: strong controls lower
 * the inherent rating by one step, adequate or weak controls leave it where it
 * is. The officer sets the residual rating and explains any other choice.
 */
export function suggestResidual(inherent: RiskLevel | null, strength: ControlStrength | null): RiskLevel | null {
  if (inherent === null || strength === null) return null
  if (strength !== 'strong') return inherent
  return inherent === 'high' ? 'medium' : 'low'
}


/* What the assessment covers and what the officer records ------------- */

export const BRA_DIMENSION_IDS = [
  'customers',
  'countries',
  'products_services',
  'transactions',
  'delivery_channels',
  'proliferation_financing',
  'new_technologies',
] as const
export type BraDimensionId = (typeof BRA_DIMENSION_IDS)[number]

export interface BraDimensionEntry {
  likelihood: RiskLevel | null
  impact: RiskLevel | null
  /** What the officer looked at: figures, records, the national assessment. */
  evidence: string
  /** The controls in place for this risk and how they address it (DG-073). */
  controls: string
  controlStrength: ControlStrength | null
  residual: RiskLevel | null
  /** Why the residual rating differs from the suggestion. Needed only then (DG-156: rationale for manual overrides). */
  rationale: string
}

export interface BraContent {
  /** How the business assesses risk, and why (DG-156, DG-157). */
  methodology: string
  /** The highest residual rating the business accepts (DG-127, DG-151). */
  appetite: RiskLevel | null
  /** How the national and sector risk assessments were taken into account (ER-021, DG-072, RE-038). */
  nationalAssessment: string
  dimensions: Record<BraDimensionId, BraDimensionEntry>
  /** The officer's overall residual rating. */
  overall: RiskLevel | null
  overallRationale: string
}

export function emptyDimension(): BraDimensionEntry {
  return { likelihood: null, impact: null, evidence: '', controls: '', controlStrength: null, residual: null, rationale: '' }
}

export function emptyBra(): BraContent {
  const dimensions = Object.fromEntries(BRA_DIMENSION_IDS.map((id) => [id, emptyDimension()])) as Record<BraDimensionId, BraDimensionEntry>
  return { methodology: '', appetite: null, nationalAssessment: '', dimensions, overall: null, overallRationale: '' }
}

/* Suggestions ----------------------------------------------------------- */

/** The highest residual rating set on any dimension, as the suggested overall rating. */
export function suggestOverall(content: BraContent): RiskLevel | null {
  let highest: RiskLevel | null = null
  for (const id of BRA_DIMENSION_IDS) {
    const residual = content.dimensions[id].residual
    if (residual !== null && (highest === null || levelRank(residual) > levelRank(highest))) highest = residual
  }
  return highest
}

/** True when the officer's residual rating differs from the suggestion, so a rationale is needed. */
export function isOverride(entry: BraDimensionEntry): boolean {
  const suggested = suggestResidual(suggestInherent(entry.likelihood, entry.impact), entry.controlStrength)
  return entry.residual !== null && suggested !== null && entry.residual !== suggested
}

/** Dimensions whose residual rating is above the risk appetite. The Guidelines expect added controls for them (DG-151). */
export function outsideAppetite(content: BraContent): BraDimensionId[] {
  const appetite = content.appetite
  if (appetite === null) return []
  return BRA_DIMENSION_IDS.filter((id) => {
    const residual = content.dimensions[id].residual
    return residual !== null && levelRank(residual) > levelRank(appetite)
  })
}

/* Sign-off -------------------------------------------------------------- */

export type BraGap =
  | { kind: 'methodology' }
  | { kind: 'appetite' }
  | { kind: 'national_assessment' }
  | { kind: 'overall' }
  | { kind: 'overall_rationale' }
  | { kind: 'dimension'; dimension: BraDimensionId; field: 'likelihood' | 'impact' | 'controls' | 'control_strength' | 'residual' | 'rationale' }

/**
 * What must be filled in before the assessment can be signed off. Empty when
 * it is complete. The sources ask for every factor to be considered (ER-022),
 * the method documented (DG-157), the national assessment taken into account
 * (ER-021), controls documented (DG-073), and overrides explained (DG-156).
 */
export function braGaps(content: BraContent): BraGap[] {
  const gaps: BraGap[] = []
  if (content.methodology.trim() === '') gaps.push({ kind: 'methodology' })
  if (content.appetite === null) gaps.push({ kind: 'appetite' })
  if (content.nationalAssessment.trim() === '') gaps.push({ kind: 'national_assessment' })
  for (const id of BRA_DIMENSION_IDS) {
    const entry = content.dimensions[id]
    if (entry.likelihood === null) gaps.push({ kind: 'dimension', dimension: id, field: 'likelihood' })
    if (entry.impact === null) gaps.push({ kind: 'dimension', dimension: id, field: 'impact' })
    if (entry.controls.trim() === '') gaps.push({ kind: 'dimension', dimension: id, field: 'controls' })
    if (entry.controlStrength === null) gaps.push({ kind: 'dimension', dimension: id, field: 'control_strength' })
    if (entry.residual === null) gaps.push({ kind: 'dimension', dimension: id, field: 'residual' })
    if (isOverride(entry) && entry.rationale.trim() === '') gaps.push({ kind: 'dimension', dimension: id, field: 'rationale' })
  }
  if (content.overall === null) gaps.push({ kind: 'overall' })
  const suggested = suggestOverall(content)
  if (content.overall !== null && suggested !== null && content.overall !== suggested && content.overallRationale.trim() === '') gaps.push({ kind: 'overall_rationale' })
  return gaps
}

