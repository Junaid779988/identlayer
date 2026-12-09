/**
 * The dealer workspace (M12): what the screens of a dealer in precious metals
 * and stones need from the ae.dpms pack, as pure functions.
 *
 * Nothing here states a rule of its own. Every requirement, risk factor, red
 * flag and deadline is read from the pack (../sectors/ae-dpms.ts), which cites
 * its rows of docs/regulatory/requirements.json. Where the pack has no row,
 * the item is listed as not confirmed with the number of its open question
 * in docs/OPEN_QUESTIONS.md, and never filled in.
 *
 * Supplier due diligence files are kept like the compliance programme
 * (./programme-records.ts): as rows of the append-only `riskAssessments`
 * collection, here with `subjectType: 'supplier_file'` and a subject id of
 * `supplier:<partyId>`, so they never mix with a party's own risk
 * assessments. That collection has no update and no remove, so every entry in
 * a supplier file is evidence that stays, and maskOfficerMaterial already
 * hides it from everyone outside compliance.
 */
import { aeDpms, AE_DPMS_RULE_CONTEXT, AE_DPMS_SUPPLY_CHAIN, type DpmsSourcedItem } from '../sectors/ae-dpms'
import type { ObservationCode, RedFlag, RiskFactor, RuleSource, SectorPack } from '../sectors/types'
import type { NewStoreRow, RiskAssessmentRow } from './store'

export type DealerFileContext = 'customer' | 'supplier'

function inContext(id: string, context: DealerFileContext): boolean {
  const owner = AE_DPMS_RULE_CONTEXT[id]
  return owner === context || owner === 'both'
}

/* Risk factors and red flags ------------------------------------------------ */

/** A fact a person records because data alone cannot show it, as the pack's risk factors read it. */
export interface DealerObservation {
  code: ObservationCode
  factorId: string
  /** The factor's own reason, from the pack. */
  reason: string
  source: RuleSource
}

/**
 * The observation codes the pack's risk factors read, for one kind of file,
 * in the pack's order. A code read by more than one factor is listed once,
 * under the first.
 */
export function dealerObservations(context: DealerFileContext, pack: SectorPack = aeDpms): DealerObservation[] {
  const seen = new Set<string>()
  const out: DealerObservation[] = []
  const visit = (factor: RiskFactor, condition: RiskFactor['condition']): void => {
    if (condition.kind === 'observation') {
      if (seen.has(condition.code)) return
      seen.add(condition.code)
      out.push({ code: condition.code, factorId: factor.id, reason: factor.reason, source: factor.source })
    } else if (condition.kind === 'any_of') {
      for (const inner of condition.conditions) visit(factor, inner)
    }
  }
  for (const factor of pack.riskFactors) {
    if (!inContext(factor.id, context)) continue
    visit(factor, factor.condition)
  }
  return out
}

/** The red flags of the pack for one kind of file, grouped under the guidance's own sub-headings, in the pack's order. */
export function dealerRedFlags(context: DealerFileContext, pack: SectorPack = aeDpms): { group: string; flags: RedFlag[] }[] {
  const groups: { group: string; flags: RedFlag[] }[] = []
  for (const flag of pack.redFlags) {
    if (!inContext(flag.id, context)) continue
    const last = groups[groups.length - 1]
    if (last && last.group === flag.group) last.flags.push(flag)
    else groups.push({ group: flag.group, flags: [flag] })
  }
  return groups
}

/** True when the id names a red flag of the pack that belongs on this kind of file. */
export function isDealerRedFlag(id: string, context: DealerFileContext, pack: SectorPack = aeDpms): boolean {
  return pack.redFlags.some((flag) => flag.id === id) && inContext(id, context)
}

/* Supplier due diligence ------------------------------------------------------ */

export type SupplierRequirementGroup = 'supplier_checks' | 'enhanced_due_diligence' | 'records'

/** One step of supplier due diligence, as the pack holds it, with its citation. */
export interface SupplierRequirement {
  /** Stable id: the group and the pack's own id, for example `supplier_check.verify_before_transaction`. */
  id: string
  group: SupplierRequirementGroup
  text: string
  source: RuleSource
  supportingSources: RuleSource[]
}

const toRequirement = (prefix: string, group: SupplierRequirementGroup, item: DpmsSourcedItem): SupplierRequirement => ({
  id: `${prefix}.${item.id}`,
  group,
  text: item.text,
  source: item.source,
  supportingSources: item.supportingSources ?? [],
})

