import { describe, expect, it } from 'vitest'
import { CanonicalJsonError, canonicalJson, hashCanonical, isSha256Hex, sha256Hex } from './hash'

describe('canonicalJson', () => {
  it('sorts keys at every depth and writes no whitespace', () => {
    expect(canonicalJson({ b: 1, a: { d: [3, { z: 1, y: 2 }], c: 'x' } })).toBe(
      '{"a":{"c":"x","d":[3,{"y":2,"z":1}]},"b":1}',
    )
  })

  it('gives the same text whatever the insertion order', () => {
    expect(canonicalJson({ a: 1, b: 2 })).toBe(canonicalJson({ b: 2, a: 1 }))
  })

  it('leaves out undefined properties', () => {
    expect(canonicalJson({ a: undefined, b: null })).toBe('{"b":null}')
  })

  it('refuses undefined in an array or at the top', () => {
    expect(() => canonicalJson([1, undefined])).toThrow(CanonicalJsonError)
    expect(() => canonicalJson(undefined)).toThrow(CanonicalJsonError)
  })

  it('writes numbers in a stable form', () => {
    expect(canonicalJson([1.0, -0, 1e21, 0.1, 100])).toBe('[1,0,1e+21,0.1,100]')
    expect(() => canonicalJson(Number.NaN)).toThrow(CanonicalJsonError)
    expect(() => canonicalJson({ a: Number.POSITIVE_INFINITY })).toThrow(/\$\.a/)
  })

  it('writes dates as ISO strings and refuses other objects', () => {
    expect(canonicalJson(new Date('2026-12-08T10:00:00Z'))).toBe('"2026-12-08T10:00:00.000Z"')
    expect(() => canonicalJson(new Map())).toThrow(CanonicalJsonError)
    expect(() => canonicalJson(10n)).toThrow(CanonicalJsonError)
    expect(() => canonicalJson(new Uint8Array(2))).toThrow(CanonicalJsonError)
  })

  it('escapes strings as JSON does', () => {
    expect(canonicalJson('a"b\n')).toBe('"a\\"b\\n"')
  })
})

describe('sha256Hex', () => {
  it('matches the known digest of the empty string and of abc', () => {
    expect(sha256Hex('')).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855')
    expect(sha256Hex('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad')
  })

  it('hashes bytes and text the same way', () => {
    expect(sha256Hex(new TextEncoder().encode('abc'))).toBe(sha256Hex('abc'))
  })

  it('hashes canonical values independent of key order', () => {
    expect(hashCanonical({ a: 1, b: [2] })).toBe(hashCanonical({ b: [2], a: 1 }))
    expect(isSha256Hex(hashCanonical({}))).toBe(true)
    expect(isSha256Hex('abc')).toBe(false)
  })
})
