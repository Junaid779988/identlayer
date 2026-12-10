/**
 * A small PDF writer for issued files.
 *
 * Why not a library: an issued file must come out byte for byte the same from
 * the same input, on any machine, with no headless browser and no fonts to
 * install. This writer uses the three standard PDF fonts every reader has
 * (Helvetica, Helvetica Bold and Courier, WinAnsi encoding), writes every
 * stream uncompressed, sets no random document id and takes its dates from
 * the caller. The same spec always gives the same bytes.
 *
 * Coordinates are in points from the top-left corner of the page, the way a
 * layout is usually thought about. Text is placed by its baseline.
 */

export type PdfFont = 'regular' | 'bold' | 'mono'
/** Red, green and blue, 0 to 255. */
export type PdfColour = readonly [number, number, number]

export type PdfOp =
  | { kind: 'text'; x: number; y: number; text: string; font: PdfFont; size: number; colour: PdfColour }
  | { kind: 'rect'; x: number; y: number; width: number; height: number; radius?: number; fill?: PdfColour; stroke?: PdfColour; lineWidth?: number }
  | { kind: 'line'; x1: number; y1: number; x2: number; y2: number; colour: PdfColour; lineWidth: number }
  /** An SVG path (absolute M, L, H, V, C, Q, A and Z), drawn with its origin at x, y and scaled. */
  | { kind: 'path'; d: string; x: number; y: number; scale: number; fill?: PdfColour; stroke?: PdfColour; lineWidth?: number }
  /** A clickable area that opens an address. */
  | { kind: 'link'; x: number; y: number; width: number; height: number; url: string }
  /** A raster image drawn into the box (./logo.ts builds one from a PNG or JPEG). */
  | { kind: 'image'; x: number; y: number; width: number; height: number; image: PdfImage }

/**
 * A raster image as the PDF holds it (ISO 32000-1, 8.9.5 "Image dictionaries"):
 * its size in pixels, colour space, the filter its data is already encoded
 * with (DCTDecode for JPEG bytes as they are, FlateDecode for zlib data), and
 * an optional 8-bit alpha channel, written as a soft mask (11.6.5.3).
 */
export interface PdfImage {
  pixelWidth: number
  pixelHeight: number
  colourSpace: 'DeviceRGB' | 'DeviceGray'
  filter: 'DCTDecode' | 'FlateDecode'
  data: Uint8Array
  /** FlateDecode data of one grey sample per pixel, or null. */
  alpha: Uint8Array | null
}

export interface PdfInfo {
  title: string
  subject?: string
  keywords?: string
  /** ISO 8601. Written as the creation date, so the output does not depend on the clock. */
  createdAt: string
}

export interface PdfSpec {
  width: number
  height: number
  pages: readonly (readonly PdfOp[])[]
  info: PdfInfo
}

/** A4 in points. */
export const A4 = { width: 595.28, height: 841.89 } as const

export class PdfError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'PdfError'
  }
}

/* Metrics ------------------------------------------------------------------ */

/** Advance widths of the printable ASCII characters (32 to 126), in thousandths of the font size, from the Adobe core font metrics. */
const HELVETICA = [
  278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556, 1015, 667,
  667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556, 333, 556, 556, 500,
  556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584,
]
const HELVETICA_BOLD = [
  278, 333, 474, 556, 556, 889, 722, 238, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 333, 333, 584, 584, 584, 611, 975, 722,
  722, 722, 722, 667, 611, 778, 722, 278, 556, 722, 611, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 333, 278, 333, 584, 556, 333, 556, 611, 556,
  611, 556, 333, 611, 611, 278, 278, 556, 278, 889, 611, 611, 611, 611, 389, 556, 333, 611, 556, 778, 556, 556, 500, 389, 280, 389, 584,
]
const BULLET = 0x95
const BULLET_WIDTH = 350

/** Typographic characters that WinAnsi has no slot for in the ASCII range, mapped to plain ones. */
const PLAIN: Readonly<Record<string, string>> = {
  '‘': "'",
  '’': "'",
  '“': '"',
  '”': '"',
  '–': '-',
  '—': '-',
  '…': '...',
  ' ': ' ',
}

/** Text as WinAnsi codes. Anything outside WinAnsi becomes a question mark, never a silent drop. */
export function winAnsiCodes(text: string): number[] {
  const codes: number[] = []
  for (const char of text.normalize('NFC')) {
    const plain = PLAIN[char]
    if (plain !== undefined) {
      for (const part of plain) codes.push(part.charCodeAt(0))
      continue
    }
    if (char === '•') {
      codes.push(BULLET)
      continue
    }
    const code = char.codePointAt(0) ?? 63
    codes.push((code >= 32 && code <= 126) || (code >= 161 && code <= 255) ? code : 63)
  }
  return codes
}

