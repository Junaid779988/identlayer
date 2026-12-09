/**
 * A small ZIP writer and reader for inspection packs.
 *
 * Why not a library: an export must come out byte for byte the same from the
 * same entries, so that a pack downloaded again months later has the same
 * hash as the one handed to the inspector. This writer stores every entry
 * without compression (method 0), sorts entries by path, writes one fixed
 * modification time given by the caller, and adds no extra fields, comments
 * or random values. The same entries and time always give the same bytes.
 *
 * The reader accepts only what the writer produces: stored entries, no
 * encryption, no ZIP64, no duplicate or unsafe paths. It checks each entry's
 * CRC-32 and that the local header agrees with the central directory, and
 * refuses anything else with a ZipError. It is for checking a pack, not for
 * opening arbitrary archives.
 *
 * Format: PKWARE APPNOTE.TXT, sections 4.3.7 (local file header), 4.3.12
 * (central directory header) and 4.3.16 (end of central directory record).
 */

export interface ZipEntry {
  /** Relative path with forward slashes, for example `deals/demo-00012/deal.json`. */
  path: string
  bytes: Uint8Array
}

export class ZipError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ZipError'
  }
}

/* CRC-32 (IEEE 802.3, reflected, polynomial 0xEDB88320). */

const CRC_TABLE: Uint32Array = (() => {
  const table = new Uint32Array(256)
  for (let n = 0; n < 256; n += 1) {
    let c = n
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    table[n] = c >>> 0
  }
  return table
})()

export function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff
  for (let index = 0; index < bytes.length; index += 1) {
    crc = (CRC_TABLE[(crc ^ (bytes[index] ?? 0)) & 0xff] ?? 0) ^ (crc >>> 8)
  }
  return (crc ^ 0xffffffff) >>> 0
}

/* Time ---------------------------------------------------------------------- */

/** MS-DOS date and time of an ISO instant, read in UTC. ZIP cannot hold years before 1980 or after 2107. */
export function dosDateTime(iso: string): { date: number; time: number } {
  const value = new Date(iso)
  if (Number.isNaN(value.getTime())) throw new ZipError('The modification time is not a date')
  const year = value.getUTCFullYear()
  if (year < 1980 || year > 2107) throw new ZipError('The modification time is outside what ZIP can hold')
  const date = ((year - 1980) << 9) | ((value.getUTCMonth() + 1) << 5) | value.getUTCDate()
  const time = (value.getUTCHours() << 11) | (value.getUTCMinutes() << 5) | Math.floor(value.getUTCSeconds() / 2)
  return { date, time }
}

/* Paths --------------------------------------------------------------------- */

const UNSAFE_PATH = /[\u0000-\u001f\u007f\\]/

function checkPath(path: string): void {
  if (typeof path !== 'string' || path.length === 0 || path.length > 1024) throw new ZipError('An entry has no usable path')
  if (UNSAFE_PATH.test(path) || path.startsWith('/') || /^[A-Za-z]:/.test(path)) throw new ZipError(`Entry path "${path}" is not allowed`)
  if (path.split('/').some((part) => part === '' || part === '.' || part === '..')) throw new ZipError(`Entry path "${path}" is not allowed`)
}

/* Writing ------------------------------------------------------------------- */

const LOCAL_SIGNATURE = 0x04034b50
const CENTRAL_SIGNATURE = 0x02014b50
const END_SIGNATURE = 0x06054b50
const VERSION = 20
/** General purpose flag bit 11: the file name is UTF-8. */
const UTF8_FLAG = 0x0800
const STORED = 0
const MAX_ENTRIES = 0xffff
const MAX_SIZE = 0xfffffffe

