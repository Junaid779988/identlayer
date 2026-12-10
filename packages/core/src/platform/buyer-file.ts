/**
 * The buyer file: what a brokerage's officer issues about a cleared buyer, and
 * what a developer receives with the buyer's consent.
 *
 * An issued file is a manifest (./manifest.ts) over its entries. Its root hash
 * names it: the file number is the start of the root hash, and the PDF that
 * goes to the developer carries the full root hash in its text and in its
 * document information, so anyone holding the PDF can ask whether it is one
 * we issued and whether it is unchanged.
 *
 * A buyer file holds what a developer may see and nothing more: the property,
 * the buyer's name, the status the agent sees, which checks were done (never
 * what a check found) and the officer who cleared the buyer. It never holds
 * screening results, risk ratings, decision reasons or anything about a report.
 */
import { buildManifest, type Manifest, type ManifestEntry } from './manifest'
import { isSha256Hex } from './hash'
import { A4, renderPdf, textWidth, wrapText, type PdfColour, type PdfFont, type PdfImage, type PdfOp } from './pdf'
import { fitInto } from './logo'

/** The entries of a buyer file, in the manifest. */
export const BUYER_FILE_ENTRIES = { summary: 'summary.json', checks: 'checks.json', spine: 'spine.json' } as const
/** The one entry of the PDF rendition's own manifest. */
export const BUYER_FILE_PDF_ENTRY = 'buyer-file.pdf'
/** The kinds of issued file rows. The PDF is issued as a file of its own, about the buyer file. */
export const BUYER_FILE_KIND = 'buyer_file'
export const BUYER_FILE_PDF_KIND = 'buyer_file_pdf'

export type BuyerFileStatus = 'with_compliance' | 'cleared' | 'declined'
export type BuyerFileStepState = 'done' | 'open' | 'try_again' | 'not_needed'

/** `summary.json`. Every field is something a developer may read. */
export interface BuyerFileSummary {
  brokerage: string
  community: string | null
  unit: string | null
  buyer: string
  buyerKind?: 'individual' | 'company' | 'legal_arrangement'
  /** The buyer's status. A file is issued only about a cleared buyer, so it is "cleared"; never the deal's wider status. */
  status: BuyerFileStatus
  issuedAt: string
  /** The named officer who issued the file. Null when no name is on record in this data mode. */
  issuedBy?: string | null
  /** When the buyer, or the deal, was cleared by a recorded decision. */
  clearedAt?: string | null
}

/** `checks.json`: which of the four checks were done. Never what they found. */
export interface BuyerFileChecks {
  steps: { identity: BuyerFileStepState; owners: BuyerFileStepState; sourceOfFunds: BuyerFileStepState; screening: BuyerFileStepState }
}

/* The file spine on a buyer file ------------------------------------------- */

/**
 * The summary recordDecision writes on the event of a decision that cleared
 * its subject. The spine below takes a decision entry only from an event with
 * exactly this summary.
 */
export const CLEARED_DECISION_SUMMARY = 'Decision recorded: cleared'

/**
 * The kinds of entry a developer may see on a buyer file's spine (brief 6.7:
 * the file spine "appears ... on the buyer file"). Checks that were done and
 * the decision that cleared the buyer. Nothing else: no upload, no match, no
 * risk rating, no hold, no failed or repeated check, no report, no share.
 */
export type DeveloperSpineKind = 'identity_checked' | 'screened' | 'funds_verified' | 'buyer_cleared'

export const DEVELOPER_SPINE_KINDS: readonly DeveloperSpineKind[] = ['identity_checked', 'screened', 'funds_verified', 'buyer_cleared']

/** Which event kind on the buyer feeds each check entry. Read nowhere else. */
const CHECK_EVENT_KINDS: Readonly<Record<Exclude<DeveloperSpineKind, 'buyer_cleared'>, readonly string[]>> = {
  /* A check passed with the provider, or a verified identity received through a share (the app's IDENTITY_REUSED_EVENT): both are an identity check done. */
  identity_checked: ['verification.passed', 'identity.reused'],
  screened: ['screening.run'],
  funds_verified: ['source_of_funds.verified'],
}

