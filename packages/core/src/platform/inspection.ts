/**
 * The inspection pack (brief, sections 8 and 15; milestone M7).
 *
 * On inspection day the named officer exports what a supervisor's inspector
 * asks for: the officer's appointment and approval, every deal file in the
 * period with each party's checks, the decisions, the report log with the
 * goAML references the officer typed, the event chain with its check, the
 * access log, and a plain list of what identlayer does not hold. Sources:
 * records kept and made available to the authorities promptly on request
 * (FL-058, ER-098, ER-102), organised so that a transaction can be
 * reconstructed (ER-101); the officer approved before appointment (ER-087,
 * ER-093).
 *
 * A pack is a manifest (./manifest.ts) over its entries, a PDF index among
 * them, and a deterministic ZIP (./inspection-zip.ts) of the entries plus
 * `manifest.json`. The root hash names the pack. Re-downloading rebuilds the
 * same bytes from storage after the manifest has been recomputed.
 *
 * Everything here is pure. Words come from the app's message files.
 */
import { dubaiDateOfInstant } from './dubai-date'
import { buildManifest, MANIFEST_VERSION, verifyManifest, type Manifest, type ManifestCheck } from './manifest'
import { A4, renderPdf, textWidth, wrapText, type PdfColour, type PdfFont, type PdfOp } from './pdf'
import { readZip, writeZip, ZipError, type ZipEntry } from './inspection-zip'
import { OrgAccessError } from './scoped-store'
import type { AccessLogRow, AppendOnlyCollection, FilesCollection, IssuedFileRow, Store } from './store'
import type { ProgrammeRecordType } from './programme-records'

/* Names --------------------------------------------------------------------- */

/** The issued file row of a pack: its manifest covers every entry of the ZIP except `manifest.json`. */
export const INSPECTION_PACK_KIND = 'inspection_pack'
/** The ZIP as it was handed over, issued as a file of its own about the pack (one entry). */
export const INSPECTION_PACK_ZIP_KIND = 'inspection_pack_zip'
export const INSPECTION_FILE_KINDS: readonly string[] = [INSPECTION_PACK_KIND, INSPECTION_PACK_ZIP_KIND]
export const INSPECTION_MANIFEST_ENTRY = 'manifest.json'
export const INSPECTION_INDEX_ENTRY = 'index.pdf'
export const INSPECTION_ZIP_ENTRY = 'inspection-pack.zip'

export function isInspectionFileKind(kind: unknown): boolean {
  return typeof kind === 'string' && INSPECTION_FILE_KINDS.includes(kind)
}

/* Sources ------------------------------------------------------------------- */

/** Requirement ids (docs/regulatory/requirements.json) behind what the pack holds. */
export const INSPECTION_SOURCES = {
  /** Records kept and made available to the authorities promptly on request, organised to reconstruct a transaction. */
  records: ['FL-058', 'ER-098', 'ER-101', 'ER-102'],
  /** A compliance officer at management level, approved by the supervisor before appointment. */
  officerApproval: ['ER-087', 'ER-093'],
} as const

/**
 * The programme records an inspector may ask for, each with its requirement
 * ids. The compliance programme (milestone M8) is built: a business risk
 * assessment, policies and training go into the pack once the organisation has
 * saved them (programmeRecordsHeld below). An independent audit has no place
 * in identlayer. Whatever the organisation does not hold is listed in the pack
 * as "not held in identlayer" with its requirement ids, never left out
 * silently.
 */
export const INSPECTION_PROGRAMME_RECORDS = [
  { id: 'business_risk_assessment', requirementIds: ['FL-049', 'FL-050'] },
  { id: 'policies', requirementIds: ['FL-055', 'ER-024'] },
  { id: 'training', requirementIds: ['ER-085', 'ER-091'] },
  { id: 'independent_audit', requirementIds: ['ER-086'] },
] as const