/**
 * Every step a supplier file is checked against, from AE_DPMS_SUPPLY_CHAIN:
 * the checks on every supplier, enhanced due diligence (when it applies and
 * what it gathers) and the records to keep.
 */
export function supplierRequirements(): SupplierRequirement[] {
  const chain = AE_DPMS_SUPPLY_CHAIN
  return [
    ...chain.supplierChecks.map((item) => toRequirement('supplier_check', 'supplier_checks', item)),
    toRequirement('edd', 'enhanced_due_diligence', chain.enhancedDueDiligence.when),
    ...chain.enhancedDueDiligence.items.map((item) => toRequirement('edd_item', 'enhanced_due_diligence', item)),
    ...chain.records.map((item) => toRequirement('records', 'records', item)),
  ]
}

/**
 * Parts of supplier due diligence the sources name but the regulatory map
 * holds no row for, or that need data no source read gives. Each is shown to
 * the officer as not confirmed, with its open question.
 */
export const SUPPLIER_NOT_CONFIRMED = [
  /* The Regulations define conflict-affected and high-risk areas and point to the OECD guidance; no list was read (open question 45). */
  { id: 'cahra_list', openQuestion: 45 },
  /* "Bi-annual" repeat of enhanced due diligence is not defined (GS-060, open question 45). */
  { id: 'edd_repeat_period', openQuestion: 45 },
  /* The list of reviewers the Ministry approves has not been read (GS-078, open question 45). */
  { id: 'accredited_reviewers', openQuestion: 45 },
  /* Step 2.3.3 of the Regulations lists more to gather (mines of origin, routes, processing, capacity, payments to governments); the map holds no row for them (open question 86). */
  { id: 'step_2_3_3_items', openQuestion: 86 },
] as const satisfies readonly { id: string; openQuestion: number }[]

export type SupplierNotConfirmedId = (typeof SUPPLIER_NOT_CONFIRMED)[number]['id']

/** The kinds of chain of custody document, from the inventory the Regulations ask for (GS-036). */
export const CUSTODY_DOCUMENT_KINDS = ['proof_of_origin', 'weight_and_assay', 'shipping_document', 'payment_record', 'reference_record', 'other'] as const
export type CustodyDocumentKind = (typeof CUSTODY_DOCUMENT_KINDS)[number]

/** The source for the document kinds: the inventory row. */
export function custodyDocumentSource(): RuleSource {
  const inventory = AE_DPMS_SUPPLY_CHAIN.records.find((item) => item.id === 'inventory')
  if (!inventory) throw new Error('The pack has no inventory rule')
  return inventory.source
}

/** The nature of the gold supplied, from the product risk factors (GS-053). */
export const GOLD_FORMS = ['large_scale_mined', 'artisanal_mined', 'by_product', 'melted_recyclable', 'unprocessed_recyclable'] as const
export type GoldForm = (typeof GOLD_FORMS)[number]

/** The source for the gold forms: the product risk factor group. */
export function goldFormSource(): RuleSource {
  const group = AE_DPMS_SUPPLY_CHAIN.riskFactorGroups.find((item) => item.id === 'product')
  if (!group) throw new Error('The pack has no product risk factor group')
  return group.source
}

/** The source for recording origin on evidence: the geographic risk factor group (GS-051). */
export function originSource(): RuleSource {
  const group = AE_DPMS_SUPPLY_CHAIN.riskFactorGroups.find((item) => item.id === 'geographic')
  if (!group) throw new Error('The pack has no geographic risk factor group')
  return group.source
}

export const SUPPLIER_CHECK_OUTCOMES = ['done', 'not_applicable', 'could_not_complete'] as const
export type SupplierCheckOutcome = (typeof SUPPLIER_CHECK_OUTCOMES)[number]

export type SupplierRecord =
  | { type: 'supplier.opened'; partyId: string; by: string; at: string }
  | { type: 'supplier.origin'; originCountry: string | null; goldForm: GoldForm; description: string; by: string; at: string }
  | { type: 'supplier.document'; kind: CustodyDocumentKind; reference: string; issuedOn: string | null; note: string; by: string; at: string }
  | { type: 'supplier.check'; requirementId: string; outcome: SupplierCheckOutcome; note: string; by: string; at: string }

export type SupplierRecordType = SupplierRecord['type']

export const SUPPLIER_SUBJECT = 'supplier_file'
export const SUPPLIER_ENGINE_VERSION = 'supplier-file/1'
const RECORD_TYPES: readonly SupplierRecordType[] = ['supplier.opened', 'supplier.origin', 'supplier.document', 'supplier.check']