/** `spine.json`: one entry per check done and one for the clearing decision. Every field is something a developer may read. */
export interface DeveloperSpineEntry {
  kind: DeveloperSpineKind
  /** When the event was written. */
  at: string
  /** The event's hash on the brokerage's chain: proof the entry is on the record. Never its position or the hash before it. */
  hash: string
  /** The named officer, for the decision. Null for a check, or where no name is on record. */
  officer: string | null
}

export interface DeveloperSpineInput {
  /** Events about the buyer and about the deal, as the brokerage's officer reads them. */
  events: ReadonlyArray<Pick<EventRecordLike, 'subjectType' | 'subjectId' | 'kind' | 'actor' | 'summary' | 'at' | 'officerOnly' | 'hash'>>
  buyerPartyId: string
  /** The record the clearing decision is on: the buyer, or the deal. */
  clearedOn: { subjectType: 'party' | 'deal'; subjectId: string }
  /** The issue time. Nothing after it is on the file. */
  asAt: string
  /** The officer's name, or null where none is on record. */
  nameOf: (userId: string) => string | null
}

interface EventRecordLike {
  subjectType: string
  subjectId: string
  kind: string
  actor: string
  summary: string
  at: string
  officerOnly: boolean
  hash: string
}

const SHA256_HEX = /^[0-9a-f]{64}$/

function newest<T extends { at: string }>(rows: readonly T[]): T | undefined {
  let found: T | undefined
  for (const row of rows) if (found === undefined || row.at >= found.at) found = row
  return found
}

/**
 * The spine a developer may see. Officer-only events never enter. A check
 * shows once, at its latest time, so a check done twice reads like a check
 * done once. The decision shows only when the newest decision event on the
 * cleared record is the clearing one. Newest first, as the spine reads.
 */
export function developerSpineEntries(input: DeveloperSpineInput): DeveloperSpineEntry[] {
  const visible = input.events.filter((event) => event.officerOnly === false && event.at <= input.asAt && SHA256_HEX.test(event.hash))
  const entries: DeveloperSpineEntry[] = []
  for (const kind of ['identity_checked', 'screened', 'funds_verified'] as const) {
    const found = newest(visible.filter((event) => event.subjectType === 'party' && event.subjectId === input.buyerPartyId && CHECK_EVENT_KINDS[kind].includes(event.kind)))
    if (found !== undefined) entries.push({ kind, at: found.at, hash: found.hash, officer: null })
  }
  const decisions = visible.filter((event) => event.subjectType === input.clearedOn.subjectType && event.subjectId === input.clearedOn.subjectId && event.kind === 'decision.recorded')
  const latest = newest(decisions)
  if (latest !== undefined && latest.summary === CLEARED_DECISION_SUMMARY) {
    entries.push({ kind: 'buyer_cleared', at: latest.at, hash: latest.hash, officer: input.nameOf(latest.actor) })
  }
  return entries.sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0))
}

/**
 * Read a stored `spine.json` back, keeping only well-formed entries of the
 * kinds above with exactly their fields. A file issued before the spine was
 * kept has none (null).
 */
export function readDeveloperSpine(value: unknown): DeveloperSpineEntry[] | null {
  if (!Array.isArray(value)) return null
  const keys = ['at', 'hash', 'kind', 'officer'].join()
  return value.filter((item: unknown): item is DeveloperSpineEntry => {
    if (typeof item !== 'object' || item === null) return false
    const row = item as Record<string, unknown>
    return (
      Object.keys(row).sort().join() === keys &&
      (DEVELOPER_SPINE_KINDS as readonly unknown[]).includes(row['kind']) &&
      typeof row['at'] === 'string' &&
      typeof row['hash'] === 'string' &&
      SHA256_HEX.test(row['hash']) &&
      (row['officer'] === null || (typeof row['officer'] === 'string' && row['kind'] === 'buyer_cleared'))
    )
  })
}