export type InspectionProgrammeRecordId = (typeof INSPECTION_PROGRAMME_RECORDS)[number]['id']

/** The programme records not held, given the ids the app does hold. */
export function programmeRecordsNotHeld(held: readonly string[]): Array<(typeof INSPECTION_PROGRAMME_RECORDS)[number]> {
  return INSPECTION_PROGRAMME_RECORDS.filter((record) => !held.includes(record.id))
}

/**
 * Which programme records the organisation holds in identlayer (milestone
 * M8), from its stored programme rows. A business risk assessment is held once
 * a version has been saved, policies once any policy version has been saved,
 * training once a course or a completion is on record. An independent audit
 * has no place in identlayer, so it is never held. A record that is held goes
 * into the pack with its status, whatever that status is; one that is not is
 * listed as not held, never left out.
 */
export function programmeRecordsHeld(stored: ReadonlyArray<{ record: { type: ProgrammeRecordType } }>): InspectionProgrammeRecordId[] {
  const types = new Set(stored.map((row) => row.record.type))
  const held: InspectionProgrammeRecordId[] = []
  if (types.has('bra.revision')) held.push('business_risk_assessment')
  if (types.has('policy.version')) held.push('policies')
  if (types.has('training.course') || types.has('training.completion')) held.push('training')
  return held
}

/* Period -------------------------------------------------------------------- */

/** Calendar days, `YYYY-MM-DD`, both ends included. */
export interface InspectionPeriod {
  from: string
  to: string
}

export type InspectionPeriodProblem = 'from_not_a_date' | 'to_not_a_date' | 'ends_before_it_starts' | 'ends_in_the_future'

const DAY = /^(\d{4})-(\d{2})-(\d{2})$/

/** True for a real calendar day written `YYYY-MM-DD`. */
export function isCalendarDay(value: unknown): value is string {
  if (typeof value !== 'string') return false
  const match = DAY.exec(value)
  if (!match) return false
  const date = new Date(`${value}T00:00:00.000Z`)
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
}

/** What is wrong with a period, as of `today` (`YYYY-MM-DD`). Empty when it is fine. */
export function inspectionPeriodProblems(period: { from: unknown; to: unknown }, today: string): InspectionPeriodProblem[] {
  const problems: InspectionPeriodProblem[] = []
  if (!isCalendarDay(period.from)) problems.push('from_not_a_date')
  if (!isCalendarDay(period.to)) problems.push('to_not_a_date')
  if (problems.length > 0) return problems
  if ((period.to as string) < (period.from as string)) problems.push('ends_before_it_starts')
  if ((period.to as string) > today) problems.push('ends_in_the_future')
  return problems
}

/**
 * True when an ISO instant falls on a day of the period. The period's days are
 * Dubai calendar days, so the instant is read as its Dubai date (./dubai-date.ts):
 * an event at 21:00 UTC on 31 March is on 1 April in Dubai.
 */
export function withinPeriod(iso: string, period: InspectionPeriod): boolean {
  const day = dubaiDateOfInstant(iso)
  return day >= period.from && day <= period.to
}

/* Scope --------------------------------------------------------------------- */

export type InspectionScope = { kind: 'all' } | { kind: 'selected'; dealIds: readonly string[]; partyIds: readonly string[] }

export interface InspectionScopeData {
  deals: ReadonlyArray<{ id: string; createdAt: string }>
  dealParties: ReadonlyArray<{ dealId: string; partyId: string }>
  partyLinks: ReadonlyArray<{ parentPartyId: string; childPartyId: string }>
  /** Anything recorded about a subject, for example the events: a deal is in the period when something happened on it then. */
  activity: ReadonlyArray<{ subjectId: string; at: string }>
}

/** One deal file in the pack and the customers on it that the pack covers (the parties on the deal, never their owners: those come with them). */
export interface InspectionDealSelection {
  dealId: string
  partyIds: string[]
}

