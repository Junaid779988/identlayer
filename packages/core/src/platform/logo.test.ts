import { deflateSync, inflateSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { decodePng, fitInto, inspectLogo, LOGO_MAX_BYTES, logoPdfImage } from './logo'
import { A4, renderPdf } from './pdf'

const zlib = { inflate: (bytes: Uint8Array) => new Uint8Array(inflateSync(bytes)), deflate: (bytes: Uint8Array) => new Uint8Array(deflateSync(bytes)) }

function crc(bytes: Uint8Array): number {
  let c = ~0
  for (const byte of bytes) {
    c ^= byte
    for (let k = 0; k < 8; k += 1) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1
  }
  return ~c >>> 0
}

function chunk(type: string, body: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + body.length)
  const view = new DataView(out.buffer)
  view.setUint32(0, body.length)
  out.set(new TextEncoder().encode(type), 4)
  out.set(body, 8)
  view.setUint32(8 + body.length, crc(out.subarray(4, 8 + body.length)))
  return out
}

/** A PNG of the given size and colour type, every row with the given filter. */
export function png(width: number, height: number, options: { colourType?: number; bitDepth?: number; interlace?: number; filter?: number; pixel?: (x: number, y: number) => number[] } = {}): Uint8Array {
  const colourType = options.colourType ?? 6
  const channels = ({ 0: 1, 2: 3, 4: 2, 6: 4 } as Record<number, number>)[colourType] ?? 4
  const header = new Uint8Array(13)
  const view = new DataView(header.buffer)
  view.setUint32(0, width)
  view.setUint32(4, height)
  header[8] = options.bitDepth ?? 8
  header[9] = colourType
  header[12] = options.interlace ?? 0
  const filter = options.filter ?? 0
  const raw = new Uint8Array(height * (width * channels + 1))
  const pixel = options.pixel ?? ((x, y) => [x % 256, y % 256, 120, x < 4 ? 0 : 255].slice(0, channels))
  for (let y = 0; y < height; y += 1) {
    raw[y * (width * channels + 1)] = filter
    const row: number[] = []
    for (let x = 0; x < width; x += 1) row.push(...pixel(x, y))
    /* Only "None" and "Sub" are written here; Sub stores the difference from the pixel to the left. */
    row.forEach((value, index) => {
      const left = index >= channels ? (row[index - channels] ?? 0) : 0
      raw[y * (width * channels + 1) + 1 + index] = filter === 1 ? (value - left) & 0xff : value
    })
  }
  const parts = [new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', header), chunk('IDAT', new Uint8Array(deflateSync(raw))), chunk('IEND', new Uint8Array())]
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0))
  let at = 0
  for (const part of parts) {
    out.set(part, at)
    at += part.length
  }
  return out
}

function jpeg(width: number, height: number, components = 3): Uint8Array {
  return new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x00, 0x00, 0xff, 0xc0, 0x00, 0x11, 0x08, height >> 8, height & 0xff, width >> 8, width & 0xff, components, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0xff, 0xd9])
}