/* File numbers and root hashes ----------------------------------------------- */

const FILE_NUMBER = /^IL-([0-9A-F]{4})-([0-9A-F]{4})-([0-9A-F]{4})$/

/**
 * The file number printed on a buyer file: `IL-` and the first twelve hex
 * digits of the root hash in three groups, for example `IL-3F2A-91C0-7B4E`.
 * Short enough to read out on the phone, long enough (48 bits) that two files
 * of one platform do not share one in practice. The root hash stays the proof.
 */
export function fileNumberFor(rootHash: string): string {
  if (!isSha256Hex(rootHash)) throw new Error('A file number needs a root hash')
  const head = rootHash.slice(0, 12).toUpperCase()
  return `IL-${head.slice(0, 4)}-${head.slice(4, 8)}-${head.slice(8, 12)}`
}

/** A file number as someone typed it, or null when it is not one. Spaces and case do not matter, nor a missing prefix. */
export function normaliseFileNumber(text: string): string | null {
  const compact = text.trim().toUpperCase().replace(/[\s_]/g, '')
  const bare = compact.startsWith('IL-') ? compact.slice(3) : compact.startsWith('IL') ? compact.slice(2) : compact
  const digits = bare.replace(/-/g, '')
  if (!/^[0-9A-F]{12}$/.test(digits)) return null
  const number = `IL-${digits.slice(0, 4)}-${digits.slice(4, 8)}-${digits.slice(8, 12)}`
  return FILE_NUMBER.test(number) ? number : null
}

/** A root hash as someone pasted it, or null when it is not one. Spaces, line breaks and case do not matter. */
export function normaliseRootHash(text: string): string | null {
  const compact = text.trim().toLowerCase().replace(/[\s:]/g, '')
  return isSha256Hex(compact) ? compact : null
}

/** True when a root hash belongs to a file number. */
export function fileNumberMatches(fileNumber: string, rootHash: string): boolean {
  return isSha256Hex(rootHash) && fileNumberFor(rootHash) === fileNumber
}

/** The text the PDF carries in its document information, so a root hash can be read back out of it. */
export const ROOT_HASH_MARKER = 'identlayer-root-hash:'

/**
 * The buyer file root hash a PDF names, read from its document information,
 * or null when it names none. This says which file the PDF claims to be. It
 * proves nothing by itself: the PDF's own hash decides whether it is unchanged.
 */
export function rootHashNamedInPdf(bytes: Uint8Array): string | null {
  const marker = new TextEncoder().encode(ROOT_HASH_MARKER)
  const found = new Set<string>()
  outer: for (let index = 0; index + marker.length + 64 <= bytes.length; index += 1) {
    for (let offset = 0; offset < marker.length; offset += 1) if (bytes[index + offset] !== marker[offset]) continue outer
    let hash = ''
    for (let offset = 0; offset < 64; offset += 1) hash += String.fromCharCode(bytes[index + marker.length + offset] ?? 0)
    if (isSha256Hex(hash)) found.add(hash)
  }
  /* A PDF naming two different files is not one we wrote. */
  return found.size === 1 ? ([...found][0] ?? null) : null
}

/** The manifest of a PDF rendition: one entry, the PDF itself. Its root hash is how an uploaded PDF is found. */
export function pdfRenditionManifest(bytes: Uint8Array): Manifest {
  return buildManifest([{ path: BUYER_FILE_PDF_ENTRY, bytes }])
}

/* The PDF ---------------------------------------------------------------------- */

export interface BuyerFileLogo {
  /** SVG paths in the lockup's own coordinates. */
  mark: string
  word: string
  width: number
  height: number
}