export function supplierSubjectId(partyId: string): string {
  return `supplier:${partyId}`
}

/** The row to append for one entry in a supplier file. */
export function supplierRow(partyId: string, record: SupplierRecord, packVersion: string): NewStoreRow<RiskAssessmentRow> {
  return {
    subjectType: SUPPLIER_SUBJECT,
    subjectId: supplierSubjectId(partyId),
    score: 0,
    rating: 'none',
    factors: [{ weight: 0, reason: record.type, evidenceEventId: null, record }],
    engineVersion: SUPPLIER_ENGINE_VERSION,
    packVersion,
  }
}

export interface StoredSupplierRecord {
  id: string
  partyId: string
  createdAt: string
  record: SupplierRecord
}

/** Reads supplier file rows back, oldest first. Rows of any other kind are skipped. */
export function readSupplierRows(rows: readonly RiskAssessmentRow[]): StoredSupplierRecord[] {
  const out: StoredSupplierRecord[] = []
  for (const row of rows) {
    if (row.subjectType !== SUPPLIER_SUBJECT || row.engineVersion !== SUPPLIER_ENGINE_VERSION) continue
    if (!row.subjectId.startsWith('supplier:')) continue
    const record = row.factors[0]?.['record'] as SupplierRecord | undefined
    if (!record || !RECORD_TYPES.includes(record.type)) continue
    out.push({ id: row.id, partyId: row.subjectId.slice('supplier:'.length), createdAt: row.createdAt, record })
  }
  /* Oldest first. Rows written in the same millisecond keep the store's order, which is the order they were appended: a tie broken by id (random) could make an earlier entry the latest. */
  return out.sort((a, b) => (a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : 0))
}

export interface SupplierCheckState {
  requirement: SupplierRequirement
  /** The latest entry for this step, or null while nothing is recorded. Earlier entries stay in the record. */
  latest: { outcome: SupplierCheckOutcome; note: string; by: string; at: string } | null
  entries: number
}

export interface SupplierFileState {
  opened: { by: string; at: string } | null
  /** The latest origin recorded. Earlier ones stay in the record. */
  origin: Extract<SupplierRecord, { type: 'supplier.origin' }> | null
  documents: Extract<SupplierRecord, { type: 'supplier.document' }>[]
  checks: SupplierCheckState[]
  /** Steps with an entry of `done` or `not_applicable`. */
  settled: number
  /** Steps with no entry yet. */
  open: number
  /**
   * Steps recorded as could not be completed. Where the checks on a supplier
   * cannot be carried out, the pack says not to start or keep the
   * relationship and to consider a report (GS-035). The officer decides.
   */
  couldNotComplete: string[]
}

/** The current state of one supplier's file, folded from its entries. Nothing is overwritten: each step shows its latest entry and how many there are. */
export function supplierFileState(records: readonly StoredSupplierRecord[], requirements: readonly SupplierRequirement[] = supplierRequirements()): SupplierFileState {
  const ordered = [...records].sort((a, b) => (a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : 0))
  let opened: SupplierFileState['opened'] = null
  let origin: SupplierFileState['origin'] = null
  const documents: SupplierFileState['documents'] = []
  const byRequirement = new Map<string, { latest: SupplierCheckState['latest']; entries: number }>()
  for (const { record } of ordered) {
    switch (record.type) {
      case 'supplier.opened':
        opened ??= { by: record.by, at: record.at }
        break
      case 'supplier.origin':
        origin = record
        break
      case 'supplier.document':
        documents.push(record)
        break
      case 'supplier.check': {
        const known = byRequirement.get(record.requirementId) ?? { latest: null, entries: 0 }
        byRequirement.set(record.requirementId, {
          latest: { outcome: record.outcome, note: record.note, by: record.by, at: record.at },
          entries: known.entries + 1,
        })
        break
      }
    }
  }
  const checks = requirements.map((requirement) => {
    const found = byRequirement.get(requirement.id)
    return { requirement, latest: found?.latest ?? null, entries: found?.entries ?? 0 }
  })
  return {
    opened,
    origin,
    documents,
    checks,
    settled: checks.filter((check) => check.latest !== null && check.latest.outcome !== 'could_not_complete').length,
    open: checks.filter((check) => check.latest === null).length,
    couldNotComplete: checks.filter((check) => check.latest?.outcome === 'could_not_complete').map((check) => check.requirement.id),
  }
}