class Writer {
  private chunks: Uint8Array[] = []
  length = 0
  u16(value: number): void {
    this.push(new Uint8Array([value & 0xff, (value >>> 8) & 0xff]))
  }
  u32(value: number): void {
    this.push(new Uint8Array([value & 0xff, (value >>> 8) & 0xff, (value >>> 16) & 0xff, (value >>> 24) & 0xff]))
  }
  push(bytes: Uint8Array): void {
    this.chunks.push(bytes)
    this.length += bytes.length
  }
  bytes(): Uint8Array {
    const out = new Uint8Array(this.length)
    let offset = 0
    for (const chunk of this.chunks) {
      out.set(chunk, offset)
      offset += chunk.length
    }
    return out
  }
}

/**
 * The archive for these entries, sorted by path, every entry stored with the
 * one modification time `modifiedAt` (ISO 8601). Deterministic.
 */
export function writeZip(entries: readonly ZipEntry[], modifiedAt: string): Uint8Array {
  if (entries.length === 0) throw new ZipError('An archive needs at least one entry')
  if (entries.length > MAX_ENTRIES) throw new ZipError('Too many entries for one archive')
  const { date, time } = dosDateTime(modifiedAt)
  const sorted = [...entries].sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0))
  const seen = new Set<string>()
  const encoder = new TextEncoder()
  const out = new Writer()
  const central: Array<{ name: Uint8Array; crc: number; size: number; offset: number }> = []
  for (const entry of sorted) {
    checkPath(entry.path)
    const key = entry.path.toLowerCase()
    if (seen.has(key)) throw new ZipError(`Entry "${entry.path}" is listed twice`)
    seen.add(key)
    if (entry.bytes.length > MAX_SIZE) throw new ZipError(`Entry "${entry.path}" is too large`)
    const name = encoder.encode(entry.path.normalize('NFC'))
    const crc = crc32(entry.bytes)
    const offset = out.length
    out.u32(LOCAL_SIGNATURE)
    out.u16(VERSION)
    out.u16(UTF8_FLAG)
    out.u16(STORED)
    out.u16(time)
    out.u16(date)
    out.u32(crc)
    out.u32(entry.bytes.length)
    out.u32(entry.bytes.length)
    out.u16(name.length)
    out.u16(0)
    out.push(name)
    out.push(entry.bytes)
    central.push({ name, crc, size: entry.bytes.length, offset })
  }
  const centralStart = out.length
  for (const item of central) {
    out.u32(CENTRAL_SIGNATURE)
    out.u16(VERSION)
    out.u16(VERSION)
    out.u16(UTF8_FLAG)
    out.u16(STORED)
    out.u16(time)
    out.u16(date)
    out.u32(item.crc)
    out.u32(item.size)
    out.u32(item.size)
    out.u16(item.name.length)
    out.u16(0)
    out.u16(0)
    out.u16(0)
    out.u16(0)
    out.u32(0)
    out.u32(item.offset)
    out.push(item.name)
  }
  const centralSize = out.length - centralStart
  out.u32(END_SIGNATURE)
  out.u16(0)
  out.u16(0)
  out.u16(central.length)
  out.u16(central.length)
  out.u32(centralSize)
  out.u32(centralStart)
  out.u16(0)
  return out.bytes()
}

/* Reading ------------------------------------------------------------------- */

function u16(bytes: Uint8Array, at: number): number {
  if (at + 2 > bytes.length) throw new ZipError('The archive ends early')
  return (bytes[at] ?? 0) | ((bytes[at + 1] ?? 0) << 8)
}

function u32(bytes: Uint8Array, at: number): number {
  if (at + 4 > bytes.length) throw new ZipError('The archive ends early')
  return ((bytes[at] ?? 0) | ((bytes[at + 1] ?? 0) << 8) | ((bytes[at + 2] ?? 0) << 16) | ((bytes[at + 3] ?? 0) << 24)) >>> 0
}

function sameBytes(bytes: Uint8Array, a: number, b: number, length: number): boolean {
  if (a + length > bytes.length || b + length > bytes.length) return false
  for (let index = 0; index < length; index += 1) if (bytes[a + index] !== bytes[b + index]) return false
  return true
}