/** The customer a party sits under: itself, or the company above it in the ownership records. */
export function rootOfParty(partyLinks: InspectionScopeData['partyLinks'], partyId: string): string {
  let current = partyId
  const seen = new Set<string>()
  for (;;) {
    seen.add(current)
    const parent = partyLinks.find((link) => link.childPartyId === current && !seen.has(link.parentPartyId))
    if (!parent) return current
    current = parent.parentPartyId
  }
}

/** The party and everyone recorded beneath it, the party first. */
export function partyTree(partyLinks: InspectionScopeData['partyLinks'], rootId: string): string[] {
  const order = [rootId]
  const seen = new Set(order)
  for (let index = 0; index < order.length; index += 1) {
    const current = order[index] as string
    for (const link of partyLinks) {
      if (link.parentPartyId !== current || seen.has(link.childPartyId)) continue
      seen.add(link.childPartyId)
      order.push(link.childPartyId)
    }
  }
  return order
}

/**
 * The deal files a pack holds. A deal is in it when it is in scope and it was
 * opened, or anything was recorded on it or on anyone on it, during the
 * period. With a selected scope, a chosen deal comes with all its parties; a
 * chosen party brings the deals it is on with that party only. Ordered by
 * when the deal was opened, oldest first, then by id.
 */
export function selectInspectionDeals(data: InspectionScopeData, scope: InspectionScope, period: InspectionPeriod): InspectionDealSelection[] {
  const activeSubjects = new Set(data.activity.filter((item) => withinPeriod(item.at, period)).map((item) => item.subjectId))
  const chosenDeals = new Set(scope.kind === 'selected' ? scope.dealIds : [])
  const chosenRoots = new Set(scope.kind === 'selected' ? scope.partyIds.map((id) => rootOfParty(data.partyLinks, id)) : [])
  const deals = [...data.deals].sort((a, b) => (a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : a.id < b.id ? -1 : 1))
  const out: InspectionDealSelection[] = []
  for (const deal of deals) {
    const onDeal = [...new Set(data.dealParties.filter((row) => row.dealId === deal.id).map((row) => row.partyId))]
    let partyIds: string[]
    if (scope.kind === 'all' || chosenDeals.has(deal.id)) partyIds = onDeal
    else partyIds = onDeal.filter((id) => chosenRoots.has(id))
    if (scope.kind === 'selected' && partyIds.length === 0 && !chosenDeals.has(deal.id)) continue
    const touched =
      withinPeriod(deal.createdAt, period) ||
      activeSubjects.has(deal.id) ||
      partyIds.some((root) => partyTree(data.partyLinks, root).some((id) => activeSubjects.has(id)))
    if (!touched) continue
    out.push({ dealId: deal.id, partyIds })
  }
  return out
}

/* Building and checking a pack ------------------------------------------------- */

/** A JSON entry as written into a pack: two-space indented, one trailing newline. Deterministic for the same value. */
export function inspectionJson(value: unknown): Uint8Array {
  return new TextEncoder().encode(`${JSON.stringify(value, null, 2)}\n`)
}

export interface InspectionPackBuild {
  /** Every entry the manifest covers: the evidence and the index. */
  entries: ZipEntry[]
  manifest: Manifest
  /** `manifest.json` as written into the ZIP. */
  manifestBytes: Uint8Array
  zip: Uint8Array
}

/** `manifest.json`: the manifest itself, so verifyManifest can read it back unchanged. */
export function inspectionManifestBytes(manifest: Manifest): Uint8Array {
  return inspectionJson({ version: manifest.version, rootHash: manifest.rootHash, entries: manifest.entries })
}

/** The ZIP of a pack from its entries. The same entries and time always give the same bytes. */
export function inspectionZip(entries: readonly ZipEntry[], manifest: Manifest, exportedAt: string): Uint8Array {
  return writeZip([...entries, { path: INSPECTION_MANIFEST_ENTRY, bytes: inspectionManifestBytes(manifest) }], exportedAt)
}

