/**
 * The record's fingerprints, worked out and never typed
 * (docs/site/v2/DIRECTION.md, section 13).
 *
 * Each entry's fingerprint is SHA-256 over the previous entry's fingerprint, a
 * newline, and then the entry's time, who and what, joined by newlines. The
 * first entry follows 64 zeros. Web Crypto exists in Node and in the browser,
 * so the server works out the first paint and the browser works out the same
 * values again when a visitor changes a row.
 */
export type Entry = { readonly time: string; readonly who: string; readonly what: string }
export type Link = { prev: string; hash: string }

export const GENESIS = '0'.repeat(64)

function hex(buffer: ArrayBuffer): string {
  return Array.from(new Uint8Array(buffer), (byte) => byte.toString(16).padStart(2, '0')).join('')
}

export async function sha256(text: string): Promise<string> {
  return hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))
}

/** One link per entry, in order. The last hash is the fingerprint of the whole file. */
export async function chain(entries: readonly Entry[]): Promise<Link[]> {
  const links: Link[] = []
  let prev = GENESIS
  for (const entry of entries) {
    const hash = await sha256(`${prev}\n${entry.time}\n${entry.who}\n${entry.what}`)
    links.push({ prev, hash })
    prev = hash
  }
  return links
}

export type Check = 'matches' | 'changed' | 'unproven'

/**
 * Compares the links worked out now with the links written at the time. The
 * first row that differs is "changed"; every row after it can no longer be
 * proven, because its "previous" no longer points at anything that checks.
 */
export function compare(written: readonly Link[], now: readonly Link[]): Check[] {
  let broken = false
  return written.map((link, index) => {
    if (broken) return 'unproven'
    if (now[index]?.hash !== link.hash) {
      broken = true
      return 'changed'
    }
    return 'matches'
  })
}

/** "24b64f95 7a9d3106 ...": a fingerprint in groups of eight. */
export function groups(hash: string, count = hash.length / 8): string {
  return (hash.match(/.{8}/g) ?? []).slice(0, count).join(' ')
}