function charWidth(code: number, font: PdfFont): number {
  if (font === 'mono') return 600
  if (code === BULLET) return BULLET_WIDTH
  const table = font === 'bold' ? HELVETICA_BOLD : HELVETICA
  /* Latin-1 letters take the width of a lowercase letter: close enough for names, and only names use them. */
  return code >= 32 && code <= 126 ? (table[code - 32] ?? 556) : 556
}

/** Width of a line of text in points. */
export function textWidth(text: string, font: PdfFont, size: number): number {
  return (winAnsiCodes(text).reduce((sum, code) => sum + charWidth(code, font), 0) * size) / 1000
}

/** Break text into lines no wider than maxWidth, at spaces. A word longer than a line is broken where it must be. */
export function wrapText(text: string, font: PdfFont, size: number, maxWidth: number): string[] {
  const lines: string[] = []
  for (const paragraph of text.split('\n')) {
    let line = ''
    for (const word of paragraph.split(/ +/).filter((part) => part !== '')) {
      const candidate = line === '' ? word : `${line} ${word}`
      if (textWidth(candidate, font, size) <= maxWidth) {
        line = candidate
        continue
      }
      if (line !== '') lines.push(line)
      let rest = word
      while (textWidth(rest, font, size) > maxWidth && rest.length > 1) {
        let cut = rest.length - 1
        while (cut > 1 && textWidth(rest.slice(0, cut), font, size) > maxWidth) cut -= 1
        lines.push(rest.slice(0, cut))
        rest = rest.slice(cut)
      }
      line = rest
    }
    lines.push(line)
  }
  return lines
}

/* Output helpers ------------------------------------------------------------- */

/** A number as PDF writes it: at most three decimals, no trailing zeros, no exponent. */
export function pdfNumber(value: number): string {
  if (!Number.isFinite(value)) throw new PdfError('A number in the page is not finite')
  const rounded = Math.round(value * 1000) / 1000
  const text = (Object.is(rounded, -0) ? 0 : rounded).toFixed(3).replace(/\.?0+$/, '')
  return text === '-0' ? '0' : text
}

/** A PDF literal string from WinAnsi codes, with every byte outside printable ASCII written as an octal escape. */
function literal(codes: readonly number[]): string {
  let out = '('
  for (const code of codes) {
    if (code === 40 || code === 41 || code === 92) out += `\\${String.fromCharCode(code)}`
    else if (code >= 32 && code <= 126) out += String.fromCharCode(code)
    else out += `\\${code.toString(8).padStart(3, '0')}`
  }
  return `${out})`
}

export function pdfString(text: string): string {
  return literal(winAnsiCodes(text))
}

function colour(value: PdfColour): string {
  return value.map((part) => pdfNumber(Math.min(255, Math.max(0, part)) / 255)).join(' ')
}

/** `D:YYYYMMDDHHmmSSZ` from an ISO time. */
export function pdfDate(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) throw new PdfError('The creation date is not a date')
  const digits = date.toISOString().replace(/[-:T]/g, '').slice(0, 14)
  return `D:${digits}Z`
}

/* SVG paths ------------------------------------------------------------------ */

type Point = readonly [number, number]

