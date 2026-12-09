import { describe, expect, it } from 'vitest'
import { crc32, dosDateTime, looksLikeZip, readZip, writeZip, ZipError } from './inspection-zip'

const text = (value: string): Uint8Array => new TextEncoder().encode(value)
const AT = '2026-12-09T06:00:00.000Z'

describe('crc32', () => {
  it('gives the standard check value', () => {
    expect(crc32(text('123456789'))).toBe(0xcbf43926)
    expect(crc32(new Uint8Array())).toBe(0)
  })
})

describe('dosDateTime', () => {
  it('reads the instant in UTC, to two seconds', () => {
    const { date, time } = dosDateTime('2026-12-09T06:07:09.000Z')
    expect(date >> 9).toBe(46)
    expect((date >> 5) & 0x0f).toBe(12)
    expect(date & 0x1f).toBe(9)
    expect(time >> 11).toBe(6)
    expect((time >> 5) & 0x3f).toBe(7)
    expect(time & 0x1f).toBe(4)
  })
  it('refuses what ZIP cannot hold', () => {
    expect(() => dosDateTime('1970-01-01T00:00:00.000Z')).toThrow(ZipError)
    expect(() => dosDateTime('not a date')).toThrow(ZipError)
  })
})

describe('writeZip and readZip', () => {
  const entries = [
    { path: 'b/two.json', bytes: text('{"two":2}\n') },
    { path: 'a.txt', bytes: text('one') },
    { path: 'empty.txt', bytes: new Uint8Array() },
  ]

  it('round-trips, sorted by path', () => {
    const zip = writeZip(entries, AT)
    expect(looksLikeZip(zip)).toBe(true)
    const read = readZip(zip)
    expect(read.map((entry) => entry.path)).toEqual(['a.txt', 'b/two.json', 'empty.txt'])
    expect(new TextDecoder().decode(read[1]?.bytes)).toBe('{"two":2}\n')
  })

  it('gives the same bytes for the same entries and time, whatever the order given', () => {
    const one = writeZip(entries, AT)
    const two = writeZip([...entries].reverse(), AT)
    expect(Buffer.from(one).equals(Buffer.from(two))).toBe(true)
    expect(Buffer.from(writeZip(entries, '2026-12-10T06:00:00.000Z')).equals(Buffer.from(one))).toBe(false)
  })

  it('refuses unsafe, duplicate and empty input', () => {
    expect(() => writeZip([], AT)).toThrow(ZipError)
    expect(() => writeZip([{ path: '../up.txt', bytes: text('x') }], AT)).toThrow(ZipError)
    expect(() => writeZip([{ path: '/abs.txt', bytes: text('x') }], AT)).toThrow(ZipError)
    expect(() => writeZip([{ path: 'a\\b.txt', bytes: text('x') }], AT)).toThrow(ZipError)
    expect(() => writeZip([{ path: 'A.txt', bytes: text('x') }, { path: 'a.txt', bytes: text('y') }], AT)).toThrow(ZipError)
  })

  it('refuses a damaged archive: a changed byte fails its checksum', () => {
    const zip = writeZip(entries, AT)
    const changed = new Uint8Array(zip)
    /* The first entry's data starts after its 30-byte header and its 5-byte name. */
    changed[30 + 'a.txt'.length] = 'O'.charCodeAt(0)
    expect(() => readZip(changed)).toThrow(/checksum/)
  })

  it('refuses what is not an identlayer archive', () => {
    expect(() => readZip(text('not a zip at all, not even close'))).toThrow(ZipError)
    const zip = writeZip(entries, AT)
    expect(() => readZip(zip.slice(0, zip.length - 1))).toThrow(ZipError)
    const withComment = new Uint8Array(zip.length + 2)
    withComment.set(zip)
    expect(() => readZip(withComment)).toThrow(ZipError)
  })
})