/**
 * Put a pack together: the manifest over the evidence and the index PDF, and
 * the ZIP of all of them plus `manifest.json`. The index cannot carry the
 * root hash, since the root hash covers it; it lists each entry's own hash.
 */
export function buildInspectionPack(evidence: readonly ZipEntry[], indexPdf: Uint8Array, exportedAt: string): InspectionPackBuild {
  for (const entry of evidence) {
    if (entry.path === INSPECTION_MANIFEST_ENTRY || entry.path === INSPECTION_INDEX_ENTRY) throw new ZipError(`Entry "${entry.path}" is reserved`)
  }
  const entries = [...evidence, { path: INSPECTION_INDEX_ENTRY, bytes: indexPdf }]
  const manifest = buildManifest(entries)
  return { entries, manifest, manifestBytes: inspectionManifestBytes(manifest), zip: inspectionZip(entries, manifest, exportedAt) }
}

export type InspectionZipCheck = (ManifestCheck & { rootHash: string | null }) | { ok: false; entry: null; reason: string; rootHash: null }

/**
 * Check a pack ZIP as an inspector would: the archive is intact, it holds a
 * `manifest.json`, every other entry is listed with the right size and
 * SHA-256, nothing is there that the manifest does not list, and the root
 * hash adds up (and equals `expectedRootHash` when given).
 */
export async function verifyInspectionZip(zip: Uint8Array, options: { expectedRootHash?: string } = {}): Promise<InspectionZipCheck> {
  let entries: ZipEntry[]
  try {
    entries = readZip(zip)
  } catch (error) {
    if (error instanceof ZipError) return { ok: false, entry: null, reason: error.message, rootHash: null }
    throw error
  }
  const byPath = new Map(entries.map((entry) => [entry.path, entry.bytes]))
  const manifestBytes = byPath.get(INSPECTION_MANIFEST_ENTRY)
  if (manifestBytes === undefined) return { ok: false, entry: null, reason: 'The pack has no manifest', rootHash: null }
  let manifest: Manifest
  try {
    const parsed = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(manifestBytes)) as Partial<Manifest>
    manifest = { version: parsed.version as typeof MANIFEST_VERSION, entries: parsed.entries as Manifest['entries'], rootHash: parsed.rootHash as string }
  } catch {
    return { ok: false, entry: INSPECTION_MANIFEST_ENTRY, reason: 'The manifest is not readable', rootHash: null }
  }
  const check = await verifyManifest(manifest, (path) => byPath.get(path) ?? null, {
    ...(options.expectedRootHash !== undefined ? { expectedRootHash: options.expectedRootHash } : {}),
    storedPaths: entries.map((entry) => entry.path).filter((path) => path !== INSPECTION_MANIFEST_ENTRY),
  })
  return { ...check, rootHash: check.ok ? manifest.rootHash : null }
}

/* No tipping off ---------------------------------------------------------------- */

/**
 * Hide inspection packs from a store view. A pack holds report material, so
 * anyone who may not see officer-only content must not learn that one exists:
 * its file rows read as absent, it cannot be written, and access log rows
 * about it are left out. Applied by maskOfficerMaterial (./officer-mask.ts).
 */
