/**
 * A brokerage's logo: the checks on an upload, and the image the buyer file
 * PDF draws. Pure; decompression is passed in, so core loads no zlib.
 *
 * Formats are read from the file's own bytes, never from its name or the
 * browser's type. Only PNG and JPEG: an SVG can carry script, and the PDF
 * writer (./pdf.ts) can draw these two.
 *
 * PNG: the signature and the IHDR chunk come first (PNG Specification, Third
 * Edition, W3C, sections 5.2 "PNG signature" and 11.2.1 "IHDR Image header":
 * width, height, bit depth, colour type, compression, filter and interlace
 * method). Pixel rows are filtered with one of five filters (section 7.3 and
 * 9 "Filtering") and compressed with zlib (section 10).
 *
 * JPEG: the size is in the frame header (a start of frame marker, SOF0 to
 * SOF15 except DHT C4, JPG C8 and DAC CC) as precision, height, width and
 * the number of components (ITU-T T.81, Annex B.2.2 "Frame header syntax").
 *
 * Limits are ours, not a rule: at most LOGO_MAX_BYTES, each side between
 * LOGO_MIN_SIDE and LOGO_MAX_SIDE pixels, no more than LOGO_MAX_RATIO times
 * wider than tall (or taller than wide). PNG must be 8 bits per sample and
 * not interlaced, so the PDF can draw it without a full image library.
 */
import { PdfError, type PdfImage } from './pdf'

export const LOGO_MAX_BYTES = 512 * 1024
export const LOGO_MIN_SIDE = 64
export const LOGO_MAX_SIDE = 2048
export const LOGO_MAX_RATIO = 6

export type LogoType = 'image/png' | 'image/jpeg'
export const LOGO_TYPES: readonly LogoType[] = ['image/png', 'image/jpeg']
export const LOGO_EXTENSION: Record<LogoType, 'png' | 'jpg'> = { 'image/png': 'png', 'image/jpeg': 'jpg' }

export type LogoRefusal = 'empty' | 'size' | 'type' | 'format' | 'unreadable' | 'too_small' | 'too_large' | 'shape'

export type LogoCheck =
  | { ok: true; type: LogoType; width: number; height: number }
  | { ok: false; reason: LogoRefusal }

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]

function u32(bytes: Uint8Array, at: number): number {
  return ((bytes[at] ?? 0) * 0x1000000 + ((bytes[at + 1] ?? 0) << 16) + ((bytes[at + 2] ?? 0) << 8) + (bytes[at + 3] ?? 0)) >>> 0
}
function u16(bytes: Uint8Array, at: number): number {
  return ((bytes[at] ?? 0) << 8) + (bytes[at + 1] ?? 0)
}
function ascii(bytes: Uint8Array, at: number, length: number): string {
  return String.fromCharCode(...bytes.subarray(at, at + length))
}

export function isPng(bytes: Uint8Array): boolean {
  return bytes.length >= 8 && PNG_SIGNATURE.every((value, index) => bytes[index] === value)
}
export function isJpeg(bytes: Uint8Array): boolean {
  return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff
}

interface PngHeader {
  width: number
  height: number
  bitDepth: number
  colourType: number
  interlace: number
}

function pngHeader(bytes: Uint8Array): PngHeader | null {
  if (bytes.length < 33 || ascii(bytes, 12, 4) !== 'IHDR' || u32(bytes, 8) !== 13) return null
  return { width: u32(bytes, 16), height: u32(bytes, 20), bitDepth: bytes[24] ?? 0, colourType: bytes[25] ?? 0, interlace: bytes[28] ?? 0 }
}

const SOF = new Set([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf])

/** The frame header of a JPEG: its size and number of components. */
export function jpegFrame(bytes: Uint8Array): { width: number; height: number; components: number } | null {
  let at = 2
  while (at + 4 <= bytes.length) {
    if (bytes[at] !== 0xff) return null
    const marker = bytes[at + 1] ?? 0
    if (marker === 0xff) {
      at += 1
      continue
    }
    /* Markers with no length: RSTn, SOI, EOI, TEM. */
    if ((marker >= 0xd0 && marker <= 0xd9) || marker === 0x01) {
      at += 2
      continue
    }
    const length = u16(bytes, at + 2)
    if (length < 2) return null
    if (SOF.has(marker)) {
      if (at + 10 > bytes.length) return null
      return { height: u16(bytes, at + 5), width: u16(bytes, at + 7), components: bytes[at + 9] ?? 0 }
    }
    /* Start of scan before any frame header: not a JPEG we can read. */
    if (marker === 0xda) return null
    at += 2 + length
  }
  return null
}

