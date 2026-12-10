/**
 * Node's zlib for the brokerage logo (core logo.ts takes it as a parameter,
 * so core loads no zlib). Inflation stops at the length the PNG header
 * promises (`maxOutputLength`, ZlibOptions.maxOutputLength in @types/node zlib.d.ts; Node throws a
 * RangeError past it), so a small file that inflates to gigabytes is refused
 * instead of filling memory. Level 9 and the same input give the same bytes.
 */
import { deflateSync, inflateSync } from 'node:zlib'

export const LOGO_ZLIB = {
  inflate: (bytes: Uint8Array, maxOutputLength: number) => new Uint8Array(inflateSync(bytes, { maxOutputLength: Math.max(1, maxOutputLength) })),
  deflate: (bytes: Uint8Array) => new Uint8Array(deflateSync(bytes, { level: 9 })),
}
