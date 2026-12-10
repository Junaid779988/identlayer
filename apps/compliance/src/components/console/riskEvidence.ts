import type { RiskReason as MeterReason } from '@identlayer/ui'
import type { RiskEvidenceView } from '@/server/usecases'

/**
 * Where each kind of record lives on the page in hand. A kind a page cannot
 * show is left out (or returns null), and the reason links to its factor row.
 */
export type EvidenceTargets = {
  [K in RiskEvidenceView['kind']]?: (evidence: Extract<RiskEvidenceView, { kind: K }>) => string | null
}

export interface ReasonWithEvidence {
  factorId: string
  reason: string
  evidence: RiskEvidenceView | null
}

/** The factor row's anchor, as the risk sections write it. */
export function factorAnchor(factorId: string): string {
  return `factor-${encodeURIComponent(factorId)}`
}

/** The link for one reason: its record where the page can show it, else the factor row. */
export function evidenceHref(evidence: RiskEvidenceView | null, targets: EvidenceTargets): { href: string; kind: RiskEvidenceView['kind'] } | null {
  if (evidence === null) return null
  const target = targets[evidence.kind] as ((value: RiskEvidenceView) => string | null) | undefined
  const href = target?.(evidence) ?? null
  return href === null ? null : { href, kind: evidence.kind }
}

/**
 * The risk meter's reasons (brief 6.7: "each linking to its evidence"). A
 * reason whose facts name no single record, or a record this page cannot
 * open, links to its factor row (`factorHref`) and carries `toFactor` as its
 * note, so the reader knows the link opens the factor, not a record.
 */
export function meterReasons(reasons: readonly ReasonWithEvidence[], factorHref: (factorId: string) => string, targets: EvidenceTargets, toFactor: string): MeterReason[] {
  return reasons.map((reason) => {
    const found = evidenceHref(reason.evidence, targets)
    return found === null
      ? { id: reason.factorId, text: reason.reason, href: factorHref(reason.factorId), evidence: 'factor', note: toFactor }
      : { id: reason.factorId, text: reason.reason, href: found.href, evidence: found.kind }
  })
}
