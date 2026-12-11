/**
 * Which client address a public door counts by (address pass, 11 December
 * 2026). Used by every door in context.ts: the party link (getLinkContext,
 * openLinkPage), the public file check, the walkthrough forms and the
 * invitation page.
 *
 * A request header is only as true as whatever wrote it last. Where no proxy
 * in front of the app overwrites a header, the caller writes it, and a caller
 * who writes a new address on every try is a new client on every try. Which
 * header the host's proxy sets, and whether it overwrites or appends, depends
 * on the host, which is not chosen (question 138). So nothing here assumes a
 * host. The trusted source is configuration the owner sets for the host they
 * choose (question 296):
 *
 *   IDENTLAYER_CLIENT_IP_HEADER   one header name, such as `x-real-ip`, that
 *                                 the host's proxy sets on every request and
 *                                 a caller cannot get past it.
 *   IDENTLAYER_CLIENT_IP_HOP      `only` (the default): the header must hold
 *                                 one value; a list is not used. `last`: the
 *                                 last entry of a comma-separated list, for a
 *                                 proxy that appends the address it was
 *                                 reached from.
 *
 * With no header set (the default), no address is read at all and there is
 * no per-address limit: every door counts only its limits that need no
 * address, which a caller cannot get around by writing headers (for
 * everyone together; for the party link per link and per organisation, with
 * only tokens that match no link counted for everyone: doors pass,
 * openPartyLink). A per-address count
 * keyed on a header the caller writes would be dodged by changing it on each
 * try, and a count with one shared key for everyone would let one caller
 * shut a door for every other one at the lower per-address number.
 *
 * Next 16 gives a page or server action the request's headers only
 * (`headers()` in next/headers); `NextRequest` has no `ip` field
 * (node_modules/next/dist/server/web/spec-extension/request.d.ts). Next's own
 * server fills `x-forwarded-for` with the socket's address only when the
 * request has none (`req.headers['x-forwarded-for'] ??= ...socket.remoteAddress`,
 * node_modules/next/dist/server/base-server.js), so a caller's own value wins
 * and that header cannot stand in for the socket address either.
 *
 * Both settings are checked when a server starts, in every mode since the
 * doors pass (checkStartupEnv in env.ts; a production server also checks
 * IDENTLAYER_BASE_URL there).
 */

import { isIPv4, isIPv6 } from 'node:net'

export const CLIENT_IP_HEADER_SETTING = 'IDENTLAYER_CLIENT_IP_HEADER'
export const CLIENT_IP_HOP_SETTING = 'IDENTLAYER_CLIENT_IP_HOP'

export type ClientAddressSource = { kind: 'none' } | { kind: 'header'; header: string; hop: 'only' | 'last' }

/** The default: no address is read, so only the limits for everyone together count. */
export const NO_CLIENT_ADDRESS: ClientAddressSource = { kind: 'none' }

/** A field name is a token (RFC 9110 section 5.1, "field-name = token"; section 5.6.2, "tchar"). */
const FIELD_NAME = /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/

/**
 * The key one client is counted under (address review, 11 December 2026),
 * or null when the value is not an IP address (node:net isIPv4, isIPv6).
 *
 *  - A port is dropped ("198.51.100.7:51234", "[2001:db8::1]:443"): a new
 *    connection from the same address is the same client.
 *  - An IPv6 zone ("%eth0") and brackets are dropped, and the address is
 *    read in full, so one address in another case or spelling is one key.
 *  - An IPv4 address written as IPv6 ("::ffff:198.51.100.7") is the IPv4
 *    address.
 *  - Any other IPv6 address is counted by its first 64 bits: one connection
 *    is usually handed a whole /64 (RFC 7934 section 6 recommends giving a
 *    host a prefix of its own; a /64 is the usual subnet size, RFC 4291
 *    section 2.5.1 interface identifiers are 64 bits), so a caller could
 *    otherwise write a new address on every try from one line. This is our
 *    choice, not a rule (question 155).
 */
