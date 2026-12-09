/**
 * Delivering webhooks: which addresses may receive them, when a failed
 * delivery is tried again, and what counts as delivered. The retry times,
 * the number of attempts and the timeout are our own numbers, not a rule.
 */

/** Seconds to wait before each retry after a failed attempt. Six attempts in all, over about eight and a half hours. */
export const WEBHOOK_RETRY_DELAYS_SECONDS = [60, 300, 1800, 7200, 21600] as const
export const WEBHOOK_MAX_ATTEMPTS = WEBHOOK_RETRY_DELAYS_SECONDS.length + 1
export const WEBHOOK_TIMEOUT_MS = 5000
/** Longest address an endpoint may have. */
export const WEBHOOK_URL_MAX_LENGTH = 2048

export type DeliveryState = 'pending' | 'delivered' | 'retrying' | 'failed'

export interface DeliveryAttempt {
  at: string
  /** The receiver's HTTP status, or null when no answer came. */
  responseStatus: number | null
  /** Why it failed when there was no answer. Never the receiver's body. */
  error: 'timeout' | 'network' | null
  durationMs: number
  /** True for an attempt someone asked for by hand. */
  manual: boolean
}

/** A 2xx answer is delivered. Anything else, or no answer, is a failure. */
export function attemptSucceeded(attempt: Pick<DeliveryAttempt, 'responseStatus'>): boolean {
  return attempt.responseStatus !== null && attempt.responseStatus >= 200 && attempt.responseStatus < 300
}

/**
 * The state after an attempt, and when to try next. Automatic attempts count
 * toward the limit; a manual redelivery does not reschedule anything after it
 * fails, so a person can try again without the schedule running on.
 */
export function afterAttempt(attempts: readonly DeliveryAttempt[], now: Date): { state: DeliveryState; nextAttemptAt: string | null } {
  const last = attempts[attempts.length - 1]
  if (last === undefined) return { state: 'pending', nextAttemptAt: now.toISOString() }
  if (attemptSucceeded(last)) return { state: 'delivered', nextAttemptAt: null }
  const automatic = attempts.filter((attempt) => !attempt.manual).length
  if (last.manual || automatic >= WEBHOOK_MAX_ATTEMPTS) return { state: 'failed', nextAttemptAt: null }
  const delay = WEBHOOK_RETRY_DELAYS_SECONDS[automatic - 1] ?? WEBHOOK_RETRY_DELAYS_SECONDS[WEBHOOK_RETRY_DELAYS_SECONDS.length - 1] ?? 60
  return { state: 'retrying', nextAttemptAt: new Date(now.getTime() + delay * 1000).toISOString() }
}

export function deliveryIsDue(delivery: { state: DeliveryState; nextAttemptAt: string | null }, now: Date): boolean {
  if (delivery.state !== 'pending' && delivery.state !== 'retrying') return false
  return delivery.nextAttemptAt !== null && Date.parse(delivery.nextAttemptAt) <= now.getTime()
}

export type WebhookUrlProblem = 'invalid' | 'not_https' | 'private_address' | 'credentials' | 'too_long'

/**
 * IPv4 ranges that are not public unicast: this host, private networks,
 * shared address space, link local (cloud metadata), benchmarking, protocol
 * assignments, documentation, multicast, reserved and broadcast.
 */
const NON_PUBLIC_V4: readonly (readonly [number, number])[] = [
  [0x00000000, 8], // 0.0.0.0/8
  [0x0a000000, 8], // 10.0.0.0/8
  [0x64400000, 10], // 100.64.0.0/10
  [0x7f000000, 8], // 127.0.0.0/8
  [0xa9fe0000, 16], // 169.254.0.0/16
  [0xac100000, 12], // 172.16.0.0/12
  [0xc0000000, 24], // 192.0.0.0/24
  [0xc0000200, 24], // 192.0.2.0/24
  [0xc0a80000, 16], // 192.168.0.0/16
  [0xc6120000, 15], // 198.18.0.0/15
  [0xc6336400, 24], // 198.51.100.0/24
  [0xcb007100, 24], // 203.0.113.0/24
  [0xe0000000, 3], // 224.0.0.0/4 multicast and 240.0.0.0/4 reserved, with broadcast
]