/** Cubic segments for an SVG elliptical arc, following the SVG implementation notes (F.6). */
export function arcToCubics(from: Point, rxIn: number, ryIn: number, rotation: number, largeArc: boolean, sweep: boolean, to: Point): Array<[Point, Point, Point]> {
  const [x1, y1] = from
  const [x2, y2] = to
  if (x1 === x2 && y1 === y2) return []
  let rx = Math.abs(rxIn)
  let ry = Math.abs(ryIn)
  if (rx === 0 || ry === 0) return [[from, to, to]]
  const phi = (rotation * Math.PI) / 180
  const cos = Math.cos(phi)
  const sin = Math.sin(phi)
  const dx = (x1 - x2) / 2
  const dy = (y1 - y2) / 2
  const x1p = cos * dx + sin * dy
  const y1p = -sin * dx + cos * dy
  const lambda = (x1p * x1p) / (rx * rx) + (y1p * y1p) / (ry * ry)
  if (lambda > 1) {
    rx *= Math.sqrt(lambda)
    ry *= Math.sqrt(lambda)
  }
  const numerator = rx * rx * ry * ry - rx * rx * y1p * y1p - ry * ry * x1p * x1p
  const denominator = rx * rx * y1p * y1p + ry * ry * x1p * x1p
  let factor = Math.sqrt(Math.max(0, numerator / denominator))
  if (largeArc === sweep) factor = -factor
  const cxp = (factor * rx * y1p) / ry
  const cyp = (-factor * ry * x1p) / rx
  const cx = cos * cxp - sin * cyp + (x1 + x2) / 2
  const cy = sin * cxp + cos * cyp + (y1 + y2) / 2
  const angle = (ux: number, uy: number, vx: number, vy: number): number => {
    const sign = ux * vy - uy * vx < 0 ? -1 : 1
    const dot = (ux * vx + uy * vy) / (Math.hypot(ux, uy) * Math.hypot(vx, vy))
    return sign * Math.acos(Math.min(1, Math.max(-1, dot)))
  }
  const theta1 = angle(1, 0, (x1p - cxp) / rx, (y1p - cyp) / ry)
  let delta = angle((x1p - cxp) / rx, (y1p - cyp) / ry, (-x1p - cxp) / rx, (-y1p - cyp) / ry)
  if (!sweep && delta > 0) delta -= 2 * Math.PI
  if (sweep && delta < 0) delta += 2 * Math.PI
  const segments = Math.max(1, Math.ceil(Math.abs(delta) / (Math.PI / 2) - 1e-9))
  const step = delta / segments
  const k = (4 / 3) * Math.tan(step / 4)
  const point = (t: number): Point => [cx + rx * Math.cos(t) * cos - ry * Math.sin(t) * sin, cy + rx * Math.cos(t) * sin + ry * Math.sin(t) * cos]
  const derivative = (t: number): Point => [-rx * Math.sin(t) * cos - ry * Math.cos(t) * sin, -rx * Math.sin(t) * sin + ry * Math.cos(t) * cos]
  const curves: Array<[Point, Point, Point]> = []
  for (let index = 0; index < segments; index += 1) {
    const a = theta1 + index * step
    const b = a + step
    const pa = point(a)
    const pb = index === segments - 1 ? to : point(b)
    const da = derivative(a)
    const db = derivative(b)
    curves.push([
      [pa[0] + k * da[0], pa[1] + k * da[1]],
      [pb[0] - k * db[0], pb[1] - k * db[1]],
      pb,
    ])
  }
  return curves
}

/** PDF path operators for an SVG path made of absolute commands. */
export function svgPathToPdf(d: string): string {
  const tokens = d.match(/[A-Za-z]|-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/g) ?? []
  let index = 0
  const ops: string[] = []
  let current: Point = [0, 0]
  let start: Point = [0, 0]
  let command = ''
  const num = (): number => {
    const token = tokens[index]
    index += 1
    const value = Number(token)
    if (token === undefined || !Number.isFinite(value)) throw new PdfError('The path has a missing number')
    return value
  }
  const n = pdfNumber
  while (index < tokens.length) {
    const token = tokens[index] ?? ''
    if (/[A-Za-z]/.test(token)) {
      command = token
      index += 1
      if (command === 'Z' || command === 'z') {
        ops.push('h')
        current = start
        continue
      }
    }
    switch (command) {
      case 'M': {
        current = [num(), num()]
        start = current
        ops.push(`${n(current[0])} ${n(current[1])} m`)
        command = 'L'
        break
      }
      case 'L':
        current = [num(), num()]
        ops.push(`${n(current[0])} ${n(current[1])} l`)
        break
      case 'H':
        current = [num(), current[1]]
        ops.push(`${n(current[0])} ${n(current[1])} l`)
        break
      case 'V':
        current = [current[0], num()]
        ops.push(`${n(current[0])} ${n(current[1])} l`)
        break
      case 'C': {
        const values = [num(), num(), num(), num(), num(), num()]
        current = [values[4] ?? 0, values[5] ?? 0]
        ops.push(`${values.map(n).join(' ')} c`)
        break
      }
      case 'Q': {
        const control: Point = [num(), num()]
        const end: Point = [num(), num()]
        const c1: Point = [current[0] + ((control[0] - current[0]) * 2) / 3, current[1] + ((control[1] - current[1]) * 2) / 3]
        const c2: Point = [end[0] + ((control[0] - end[0]) * 2) / 3, end[1] + ((control[1] - end[1]) * 2) / 3]
        ops.push(`${n(c1[0])} ${n(c1[1])} ${n(c2[0])} ${n(c2[1])} ${n(end[0])} ${n(end[1])} c`)
        current = end
        break
      }
      case 'A': {
        const rx = num()
        const ry = num()
        const rotation = num()
        const large = num() !== 0
        const sweep = num() !== 0
        const end: Point = [num(), num()]
        for (const [c1, c2, p] of arcToCubics(current, rx, ry, rotation, large, sweep, end)) {
          ops.push(`${n(c1[0])} ${n(c1[1])} ${n(c2[0])} ${n(c2[1])} ${n(p[0])} ${n(p[1])} c`)
        }
        current = end
        break
      }
      default:
        throw new PdfError(`The path command "${command}" is not supported`)
    }
  }
  return ops.join('\n')
}