describe('logo checks', () => {
  it('accepts a PNG and a JPEG within the limits and reads their size from the bytes', () => {
    expect(inspectLogo(png(200, 80))).toEqual({ ok: true, type: 'image/png', width: 200, height: 80 })
    expect(inspectLogo(jpeg(300, 100))).toEqual({ ok: true, type: 'image/jpeg', width: 300, height: 100 })
  })

  it('refuses what is not a PNG or JPEG, whatever it claims to be', () => {
    expect(inspectLogo(new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"></svg>'))).toEqual({ ok: false, reason: 'type' })
    expect(inspectLogo(new Uint8Array())).toEqual({ ok: false, reason: 'empty' })
    expect(inspectLogo(new Uint8Array(LOGO_MAX_BYTES + 1))).toEqual({ ok: false, reason: 'size' })
  })

  it('refuses a logo too small, too large or too long and thin', () => {
    expect(inspectLogo(png(40, 40))).toEqual({ ok: false, reason: 'too_small' })
    expect(inspectLogo(jpeg(4000, 1000))).toEqual({ ok: false, reason: 'too_large' })
    expect(inspectLogo(jpeg(700, 100))).toEqual({ ok: false, reason: 'shape' })
  })

  it('refuses a PNG the PDF cannot draw and a CMYK JPEG', () => {
    expect(inspectLogo(png(100, 100, { bitDepth: 16 }))).toEqual({ ok: false, reason: 'format' })
    expect(inspectLogo(png(100, 100, { interlace: 1 }))).toEqual({ ok: false, reason: 'format' })
    expect(inspectLogo(jpeg(100, 100, 4))).toEqual({ ok: false, reason: 'format' })
    expect(inspectLogo(new Uint8Array([0xff, 0xd8, 0xff, 0xda, 0, 2]))).toEqual({ ok: false, reason: 'unreadable' })
  })
})

describe('drawing the logo', () => {
  it('undoes the row filters and keeps transparency', () => {
    const plain = decodePng(png(70, 66), zlib)
    const sub = decodePng(png(70, 66, { filter: 1 }), zlib)
    expect(sub.rgb).toEqual(plain.rgb)
    expect(plain.rgb.slice(15, 18)).toEqual(new Uint8Array([5, 0, 120]))
    expect(plain.alpha?.[0]).toBe(0)
    expect(plain.alpha?.[10]).toBe(255)
    expect(decodePng(png(70, 66, { colourType: 2 }), zlib).alpha).toBeNull()
  })

  it('puts the logo in the PDF as an image with a soft mask, the same bytes each time', () => {
    const image = logoPdfImage(png(120, 64), zlib)
    const spec = { width: A4.width, height: A4.height, pages: [[{ kind: 'image' as const, x: 56, y: 56, width: 90, height: 48, image }]], info: { title: 'Demo', createdAt: '2026-12-10T00:00:00.000Z' } }
    const first = renderPdf(spec)
    const text = new TextDecoder('latin1').decode(first)
    expect(text).toContain('/Subtype /Image /Width 120 /Height 64 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /FlateDecode /SMask')
    expect(text).toContain('/XObject << /Im1')
    expect(text).toContain('/Im1 Do')
    expect(renderPdf(spec)).toEqual(first)
    const photo = logoPdfImage(jpeg(100, 100), zlib)
    expect(photo.filter).toBe('DCTDecode')
    expect(photo.alpha).toBeNull()
  })

  it('fits an image into a box without changing its shape', () => {
    expect(fitInto(200, 100, 120, 40)).toEqual({ width: 80, height: 40 })
    expect(fitInto(100, 100, 120, 40)).toEqual({ width: 40, height: 40 })
  })
})

describe('review: a logo that inflates past its own size', () => {
  it('asks the inflater for no more than the rows the header promises', () => {
    const asked: Array<number | undefined> = []
    const recording = { inflate: (bytes: Uint8Array, maxOutputLength?: number) => {
      asked.push(maxOutputLength)
      return zlib.inflate(bytes)
    }, deflate: zlib.deflate }
    decodePng(png(70, 66), recording)
    /* 66 rows of one filter byte and 70 RGBA pixels (PNG Specification, 3rd edition, 7.2 "Scanlines" and 9 "Filtering"). */
    expect(asked).toEqual([66 * (70 * 4 + 1)])
  })

  it('refuses at upload a PNG whose pixel data does not decode', () => {
    const good = png(70, 66)
    /* Same header, the IDAT body replaced by bytes that are not zlib. */
    const broken = new Uint8Array(good)
    const idat = new TextDecoder('latin1').decode(broken).indexOf('IDAT')
    for (let at = idat + 4; at < idat + 24; at += 1) broken[at] = 0x55
    expect(inspectLogo(broken, zlib)).toEqual({ ok: false, reason: 'unreadable' })
    expect(inspectLogo(good, zlib)).toEqual({ ok: true, type: 'image/png', width: 70, height: 66 })
  })
})