/** Every entry of an archive this module wrote, in the archive's order. Throws ZipError on anything else or on any damage. */
export function readZip(bytes: Uint8Array): ZipEntry[] {
  if (!(bytes instanceof Uint8Array) || bytes.length < 22) throw new ZipError('This is not a ZIP archive')
  /* The writer adds no comment, so the end record is the last 22 bytes. */
  const end = bytes.length - 22
  if (u32(bytes, end) !== END_SIGNATURE) throw new ZipError('This is not an archive written by identlayer')
  if (u16(bytes, end + 4) !== 0 || u16(bytes, end + 6) !== 0) throw new ZipError('Archives on more than one disk are not supported')
  const count = u16(bytes, end + 8)
  if (u16(bytes, end + 10) !== count) throw new ZipError('The archive does not add up')
  const centralSize = u32(bytes, end + 12)
  const centralStart = u32(bytes, end + 16)
  if (u16(bytes, end + 20) !== 0) throw new ZipError('This is not an archive written by identlayer')
  if (centralStart + centralSize !== end) throw new ZipError('The archive does not add up')

  const decoder = new TextDecoder('utf-8', { fatal: true })
  const entries: ZipEntry[] = []
  const seen = new Set<string>()
  let at = centralStart
  let expectedOffset = 0
  for (let index = 0; index < count; index += 1) {
    if (u32(bytes, at) !== CENTRAL_SIGNATURE) throw new ZipError('The archive directory is damaged')
    const flags = u16(bytes, at + 8)
    const method = u16(bytes, at + 10)
    const crc = u32(bytes, at + 16)
    const compressed = u32(bytes, at + 20)
    const size = u32(bytes, at + 24)
    const nameLength = u16(bytes, at + 28)
    const extraLength = u16(bytes, at + 30)
    const commentLength = u16(bytes, at + 32)
    const offset = u32(bytes, at + 42)
    if (method !== STORED || compressed !== size) throw new ZipError('Only stored entries are supported')
    if ((flags & 0x0001) !== 0) throw new ZipError('Encrypted entries are not supported')
    if (extraLength !== 0 || commentLength !== 0) throw new ZipError('This is not an archive written by identlayer')
    let path: string
    try {
      path = decoder.decode(bytes.subarray(at + 46, at + 46 + nameLength))
    } catch {
      throw new ZipError('An entry name is not readable')
    }
    checkPath(path)
    if (seen.has(path.toLowerCase())) throw new ZipError(`Entry "${path}" is in the archive twice`)
    seen.add(path.toLowerCase())
    at += 46 + nameLength

    /* The local header must say the same as the directory, and entries must follow one another with nothing between. */
    if (offset !== expectedOffset) throw new ZipError(`Entry "${path}" is not where the directory says`)
    if (u32(bytes, offset) !== LOCAL_SIGNATURE) throw new ZipError(`Entry "${path}" is damaged`)
    const localNameLength = u16(bytes, offset + 26)
    if (
      u16(bytes, offset + 6) !== flags ||
      u16(bytes, offset + 8) !== method ||
      u32(bytes, offset + 14) !== crc ||
      u32(bytes, offset + 18) !== compressed ||
      u32(bytes, offset + 22) !== size ||
      localNameLength !== nameLength ||
      u16(bytes, offset + 28) !== 0 ||
      !sameBytes(bytes, offset + 30, at - nameLength, nameLength)
    ) {
      throw new ZipError(`Entry "${path}" does not agree with the directory`)
    }
    const dataStart = offset + 30 + nameLength
    const dataEnd = dataStart + size
    if (dataEnd > centralStart) throw new ZipError(`Entry "${path}" runs past its end`)
    const data = bytes.slice(dataStart, dataEnd)
    if (crc32(data) !== crc) throw new ZipError(`Entry "${path}" is damaged: its checksum does not match`)
    entries.push({ path, bytes: data })
    expectedOffset = dataEnd
  }
  if (at !== end || expectedOffset !== centralStart) throw new ZipError('The archive does not add up')
  return entries
}

/** True when the bytes start the way a ZIP archive does. */
export function looksLikeZip(bytes: Uint8Array): boolean {
  return bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04
}