/** Check an uploaded logo. Says what is wrong in one word the screen has copy for. */
export function inspectLogo(bytes: Uint8Array, zlib?: Pick<Zlib, 'inflate'>): LogoCheck {
  if (bytes.byteLength === 0) return { ok: false, reason: 'empty' }
  if (bytes.byteLength > LOGO_MAX_BYTES) return { ok: false, reason: 'size' }
  let type: LogoType
  let width: number
  let height: number
  if (isPng(bytes)) {
    const header = pngHeader(bytes)
    if (header === null) return { ok: false, reason: 'unreadable' }
    if (header.bitDepth !== 8 || header.interlace !== 0 || ![0, 2, 3, 4, 6].includes(header.colourType)) return { ok: false, reason: 'format' }
    type = 'image/png'
    width = header.width
    height = header.height
  } else if (isJpeg(bytes)) {
    const frame = jpegFrame(bytes)
    if (frame === null) return { ok: false, reason: 'unreadable' }
    /* Grey or colour. Four components (CMYK) draw inverted in many readers. */
    if (frame.components !== 1 && frame.components !== 3) return { ok: false, reason: 'format' }
    type = 'image/jpeg'
    width = frame.width
    height = frame.height
  } else {
    return { ok: false, reason: 'type' }
  }
  if (width === 0 || height === 0) return { ok: false, reason: 'unreadable' }
  if (Math.min(width, height) < LOGO_MIN_SIDE) return { ok: false, reason: 'too_small' }
  if (Math.max(width, height) > LOGO_MAX_SIDE) return { ok: false, reason: 'too_large' }
  if (Math.max(width, height) / Math.min(width, height) > LOGO_MAX_RATIO) return { ok: false, reason: 'shape' }
  /* With an inflater, a PNG's pixels are decoded too (bounded by its header, see decodePng), so a file whose header reads but whose data does not is refused at upload, not found broken on a buyer link or a buyer file. */
  if (type === 'image/png' && zlib !== undefined) {
    try {
      decodePng(bytes, zlib)
    } catch {
      return { ok: false, reason: 'unreadable' }
    }
  }
  return { ok: true, type, width, height }
}

/* Drawing it in the PDF ------------------------------------------------------ */

export interface Zlib {
  /**
   * Inflate at most maxOutputLength bytes, failing (throwing) past it. The
   * caller passes the size the PNG header promises, so a small file that
   * inflates to gigabytes (a decompression bomb) is refused, not decoded.
   * Node: zlib.inflateSync(bytes, { maxOutputLength }).
   */
  inflate(bytes: Uint8Array, maxOutputLength: number): Uint8Array
  deflate(bytes: Uint8Array): Uint8Array
}