function addressKey(value: string): string | null {
  if (value.length === 0 || value.length > 100) return null
  let address = value
  const bracketed = /^\[([^\]]+)\](?::(\d{1,5}))?$/.exec(address)
  const v4WithPort = /^(\d{1,3}(?:\.\d{1,3}){3}):(\d{1,5})$/.exec(address)
  const port = bracketed?.[2] ?? v4WithPort?.[2]
  if (port !== undefined && Number(port) > 65_535) return null
  if (bracketed !== null) address = bracketed[1]!
  else if (v4WithPort !== null) address = v4WithPort[1]!
  if (isIPv4(address)) return address
  address = address.replace(/%[^%]*$/, '')
  if (!isIPv6(address)) return null
  const groups = ipv6Groups(address)
  if (groups === null) return null
  if (groups.slice(0, 5).every((group) => group === 0) && groups[5] === 0xffff) {
    return [groups[6]! >> 8, groups[6]! & 0xff, groups[7]! >> 8, groups[7]! & 0xff].join('.')
  }
  return `${groups
    .slice(0, 4)
    .map((group) => group.toString(16))
    .join(':')}::/64`
}

/** The eight 16-bit groups of an address isIPv6 accepted, with "::" filled in and a trailing IPv4 part read as two groups. */
function ipv6Groups(address: string): number[] | null {
  const halves = address.toLowerCase().split('::')
  const parse = (part: string): number[] =>
    part === ''
      ? []
      : part.split(':').flatMap((group) => {
          if (!group.includes('.')) return [parseInt(group, 16)]
          const [a = 0, b = 0, c = 0, d = 0] = group.split('.').map(Number)
          return [(a << 8) | b, (c << 8) | d]
        })
  const head = parse(halves[0]!)
  const tail = halves.length > 1 ? parse(halves[1]!) : []
  const groups = halves.length > 1 ? [...head, ...Array<number>(8 - head.length - tail.length).fill(0), ...tail] : head
  return groups.length === 8 && groups.every((group) => Number.isInteger(group) && group >= 0 && group <= 0xffff) ? groups : null
}

export class ClientAddressSettingError extends Error {
  constructor(problems: readonly string[]) {
    super(problems.join(' '))
    this.name = 'ClientAddressSettingError'
  }
}

function setting(env: NodeJS.ProcessEnv, name: string): string | null {
  const value = env[name]
  return value !== undefined && value.trim().length > 0 ? value.trim() : null
}

/** What is wrong with the two settings, in words that name the setting. An empty list means none. */
export function clientAddressSettingProblems(env: NodeJS.ProcessEnv = process.env): string[] {
  const header = setting(env, CLIENT_IP_HEADER_SETTING)
  const hop = setting(env, CLIENT_IP_HOP_SETTING)
  const problems: string[] = []
  if (header !== null && !FIELD_NAME.test(header)) {
    problems.push(`${CLIENT_IP_HEADER_SETTING} is not a header name. Set it to the one header the host's proxy sets on every request, such as x-real-ip, or leave it unset to count no per-address limit.`)
  }
  if (hop !== null && hop !== 'only' && hop !== 'last') {
    problems.push(`${CLIENT_IP_HOP_SETTING} must be only or last.`)
  }
  if (hop !== null && header === null) {
    problems.push(`${CLIENT_IP_HOP_SETTING} is set without ${CLIENT_IP_HEADER_SETTING}. Set both, or neither.`)
  }
  return problems
}

/** The configured source. Throws ClientAddressSettingError on a setting that cannot be used, as baseUrl() does. */
export function clientAddressSource(env: NodeJS.ProcessEnv = process.env): ClientAddressSource {
  const problems = clientAddressSettingProblems(env)
  if (problems.length > 0) throw new ClientAddressSettingError(problems)
  const header = setting(env, CLIENT_IP_HEADER_SETTING)
  if (header === null) return NO_CLIENT_ADDRESS
  return { kind: 'header', header: header.toLowerCase(), hop: setting(env, CLIENT_IP_HOP_SETTING) === 'last' ? 'last' : 'only' }
}

/**
 * The address a door's per-address limit counts by, or null when there is
 * none to trust: the source is `none`, the header is missing or empty, it
 * holds a list under `only`, or the value is not an IP address. An address
 * is read as addressKey says (one key per client). With null the door
 * counts only its limit for everyone together.
 */
export function clientAddressFrom(headers: { get(name: string): string | null }, source: ClientAddressSource): string | null {
  if (source.kind === 'none') return null
  const raw = headers.get(source.header)
  if (raw === null) return null
  const entries = raw.split(',').map((entry) => entry.trim())
  if (source.hop === 'only' && entries.length !== 1) return null
  return addressKey(entries[entries.length - 1] ?? '')
}
