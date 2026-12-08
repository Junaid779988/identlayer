/**
 * Canonical JSON and SHA-256.
 *
 * Every hash the platform stores (event chain, manifests, list versions,
 * provider results) is taken over the canonical form below, so the same value
 * always produces the same bytes on any machine.
 *
 * Canonical form:
 *  1. Output is UTF-8 text with no whitespace between tokens.
 *  2. Object keys are sorted by UTF-16 code unit order (the default order of
 *     Array.prototype.sort on strings) and written once each.
 *  3. A property whose value is `undefined` is left out. `undefined` anywhere
 *     else (array item, top level) is an error, because dropping it would
 *     shift positions silently.
 *  4. Numbers must be finite. They are written in the shortest form that
 *     round-trips (the ECMAScript Number to String rule, as JSON.stringify
 *     does). Negative zero is written as `0`. NaN and Infinity are errors.
 *  5. Strings and object keys are brought to Unicode NFC and then written
 *     with JSON.stringify escaping, so the same text typed as one precomposed
 *     letter or as a letter plus a combining mark hashes the same. Two keys of
 *     one object that become equal under NFC are an error.
 *  6. `null`, `true` and `false` are written as is.
 *  7. A Date is written as its ISO 8601 UTC string. An invalid Date is an error.
 *  8. Arrays keep their order. An array with a hole (a sparse array) is an error.
 *  9. bigint, function, symbol, Map, Set, typed arrays and class instances
 *     other than Date are errors. Convert them before hashing.
 * 10. An object with symbol keys, a value that contains itself, and nesting
 *     deeper than MAX_CANONICAL_DEPTH are errors.
 */
import { createHash } from 'node:crypto'

export class CanonicalJsonError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'CanonicalJsonError'
  }
}

/** Deepest nesting canonicalJson accepts. Real records are a handful of levels deep. */
export const MAX_CANONICAL_DEPTH = 64

function write(value: unknown, path: string, ancestors: object[]): string {
  if (value === null) return 'null'
  switch (typeof value) {
    case 'boolean':
      return value ? 'true' : 'false'
    case 'number':
      if (!Number.isFinite(value)) {
        throw new CanonicalJsonError(`Number at ${path} is not finite`)
      }
      return Object.is(value, -0) ? '0' : JSON.stringify(value)
    case 'string':
      return JSON.stringify(value.normalize('NFC'))
    case 'undefined':
      throw new CanonicalJsonError(`Undefined at ${path} cannot be written`)
    case 'object':
      break
    default:
      throw new CanonicalJsonError(`Value of type ${typeof value} at ${path} cannot be written`)
  }
  if (ancestors.includes(value)) throw new CanonicalJsonError(`Value at ${path} contains itself`)
  if (ancestors.length >= MAX_CANONICAL_DEPTH) throw new CanonicalJsonError(`Value at ${path} is nested too deeply`)
  const inside = [...ancestors, value]
  if (Array.isArray(value)) {
    const items: string[] = []
    for (let index = 0; index < value.length; index += 1) {
      /* map() and join() skip holes, which would write "[1,,2]". */
      if (!(index in value)) throw new CanonicalJsonError(`Array at ${path} has a hole at index ${index}`)
      items.push(write(value[index], `${path}[${index}]`, inside))
    }
    return `[${items.join(',')}]`
  }
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) {
      throw new CanonicalJsonError(`Invalid date at ${path}`)
    }
    return JSON.stringify(value.toISOString())
  }
  const proto: unknown = Object.getPrototypeOf(value)
  if (proto !== Object.prototype && proto !== null) {
    throw new CanonicalJsonError(`Only plain objects can be written, found another kind at ${path}`)
  }
  if (Object.getOwnPropertySymbols(value).length > 0) {
    throw new CanonicalJsonError(`Object at ${path} has a symbol key`)
  }
  const record = value as Record<string, unknown>
  const byKey = new Map<string, string>()
  for (const rawKey of Object.keys(record)) {
    const item = record[rawKey]
    if (item === undefined) continue
    const key = rawKey.normalize('NFC')
    if (byKey.has(key)) throw new CanonicalJsonError(`Object at ${path} has the key ${JSON.stringify(key)} twice after normalisation`)
    byKey.set(key, write(item, `${path}.${key}`, inside))
  }
  const parts = [...byKey.keys()].sort().map((key) => `${JSON.stringify(key)}:${byKey.get(key) ?? ''}`)
  return `{${parts.join(',')}}`
}

/** Write a value in the canonical form described at the top of this file. */
export function canonicalJson(value: unknown): string {
  return write(value, '$', [])
}

/** SHA-256 of a string (as UTF-8) or of raw bytes, as lowercase hex. */
export function sha256Hex(input: string | Uint8Array): string {
  const hash = createHash('sha256')
  if (typeof input === 'string') hash.update(input, 'utf8')
  else hash.update(input)
  return hash.digest('hex')
}

/** SHA-256 over the canonical form of a value. */
export function hashCanonical(value: unknown): string {
  return sha256Hex(canonicalJson(value))
}

const HEX_64 = /^[0-9a-f]{64}$/

/** True when the text looks like a lowercase SHA-256 hex digest. */
export function isSha256Hex(text: string): boolean {
  return HEX_64.test(text)
}