/** The pixels of an 8-bit, non-interlaced PNG, as RGB and, when it has one, an alpha channel. */
export function decodePng(bytes: Uint8Array, zlib: Pick<Zlib, 'inflate'>): { width: number; height: number; rgb: Uint8Array; alpha: Uint8Array | null } {
  const header = pngHeader(bytes)
  if (!isPng(bytes) || header === null) throw new PdfError('Not a PNG')
  if (header.bitDepth !== 8 || header.interlace !== 0) throw new PdfError('Only 8-bit, non-interlaced PNG is drawn')
  const channels = ({ 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 } as Record<number, number>)[header.colourType]
  if (channels === undefined) throw new PdfError('Unknown PNG colour type')
  let palette: Uint8Array | null = null
  let transparency: Uint8Array | null = null
  const data: Uint8Array[] = []
  let at = 8
  while (at + 8 <= bytes.length) {
    const length = u32(bytes, at)
    const type = ascii(bytes, at + 4, 4)
    const body = bytes.subarray(at + 8, at + 8 + length)
    if (type === 'PLTE') palette = body
    else if (type === 'tRNS') transparency = body
    else if (type === 'IDAT') data.push(body)
    else if (type === 'IEND') break
    at += 12 + length
  }
  const joined = new Uint8Array(data.reduce((sum, part) => sum + part.length, 0))
  let offset = 0
  for (const part of data) {
    joined.set(part, offset)
    offset += part.length
  }
  const { width, height } = header
  const stride = width * channels
  /* One filter byte and `stride` bytes per row (PNG Specification, 3rd edition, 7.2 "Scanlines"): no valid file inflates to more. */
  const raw = zlib.inflate(joined, height * (stride + 1))
  if (raw.length < height * (stride + 1)) throw new PdfError('The PNG is shorter than its size')
  const pixels = new Uint8Array(height * stride)
  for (let row = 0; row < height; row += 1) {
    const filter = raw[row * (stride + 1)] ?? 0
    const source = row * (stride + 1) + 1
    const out = row * stride
    for (let index = 0; index < stride; index += 1) {
      const x = raw[source + index] ?? 0
      const a = index >= channels ? (pixels[out + index - channels] ?? 0) : 0
      const b = row > 0 ? (pixels[out - stride + index] ?? 0) : 0
      const c = row > 0 && index >= channels ? (pixels[out - stride + index - channels] ?? 0) : 0
      let value: number
      switch (filter) {
        case 0:
          value = x
          break
        case 1:
          value = x + a
          break
        case 2:
          value = x + b
          break
        case 3:
          value = x + ((a + b) >> 1)
          break
        case 4: {
          const p = a + b - c
          const pa = Math.abs(p - a)
          const pb = Math.abs(p - b)
          const pc = Math.abs(p - c)
          value = x + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c)
          break
        }
        default:
          throw new PdfError('Unknown PNG filter')
      }
      pixels[out + index] = value & 0xff
    }
  }
  const count = width * height
  const rgb = new Uint8Array(count * 3)
  let alpha: Uint8Array | null = null
  const opaque = (): Uint8Array => (alpha ??= new Uint8Array(count).fill(255))
  for (let pixel = 0; pixel < count; pixel += 1) {
    const base = pixel * channels
    let r: number
    let g: number
    let b: number
    switch (header.colourType) {
      case 0:
      case 4:
        r = g = b = pixels[base] ?? 0
        if (header.colourType === 4) opaque()[pixel] = pixels[base + 1] ?? 255
        break
      case 2:
        r = pixels[base] ?? 0
        g = pixels[base + 1] ?? 0
        b = pixels[base + 2] ?? 0
        break
      case 3: {
        const entry = pixels[base] ?? 0
        if (palette === null) throw new PdfError('A palette PNG has no palette')
        r = palette[entry * 3] ?? 0
        g = palette[entry * 3 + 1] ?? 0
        b = palette[entry * 3 + 2] ?? 0
        if (transparency !== null && entry < transparency.length) opaque()[pixel] = transparency[entry] ?? 255
        break
      }
      default:
        r = pixels[base] ?? 0
        g = pixels[base + 1] ?? 0
        b = pixels[base + 2] ?? 0
        opaque()[pixel] = pixels[base + 3] ?? 255
    }
    rgb[pixel * 3] = r
    rgb[pixel * 3 + 1] = g
    rgb[pixel * 3 + 2] = b
  }
  return { width, height, rgb, alpha: alpha !== null && (alpha as Uint8Array).some((value) => value !== 255) ? alpha : null }
}

/** The image the PDF writer draws for a logo that passed inspectLogo. JPEG goes in as it is; PNG is decoded and compressed again. */
export function logoPdfImage(bytes: Uint8Array, zlib: Zlib): PdfImage {
  const check = inspectLogo(bytes, zlib)
  if (!check.ok) throw new PdfError(`The logo cannot be drawn: ${check.reason}`)
  if (check.type === 'image/jpeg') {
    const frame = jpegFrame(bytes)
    return { pixelWidth: check.width, pixelHeight: check.height, colourSpace: frame?.components === 1 ? 'DeviceGray' : 'DeviceRGB', filter: 'DCTDecode', data: bytes, alpha: null }
  }
  const decoded = decodePng(bytes, zlib)
  return {
    pixelWidth: decoded.width,
    pixelHeight: decoded.height,
    colourSpace: 'DeviceRGB',
    filter: 'FlateDecode',
    data: zlib.deflate(decoded.rgb),
    alpha: decoded.alpha === null ? null : zlib.deflate(decoded.alpha),
  }
}

/** The size to draw an image in a box, keeping its shape. */
export function fitInto(pixelWidth: number, pixelHeight: number, boxWidth: number, boxHeight: number): { width: number; height: number } {
  const scale = Math.min(boxWidth / pixelWidth, boxHeight / pixelHeight)
  return { width: pixelWidth * scale, height: pixelHeight * scale }
}