/* Pages ---------------------------------------------------------------------- */

const FONT_NAME: Readonly<Record<PdfFont, string>> = { regular: 'F1', bold: 'F2', mono: 'F3' }
const KAPPA = 0.5522847498

function rectPath(x: number, y: number, width: number, height: number, radius: number): string {
  const n = pdfNumber
  const r = Math.max(0, Math.min(radius, width / 2, height / 2))
  if (r === 0) return `${n(x)} ${n(y)} ${n(width)} ${n(height)} re`
  const k = r * KAPPA
  const right = x + width
  const top = y + height
  return [
    `${n(x + r)} ${n(y)} m`,
    `${n(right - r)} ${n(y)} l`,
    `${n(right - r + k)} ${n(y)} ${n(right)} ${n(y + r - k)} ${n(right)} ${n(y + r)} c`,
    `${n(right)} ${n(top - r)} l`,
    `${n(right)} ${n(top - r + k)} ${n(right - r + k)} ${n(top)} ${n(right - r)} ${n(top)} c`,
    `${n(x + r)} ${n(top)} l`,
    `${n(x + r - k)} ${n(top)} ${n(x)} ${n(top - r + k)} ${n(x)} ${n(top - r)} c`,
    `${n(x)} ${n(y + r)} l`,
    `${n(x)} ${n(y + r - k)} ${n(x + r - k)} ${n(y)} ${n(x + r)} ${n(y)} c`,
    'h',
  ].join('\n')
}

function paint(fill: PdfColour | undefined, stroke: PdfColour | undefined, lineWidth: number | undefined): string[] {
  const out: string[] = []
  if (fill) out.push(`${colour(fill)} rg`)
  if (stroke) out.push(`${colour(stroke)} RG`, `${pdfNumber(lineWidth ?? 1)} w`)
  return out
}

function paintOp(fill: PdfColour | undefined, stroke: PdfColour | undefined): string {
  return fill && stroke ? 'B' : fill ? 'f' : stroke ? 'S' : 'n'
}

function contentFor(ops: readonly PdfOp[], height: number): { stream: string; links: Array<Extract<PdfOp, { kind: 'link' }>>; images: PdfImage[] } {
  const n = pdfNumber
  const out: string[] = []
  const links: Array<Extract<PdfOp, { kind: 'link' }>> = []
  const images: PdfImage[] = []
  for (const op of ops) {
    switch (op.kind) {
      case 'image':
        images.push(op.image)
        out.push('q', `${n(op.width)} 0 0 ${n(op.height)} ${n(op.x)} ${n(height - op.y - op.height)} cm`, `/Im${images.length} Do`, 'Q')
        break
      case 'text':
        out.push('BT', `/${FONT_NAME[op.font]} ${n(op.size)} Tf`, `${colour(op.colour)} rg`, `${n(op.x)} ${n(height - op.y)} Td`, `${pdfString(op.text)} Tj`, 'ET')
        break
      case 'rect':
        out.push('q', ...paint(op.fill, op.stroke, op.lineWidth), rectPath(op.x, height - op.y - op.height, op.width, op.height, op.radius ?? 0), paintOp(op.fill, op.stroke), 'Q')
        break
      case 'line':
        out.push('q', `${colour(op.colour)} RG`, `${n(op.lineWidth)} w`, '1 J', `${n(op.x1)} ${n(height - op.y1)} m`, `${n(op.x2)} ${n(height - op.y2)} l`, 'S', 'Q')
        break
      case 'path':
        out.push(
          'q',
          `${n(op.scale)} 0 0 ${n(-op.scale)} ${n(op.x)} ${n(height - op.y)} cm`,
          ...paint(op.fill, op.stroke, op.lineWidth === undefined ? undefined : op.lineWidth / op.scale),
          '1 J 1 j',
          svgPathToPdf(op.d),
          paintOp(op.fill, op.stroke),
          'Q',
        )
        break
      case 'link':
        links.push(op)
        break
    }
  }
  return { stream: out.join('\n'), links, images }
}

function binaryText(bytes: Uint8Array): string {
  let text = ''
  for (let index = 0; index < bytes.length; index += 8192) text += String.fromCharCode(...bytes.subarray(index, index + 8192))
  return text
}