function v4Number(host: string): number | null {
  const parts = host.split('.')
  if (parts.length !== 4 || !parts.every((part) => /^\d{1,3}$/.test(part) && Number(part) <= 255)) return null
  return parts.reduce((total, part) => total * 256 + Number(part), 0)
}

function v4IsPublic(value: number): boolean {
  return !NON_PUBLIC_V4.some(([base, bits]) => Math.floor(value / 2 ** (32 - bits)) === Math.floor(base / 2 ** (32 - bits)))
}

/** The eight 16-bit groups of an IPv6 address as the URL parser writes it (compressed, lower case, no dotted part). */
function v6Groups(host: string): number[] | null {
  if (!/^[0-9a-f:]+$/.test(host)) return null
  const halves = host.split('::')
  if (halves.length > 2) return null
  const read = (text: string) => (text === '' ? [] : text.split(':').map((group) => parseInt(group, 16)))
  const head = read(halves[0] ?? '')
  const tail = halves.length === 2 ? read(halves[1] ?? '') : []
  const fill = 8 - head.length - tail.length
  if (halves.length === 1 ? head.length !== 8 : fill < 0) return null
  const groups = [...head, ...Array<number>(halves.length === 2 ? fill : 0).fill(0), ...tail]
  return groups.some((group) => !Number.isInteger(group) || group < 0 || group > 0xffff) ? null : groups
}

/**
 * Only global unicast IPv6 (2000::/3) may receive webhooks, and not the
 * ranges inside it that carry an IPv4 address or are for documentation:
 * 6to4 (2002::/16), Teredo (2001::/32) and 2001:db8::/32. Everything else,
 * loopback, unspecified, IPv4 mapped or compatible, NAT64 (64:ff9b::/96),
 * unique local, link local, site local and multicast, is refused.
 */
function v6IsPublic(groups: readonly number[]): boolean {
  const first = groups[0] ?? 0
  const second = groups[1] ?? 0
  if (first < 0x2000 || first > 0x3fff) return false
  if (first === 0x2002) return false
  if (first === 0x2001 && (second === 0 || second === 0x0db8)) return false
  return true
}

function isLocalHost(hostname: string): boolean {
  /* A trailing dot names the same host: `localhost.` is localhost. */
  const host = hostname.replace(/^\[|\]$/g, '').toLowerCase().replace(/\.+$/, '')
  if (host === '' || host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal') || host.endsWith('.home.arpa')) return true
  if (host.includes(':')) {
    const groups = v6Groups(host)
    return groups === null || !v6IsPublic(groups)
  }
  /* The URL parser has already turned 2130706433, 0x7f.1 and the like into dotted form. */
  const v4 = v4Number(host)
  if (v4 !== null) return !v4IsPublic(v4)
  /* A name ending in a number that is not a full address is refused rather than guessed at. */
  return /^[\d.]+$/.test(host)
}

/**
 * Why an address may not receive webhooks, or null when it may. HTTPS only,
 * no user name or password in the address, and no private or local host,
 * unless `allowLocal` (local data mode, for demos and tests). This checks the
 * address as written; a public name that resolves to a private address is a
 * seam noted in docs/API.md.
 */
export function webhookUrlProblem(url: string, options: { allowLocal: boolean }): WebhookUrlProblem | null {
  if (url.length > WEBHOOK_URL_MAX_LENGTH) return 'too_long'
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    return 'invalid'
  }
  if (parsed.username !== '' || parsed.password !== '') return 'credentials'
  const local = isLocalHost(parsed.hostname)
  if (options.allowLocal && local && (parsed.protocol === 'http:' || parsed.protocol === 'https:')) return null
  if (parsed.protocol !== 'https:') return 'not_https'
  if (local) return 'private_address'
  return null
}