export type BuyerFileTone = 'cleared' | 'progress' | 'declined'

/** Everything the PDF says, already in words. The words come from the app's message files. */
export interface BuyerFilePdfModel {
  fileNumber: string
  rootHash: string
  /** ISO time of issue. Also the PDF's creation date. */
  createdAt: string
  logo: BuyerFileLogo
  /** The brokerage's own logo (./logo.ts), drawn above the title on the first page. Absent when it has none. */
  brokerageLogo?: PdfImage | null
  documentLabel: string
  fileNumberLabel: string
  title: string
  subtitle: string
  status: { label: string; tone: BuyerFileTone }
  facts: ReadonlyArray<{ label: string; value: string }>
  checksTitle: string
  checks: ReadonlyArray<{ label: string; state: string; done: boolean }>
  officerTitle: string
  officerLine: string
  integrityTitle: string
  integrityBody: string
  rootHashLabel: string
  contentsLabel: string
  entries: ReadonlyArray<{ path: string; detail: string }>
  verifyLabel: string
  verifyUrl: string
  footer: string
  /** For example "Page {page} of {pages}", with both placeholders. */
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
const COBALT_700: PdfColour = [0x22, 0x38, 0xb8]
const TONES: Readonly<Record<BuyerFileTone, { tint: PdfColour; text: PdfColour }>> = {
  cleared: { tint: [0xea, 0xf8, 0xef], text: [0x13, 0x69, 0x3a] },
  progress: { tint: [0xee, 0xf2, 0xff], text: [0x22, 0x38, 0xb8] },
  declined: { tint: [0xff, 0xed, 0xed], text: [0xa5, 0x1d, 0x1d] },
}

/* Icons on a 16 unit grid, drawn as strokes. */
const ICON_TICK = 'M4.5 8.25L7 10.75L11.5 5.5'
const ICON_DASH = 'M5 8H11'
const ICON_CLOCK = 'M8 4.5V8L10.5 9.5'
const ICON_CROSS = 'M5.5 5.5L10.5 10.5M10.5 5.5L5.5 10.5'
const ICON_CIRCLE = 'M8 1.5A6.5 6.5 0 1 1 7.99 1.5Z'

const MARGIN = 56
const CONTENT = A4.width - MARGIN * 2
const BOTTOM = A4.height - 64

function icon(ops: PdfOp[], d: string, x: number, y: number, size: number, colour: PdfColour, ring = true): void {
  const scale = size / 16
  if (ring) ops.push({ kind: 'path', d: ICON_CIRCLE, x, y, scale, stroke: colour, lineWidth: 1.1 })
  ops.push({ kind: 'path', d, x, y, scale, stroke: colour, lineWidth: 1.4 })
}

/** The page layout of a buyer file. Pure: the same model always gives the same pages. */
export function buyerFilePdfPages(model: BuyerFilePdfModel): PdfOp[][] {
  const pages: PdfOp[][] = []
  let ops: PdfOp[] = []
  let y = 0

  const header = (): void => {
    const logoHeight = 20
    const scale = logoHeight / model.logo.height
    ops.push({ kind: 'path', d: model.logo.mark, x: MARGIN, y: MARGIN, scale, fill: INK })
    ops.push({ kind: 'path', d: model.logo.word, x: MARGIN, y: MARGIN, scale, fill: INK })
    const labelWidth = textWidth(model.documentLabel, 'bold', 10)
    ops.push({ kind: 'text', x: A4.width - MARGIN - labelWidth, y: MARGIN + 7, text: model.documentLabel, font: 'bold', size: 10, colour: INK })
    const numberWidth = textWidth(model.fileNumber, 'mono', 9.5)
    ops.push({ kind: 'text', x: A4.width - MARGIN - numberWidth, y: MARGIN + 20, text: model.fileNumber, font: 'mono', size: 9.5, colour: INK_2 })
    ops.push({ kind: 'line', x1: MARGIN, y1: MARGIN + 36, x2: A4.width - MARGIN, y2: MARGIN + 36, colour: LINE, lineWidth: 0.75 })
    y = MARGIN + 36
  }
  const newPage = (): void => {
    ops = []
    pages.push(ops)
    header()
    y += 20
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
  const sectionTitle = (text: string): void => {
    ensure(44)
    y += 28
    ops.push({ kind: 'text', x: MARGIN, y, text, font: 'bold', size: 12, colour: INK })
    y += 10
  }

  newPage()

  /* The brokerage's logo, when it has one: at most 160 by 44, its shape kept. */
  if (model.brokerageLogo) {
    const size = fitInto(model.brokerageLogo.pixelWidth, model.brokerageLogo.pixelHeight, 160, 44)
    ops.push({ kind: 'image', x: MARGIN, y, width: size.width, height: size.height, image: model.brokerageLogo })
    y += size.height + 8
  }

  /* Title, subtitle and status. */
  paragraph(model.title, 'bold', 22, INK, CONTENT, MARGIN, 28)
  y += 4
  paragraph(model.subtitle, 'regular', 11, INK_2, CONTENT * 0.8)
  y += 12
  const tone = TONES[model.status.tone]
  const pillText = textWidth(model.status.label, 'bold', 9.5)
  ops.push({ kind: 'rect', x: MARGIN, y, width: pillText + 34, height: 22, radius: 11, fill: tone.tint })
  icon(ops, model.status.tone === 'cleared' ? ICON_TICK : model.status.tone === 'declined' ? ICON_CROSS : ICON_CLOCK, MARGIN + 8, y + 4, 14, tone.text)
  ops.push({ kind: 'text', x: MARGIN + 26, y: y + 14.5, text: model.status.label, font: 'bold', size: 9.5, colour: tone.text })
  y += 22

  /* Facts, three columns. */
  y += 14
  const column = (CONTENT - 48) / 3
  for (let index = 0; index < model.facts.length; index += 3) {
    const row = model.facts.slice(index, index + 3)
    const heights = row.map((fact) => wrapText(fact.value, 'regular', 10.5, column).length)
    const height = 16 + Math.max(...heights) * 15
    ensure(height + 6)
    row.forEach((fact, position) => {
      const x = MARGIN + position * (column + 24)
      ops.push({ kind: 'text', x, y: y + 12, text: fact.label, font: 'regular', size: 8.5, colour: INK_2 })
      wrapText(fact.value, 'regular', 10.5, column).forEach((line, lineIndex) => {
        ops.push({ kind: 'text', x, y: y + 27 + lineIndex * 15, text: line, font: 'regular', size: 10.5, colour: INK })
      })
    })
    y += height + 6
  }

  /* What was checked. */
  sectionTitle(model.checksTitle)
  for (const check of model.checks) {
    ensure(26)
    ops.push({ kind: 'line', x1: MARGIN, y1: y, x2: A4.width - MARGIN, y2: y, colour: LINE, lineWidth: 0.6 })
    const colour = check.done ? TONES.cleared.text : INK_3
    icon(ops, check.done ? ICON_TICK : ICON_DASH, MARGIN, y + 5, 14, colour)
    ops.push({ kind: 'text', x: MARGIN + 24, y: y + 16, text: check.label, font: 'regular', size: 10.5, colour: INK })
    const stateWidth = textWidth(check.state, 'regular', 9.5)
    ops.push({ kind: 'text', x: A4.width - MARGIN - stateWidth, y: y + 16, text: check.state, font: 'regular', size: 9.5, colour: check.done ? TONES.cleared.text : INK_2 })
    y += 24
  }
  ops.push({ kind: 'line', x1: MARGIN, y1: y, x2: A4.width - MARGIN, y2: y, colour: LINE, lineWidth: 0.6 })

  /* The named officer. */
  sectionTitle(model.officerTitle)
  paragraph(model.officerLine, 'regular', 10.5, INK)

  /* How to check this file. */
  const inner = MARGIN + 24
  const innerWidth = CONTENT - 48
  const bodyLines = wrapText(model.integrityBody, 'regular', 9.5, innerWidth)
  const urlLines = wrapText(model.verifyUrl, 'mono', 9, innerWidth)
  const boxHeight = 30 + 4 + bodyLines.length * 14 + 20 + 13 + 20 + model.entries.length * 13 + 20 + 13 + (urlLines.length - 1) * 13 + 22
  ensure(boxHeight + 24)
  y += 24
  const top = y
  ops.push({ kind: 'rect', x: MARGIN, y: top, width: CONTENT, height: boxHeight, radius: 14, fill: MIST })
  y = top + 30
  ops.push({ kind: 'text', x: inner, y, text: model.integrityTitle, font: 'bold', size: 11, colour: INK })
  y += 4
  for (const line of bodyLines) {
    y += 14
    ops.push({ kind: 'text', x: inner, y, text: line, font: 'regular', size: 9.5, colour: INK_2 })
  }
  y += 20
  ops.push({ kind: 'text', x: inner, y, text: model.rootHashLabel, font: 'regular', size: 8.5, colour: INK_2 })
  y += 13
  ops.push({ kind: 'text', x: inner, y, text: model.rootHash, font: 'mono', size: 8.5, colour: INK })
  y += 20
  ops.push({ kind: 'text', x: inner, y, text: model.contentsLabel, font: 'regular', size: 8.5, colour: INK_2 })
  for (const entry of model.entries) {
    y += 13
    ops.push({ kind: 'text', x: inner, y, text: entry.path, font: 'mono', size: 8.5, colour: INK })
    ops.push({ kind: 'text', x: inner + 96, y, text: entry.detail, font: 'mono', size: 8.5, colour: INK_2 })
  }
  y += 20
  ops.push({ kind: 'text', x: inner, y, text: model.verifyLabel, font: 'regular', size: 8.5, colour: INK_2 })
  y += 13
  urlLines.forEach((line, index) => {
    ops.push({ kind: 'text', x: inner, y: y + index * 13, text: line, font: 'mono', size: 9, colour: COBALT_700 })
  })
  ops.push({ kind: 'link', x: inner, y: y - 10, width: innerWidth, height: urlLines.length * 13 + 4, url: model.verifyUrl })
  y = top + boxHeight

  /* Footer on every page. */
  pages.forEach((page, index) => {
    const footerLines = wrapText(model.footer, 'regular', 8, CONTENT - 80)
    footerLines.forEach((line, lineIndex) => {
      page.push({ kind: 'text', x: MARGIN, y: A4.height - 44 - (footerLines.length - 1 - lineIndex) * 11, text: line, font: 'regular', size: 8, colour: INK_2 })
    })
    const label = model.pageLabel.replace('{page}', String(index + 1)).replace('{pages}', String(pages.length))
    page.push({ kind: 'text', x: A4.width - MARGIN - textWidth(label, 'regular', 8), y: A4.height - 44, text: label, font: 'regular', size: 8, colour: INK_2 })
  })
  return pages
}

/** The buyer file as PDF bytes. The same model always gives the same bytes. */
export function renderBuyerFilePdf(model: BuyerFilePdfModel): Uint8Array {
  return renderPdf({
    width: A4.width,
    height: A4.height,
    pages: buyerFilePdfPages(model),
    info: {
      title: model.metaTitle,
      subject: model.metaSubject,
      keywords: `${model.fileNumber} ${ROOT_HASH_MARKER}${model.rootHash}`,
      createdAt: model.createdAt,
    },
  })
}

/** A manifest entry in a line a person can read: its size and the start of its hash. */
export function describeEntry(entry: ManifestEntry, sizeText: string): string {
  return `${sizeText}  sha256 ${entry.sha256.slice(0, 24)}...`
}