function latin1Bytes(text: string): Uint8Array {
  const bytes = new Uint8Array(text.length)
  for (let index = 0; index < text.length; index += 1) {
    const code = text.charCodeAt(index)
    if (code > 255) throw new PdfError('The output holds a character outside one byte')
    bytes[index] = code
  }
  return bytes
}

/** Write the document. The same spec always gives the same bytes. */
export function renderPdf(spec: PdfSpec): Uint8Array {
  if (spec.pages.length === 0) throw new PdfError('A document needs at least one page')
  const objects: string[] = []
  const add = (body: string): number => {
    objects.push(body)
    return objects.length
  }
  const catalog = add('')
  const pages = add('')
  const fonts = [
    add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>'),
    add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>'),
    add('<< /Type /Font /Subtype /Type1 /BaseFont /Courier /Encoding /WinAnsiEncoding >>'),
  ]
  const infoParts = [`/Title ${pdfString(spec.info.title)}`, '/Creator (identlayer)', '/Producer (identlayer)', `/CreationDate ${pdfString(pdfDate(spec.info.createdAt))}`]
  if (spec.info.subject !== undefined) infoParts.push(`/Subject ${pdfString(spec.info.subject)}`)
  if (spec.info.keywords !== undefined) infoParts.push(`/Keywords ${pdfString(spec.info.keywords)}`)
  const info = add(`<< ${infoParts.join(' ')} >>`)
  const kids: number[] = []
  for (const pageOps of spec.pages) {
    const { stream, links, images } = contentFor(pageOps, spec.height)
    const content = add(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`)
    const imageIds = images.map((image) => {
      const mask =
        image.alpha === null
          ? null
          : add(`<< /Type /XObject /Subtype /Image /Width ${image.pixelWidth} /Height ${image.pixelHeight} /ColorSpace /DeviceGray /BitsPerComponent 8 /Filter /FlateDecode /Length ${image.alpha.length} >>\nstream\n${binaryText(image.alpha)}\nendstream`)
      const maskText = mask === null ? '' : ` /SMask ${mask} 0 R`
      return add(
        `<< /Type /XObject /Subtype /Image /Width ${image.pixelWidth} /Height ${image.pixelHeight} /ColorSpace /${image.colourSpace} /BitsPerComponent 8 /Filter /${image.filter}${maskText} /Length ${image.data.length} >>\nstream\n${binaryText(image.data)}\nendstream`,
      )
    })
    const annots = links.map((link) =>
      add(
        `<< /Type /Annot /Subtype /Link /Rect [${[link.x, spec.height - link.y - link.height, link.x + link.width, spec.height - link.y].map(pdfNumber).join(' ')}] /Border [0 0 0] /A << /S /URI /URI ${pdfString(link.url)} >> >>`,
      ),
    )
    const xobjects = imageIds.length > 0 ? ` /XObject << ${imageIds.map((id, index) => `/Im${index + 1} ${id} 0 R`).join(' ')} >>` : ''
    const resources = `/Resources << /Font << /F1 ${fonts[0]} 0 R /F2 ${fonts[1]} 0 R /F3 ${fonts[2]} 0 R >>${xobjects} >>`
    const annotText = annots.length > 0 ? ` /Annots [${annots.map((id) => `${id} 0 R`).join(' ')}]` : ''
    kids.push(add(`<< /Type /Page /Parent ${pages} 0 R /MediaBox [0 0 ${pdfNumber(spec.width)} ${pdfNumber(spec.height)}] ${resources} /Contents ${content} 0 R${annotText} >>`))
  }
  objects[catalog - 1] = `<< /Type /Catalog /Pages ${pages} 0 R >>`
  objects[pages - 1] = `<< /Type /Pages /Kids [${kids.map((id) => `${id} 0 R`).join(' ')}] /Count ${kids.length} >>`

  let out = '%PDF-1.7\n%âãÏÓ\n'
  const offsets: number[] = []
  objects.forEach((body, position) => {
    offsets.push(out.length)
    out += `${position + 1} 0 obj\n${body}\nendobj\n`
  })
  const xref = out.length
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`
  for (const offset of offsets) out += `${String(offset).padStart(10, '0')} 00000 n \n`
  out += `trailer\n<< /Size ${objects.length + 1} /Root ${catalog} 0 R /Info ${info} 0 R >>\nstartxref\n${xref}\n%%EOF\n`
  return latin1Bytes(out)
}

/** True when the bytes start the way a PDF does. */
export function looksLikePdf(bytes: Uint8Array): boolean {
  return bytes.length >= 5 && bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46 && bytes[4] === 0x2d
}