export function hideInspectionPacks(store: Store): Store {
  const files: FilesCollection = {
    get: async (orgId, id) => {
      const row = await store.files.get(orgId, id)
      return row === null || isInspectionFileKind(row.kind) ? null : row
    },
    list: async (orgId, where) => (await store.files.list(orgId, where)).filter((row) => !isInspectionFileKind(row.kind)),
    append: async (caller, orgId, row) => {
      if (isInspectionFileKind(row.kind)) throw new OrgAccessError()
      return store.files.append(caller, orgId, row)
    },
  }
  const accessLog: AppendOnlyCollection<AccessLogRow> = {
    get: async (orgId, id) => {
      const row = await store.accessLog.get(orgId, id)
      if (row === null) return null
      if (row.fileId === null) return row
      const file = await store.files.get(orgId, row.fileId)
      return file !== null && isInspectionFileKind(file.kind) ? null : row
    },
    list: async (orgId, where) => {
      const rows = await store.accessLog.list(orgId, where)
      if (rows.length === 0) return rows
      const hidden = new Set((await store.files.list(orgId)).filter((row) => isInspectionFileKind(row.kind)).map((row) => row.id))
      return rows.filter((row) => row.fileId === null || !hidden.has(row.fileId))
    },
    append: async (orgId, row) => {
      if (row.fileId !== null) {
        const file = await store.files.get(orgId, row.fileId)
        if (file !== null && isInspectionFileKind(file.kind)) throw new OrgAccessError()
      }
      return store.accessLog.append(orgId, row)
    },
  }
  return { ...store, files, accessLog }
}

/* The PDF index ----------------------------------------------------------------- */

export type InspectionTone = 'cleared' | 'progress' | 'hold' | 'declined' | 'neutral'

export interface InspectionIndexRow {
  title: string
  /** Lines under the title, in plain words. */
  lines: readonly string[]
  /** Shown as icon plus label at the trailing side. */
  status?: { label: string; tone: InspectionTone }
}

export interface InspectionIndexSection {
  title: string
  body?: string
  rows: readonly InspectionIndexRow[]
  /** Shown when there are no rows. */
  empty?: string
}

/** Everything the index says, already in words. */
export interface InspectionIndexModel {
  /** ISO time of export. Also the PDF's creation date. */
  createdAt: string
  logo: { mark: string; word: string; width: number; height: number }
  documentLabel: string
  /** Shown under the document label, for example the period. */
  headerNote: string
  title: string
  subtitle: string
  facts: ReadonlyArray<{ label: string; value: string }>
  sections: readonly InspectionIndexSection[]
  contentsTitle: string
  contentsBody: string
  /** Every evidence entry with its full hash. */
  entries: ReadonlyArray<{ path: string; detail: string; sha256: string }>
  footer: string
  /** For example "Page {page} of {pages}". */
  pageLabel: string
  metaTitle: string
  metaSubject: string
}

/* Colours from packages/ui/tokens.css. */
const INK: PdfColour = [0x15, 0x20, 0x3a]
const INK_2: PdfColour = [0x56, 0x60, 0x7a]
const INK_3: PdfColour = [0x8a, 0x93, 0xa8]
const LINE: PdfColour = [0xe6, 0xe9, 0xef]
const MIST: PdfColour = [0xf5, 0xf7, 0xfa]
const TONES: Readonly<Record<InspectionTone, { tint: PdfColour; text: PdfColour; icon: string }>> = {
  cleared: { tint: [0xea, 0xf8, 0xef], text: [0x13, 0x69, 0x3a], icon: 'M4.5 8.25L7 10.75L11.5 5.5' },
  progress: { tint: [0xee, 0xf2, 0xff], text: [0x22, 0x38, 0xb8], icon: 'M8 4.5V8L10.5 9.5' },
  hold: { tint: [0xff, 0xf1, 0xe6], text: [0xa8, 0x46, 0x0a], icon: 'M6.5 5.5V10.5M9.5 5.5V10.5' },
  declined: { tint: [0xff, 0xed, 0xed], text: [0xa5, 0x1d, 0x1d], icon: 'M5.5 5.5L10.5 10.5M10.5 5.5L5.5 10.5' },
  neutral: { tint: MIST, text: INK_2, icon: 'M5 8H11' },
}
const ICON_CIRCLE = 'M8 1.5A6.5 6.5 0 1 1 7.99 1.5Z'

const MARGIN = 56
const CONTENT = A4.width - MARGIN * 2
const BOTTOM = A4.height - 72

/** The page layout of the index. Pure: the same model always gives the same pages. */
export function inspectionIndexPages(model: InspectionIndexModel): PdfOp[][] {
  const pages: PdfOp[][] = []
  let ops: PdfOp[] = []
  let y = 0

  const header = (): void => {
    const scale = 20 / model.logo.height
    ops.push({ kind: 'path', d: model.logo.mark, x: MARGIN, y: MARGIN, scale, fill: INK })
    ops.push({ kind: 'path', d: model.logo.word, x: MARGIN, y: MARGIN, scale, fill: INK })
    const labelWidth = textWidth(model.documentLabel, 'bold', 10)
    ops.push({ kind: 'text', x: A4.width - MARGIN - labelWidth, y: MARGIN + 7, text: model.documentLabel, font: 'bold', size: 10, colour: INK })
    const noteWidth = textWidth(model.headerNote, 'regular', 9)
    ops.push({ kind: 'text', x: A4.width - MARGIN - noteWidth, y: MARGIN + 20, text: model.headerNote, font: 'regular', size: 9, colour: INK_2 })
    ops.push({ kind: 'line', x1: MARGIN, y1: MARGIN + 36, x2: A4.width - MARGIN, y2: MARGIN + 36, colour: LINE, lineWidth: 0.75 })
    y = MARGIN + 56
  }
  const newPage = (): void => {
    ops = []
    pages.push(ops)
    header()
  }
  const ensure = (space: number): void => {
    if (y + space > BOTTOM) newPage()
  }
  const paragraph = (text: string, font: PdfFont, size: number, colour: PdfColour, width = CONTENT, x = MARGIN, leading = size * 1.45): void => {
    for (const line of wrapText(text, font, size, width)) {
      ensure(leading)
      y += leading
      ops.push({ kind: 'text', x, y, text: line, font, size, colour })
    }
  }
  const pill = (label: string, tone: InspectionTone, right: number, top: number): void => {
    const colours = TONES[tone]
    const width = textWidth(label, 'bold', 8.5) + 30
    const x = right - width
    ops.push({ kind: 'rect', x, y: top, width, height: 18, radius: 9, fill: colours.tint })
    ops.push({ kind: 'path', d: ICON_CIRCLE, x: x + 7, y: top + 3, scale: 12 / 16, stroke: colours.text, lineWidth: 1 })
    ops.push({ kind: 'path', d: colours.icon, x: x + 7, y: top + 3, scale: 12 / 16, stroke: colours.text, lineWidth: 1.2 })
    ops.push({ kind: 'text', x: x + 23, y: top + 12.5, text: label, font: 'bold', size: 8.5, colour: colours.text })
  }

  newPage()

  /* Title and facts. */
  y -= 8
  paragraph(model.title, 'bold', 22, INK, CONTENT, MARGIN, 28)
  y += 4
  paragraph(model.subtitle, 'regular', 11, INK_2, CONTENT * 0.85)
  y += 16
  const column = (CONTENT - 48) / 3
  for (let index = 0; index < model.facts.length; index += 3) {
    const row = model.facts.slice(index, index + 3)
    const height = 16 + Math.max(...row.map((fact) => wrapText(fact.value, 'regular', 10, column).length)) * 14
    ensure(height + 8)
    row.forEach((fact, position) => {
      const x = MARGIN + position * (column + 24)
      ops.push({ kind: 'text', x, y: y + 12, text: fact.label, font: 'regular', size: 8.5, colour: INK_2 })
      wrapText(fact.value, 'regular', 10, column).forEach((line, lineIndex) => {
        ops.push({ kind: 'text', x, y: y + 26 + lineIndex * 14, text: line, font: 'regular', size: 10, colour: INK })
      })
    })
    y += height + 8
  }

  /* Sections. */
  for (const section of model.sections) {
    ensure(64)
    y += 30
    ops.push({ kind: 'text', x: MARGIN, y, text: section.title, font: 'bold', size: 13, colour: INK })
    y += 4
    if (section.body !== undefined) paragraph(section.body, 'regular', 9.5, INK_2, CONTENT * 0.9)
    y += 8
    if (section.rows.length === 0) {
      paragraph(section.empty ?? '', 'regular', 9.5, INK_3)
      continue
    }
    for (const row of section.rows) {
      const pillWidth = row.status ? textWidth(row.status.label, 'bold', 8.5) + 42 : 0
      const titleLines = wrapText(row.title, 'bold', 10, CONTENT - pillWidth)
      const lines = row.lines.flatMap((line) => wrapText(line, 'regular', 9, CONTENT - pillWidth))
      const height = 12 + titleLines.length * 14 + lines.length * 12.5 + 8
      ensure(Math.min(height, BOTTOM - MARGIN - 80))
      ops.push({ kind: 'line', x1: MARGIN, y1: y, x2: A4.width - MARGIN, y2: y, colour: LINE, lineWidth: 0.6 })
      const top = y
      y += 8
      for (const line of titleLines) {
        ensure(14)
        y += 14
        ops.push({ kind: 'text', x: MARGIN, y, text: line, font: 'bold', size: 10, colour: INK })
      }
      if (row.status) pill(row.status.label, row.status.tone, A4.width - MARGIN, top + 8)
      for (const line of lines) {
        ensure(12.5)
        y += 12.5
        ops.push({ kind: 'text', x: MARGIN, y, text: line, font: 'regular', size: 9, colour: INK_2 })
      }
      y += 8
    }
    ops.push({ kind: 'line', x1: MARGIN, y1: y, x2: A4.width - MARGIN, y2: y, colour: LINE, lineWidth: 0.6 })
  }

  /* Contents, each entry with its full hash. */
  ensure(90)
  y += 30
  ops.push({ kind: 'text', x: MARGIN, y, text: model.contentsTitle, font: 'bold', size: 13, colour: INK })
  y += 4
  paragraph(model.contentsBody, 'regular', 9.5, INK_2, CONTENT * 0.9)
  y += 10
  for (const entry of model.entries) {
    const pathLines = wrapText(entry.path, 'mono', 8, CONTENT - 120)
    ensure(pathLines.length * 11 + 24)
    pathLines.forEach((line, index) => {
      y += 11
      ops.push({ kind: 'text', x: MARGIN, y, text: line, font: 'mono', size: 8, colour: INK })
      if (index === 0) ops.push({ kind: 'text', x: A4.width - MARGIN - textWidth(entry.detail, 'regular', 8), y, text: entry.detail, font: 'regular', size: 8, colour: INK_2 })
    })
    y += 11
    ops.push({ kind: 'text', x: MARGIN, y, text: entry.sha256, font: 'mono', size: 7, colour: INK_2 })
    y += 6
  }

  /* Footer on every page. */
  pages.forEach((page, index) => {
    const footerLines = wrapText(model.footer, 'regular', 8, CONTENT - 90)
    footerLines.forEach((line, lineIndex) => {
      page.push({ kind: 'text', x: MARGIN, y: A4.height - 44 - (footerLines.length - 1 - lineIndex) * 11, text: line, font: 'regular', size: 8, colour: INK_2 })
    })
    const label = model.pageLabel.replace('{page}', String(index + 1)).replace('{pages}', String(pages.length))
    page.push({ kind: 'text', x: A4.width - MARGIN - textWidth(label, 'regular', 8), y: A4.height - 44, text: label, font: 'regular', size: 8, colour: INK_2 })
  })
  return pages
}

/** The index as PDF bytes. The same model always gives the same bytes. */
export function renderInspectionIndexPdf(model: InspectionIndexModel): Uint8Array {
  return renderPdf({
    width: A4.width,
    height: A4.height,
    pages: inspectionIndexPages(model),
    info: { title: model.metaTitle, subject: model.metaSubject, createdAt: model.createdAt },
  })
}
