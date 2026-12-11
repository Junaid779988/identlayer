/**
 * The client address a public door counts by (address pass, 11 December
 * 2026; question 296). Nothing a caller writes into a header picks the key
 * under the default, and only the header the owner names is ever read.
 */
import fs from 'node:fs'
import path from 'node:path'
import { createSlidingWindowRateLimiter } from '@identlayer/core'
import { describe, expect, it } from 'vitest'
import {
  CLIENT_IP_HEADER_SETTING,
  CLIENT_IP_HOP_SETTING,
  clientAddressFrom,
  clientAddressSettingProblems,
  clientAddressSource,
  ClientAddressSettingError,
  NO_CLIENT_ADDRESS,
  type ClientAddressSource,
} from './client-address'
import { startupEnvProblems } from './env'
import type { SystemPort } from './system'
import { throughDoor } from './usecases/_door'
import { openPartyLink } from './usecases/openPartyLink'

const env = (values: Record<string, string>): NodeJS.ProcessEnv => ({ NODE_ENV: 'production', ...values }) as NodeJS.ProcessEnv
const request = (values: Record<string, string>) => new Headers(values)

/** A per-address limit of 20 and an everyone limit of 600 a minute, as the party link counts (context.ts). */
function door(clock: { now: number }) {
  return {
    rateLimiter: createSlidingWindowRateLimiter({ limit: 20, windowMs: 60_000, now: () => clock.now }),
    globalRateLimiter: createSlidingWindowRateLimiter({ limit: 600, windowMs: 60_000, now: () => clock.now }),
  }
}

/** Tries through one door with a fresh made-up x-forwarded-for on every try; how many were let through. */
async function rotatedTries(source: ClientAddressSource, tries: number, fixed: Record<string, string> = {}): Promise<number> {
  const clock = { now: Date.UTC(2026, 11, 11, 6) }
  const limits = door(clock)
  let allowed = 0
  for (let n = 0; n < tries; n += 1) {
    const headers = request({ 'x-forwarded-for': `203.0.113.${n % 250}, 198.51.100.${n % 250}`, ...fixed })
    if (await throughDoor({ ...limits, clientKey: clientAddressFrom(headers, source) })) allowed += 1
  }
  return allowed
}

describe('the settings', () => {
  it('reads no address by default', () => {
    expect(clientAddressSource(env({}))).toEqual(NO_CLIENT_ADDRESS)
    expect(clientAddressSource(env({ [CLIENT_IP_HEADER_SETTING]: '  ' }))).toEqual(NO_CLIENT_ADDRESS)
  })

  it('reads one named header, the only value by default or the last hop when asked', () => {
    expect(clientAddressSource(env({ [CLIENT_IP_HEADER_SETTING]: 'X-Real-IP' }))).toEqual({ kind: 'header', header: 'x-real-ip', hop: 'only' })
    expect(clientAddressSource(env({ [CLIENT_IP_HEADER_SETTING]: 'x-forwarded-for', [CLIENT_IP_HOP_SETTING]: 'last' }))).toEqual({ kind: 'header', header: 'x-forwarded-for', hop: 'last' })
  })

  it('refuses a header that is not a header name, a hop that is not only or last, and a hop with no header', () => {
    expect(clientAddressSettingProblems(env({ [CLIENT_IP_HEADER_SETTING]: 'x-real-ip, x-forwarded-for' }))).toHaveLength(1)
    expect(clientAddressSettingProblems(env({ [CLIENT_IP_HEADER_SETTING]: 'x real ip' }))).toHaveLength(1)
    expect(clientAddressSettingProblems(env({ [CLIENT_IP_HEADER_SETTING]: 'x-real-ip', [CLIENT_IP_HOP_SETTING]: 'first' }))).toHaveLength(1)
    expect(clientAddressSettingProblems(env({ [CLIENT_IP_HOP_SETTING]: 'last' }))).toHaveLength(1)
    expect(() => clientAddressSource(env({ [CLIENT_IP_HOP_SETTING]: 'last' }))).toThrow(ClientAddressSettingError)
  })

  it('stops a production server on a setting that cannot be used, as for IDENTLAYER_BASE_URL', () => {
    const base = { IDENTLAYER_BASE_URL: 'https://app.example.com' }
    expect(startupEnvProblems(env(base))).toEqual([])
    expect(startupEnvProblems(env({ ...base, [CLIENT_IP_HEADER_SETTING]: 'x-real-ip', [CLIENT_IP_HOP_SETTING]: 'last' }))).toEqual([])
    const problems = startupEnvProblems(env({ ...base, [CLIENT_IP_HOP_SETTING]: 'first' }))
    expect(problems.join(' ')).toContain(CLIENT_IP_HOP_SETTING)
  })
})

describe('the address read from a request', () => {
  it('is null under the default, whatever the caller writes', () => {
    expect(clientAddressFrom(request({ 'x-real-ip': '203.0.113.5', 'x-forwarded-for': '203.0.113.6' }), NO_CLIENT_ADDRESS)).toBeNull()
  })

  it('comes from the named header only', () => {
    const source = clientAddressSource(env({ [CLIENT_IP_HEADER_SETTING]: 'x-real-ip' }))
    expect(clientAddressFrom(request({ 'x-real-ip': ' 203.0.113.5 ', 'x-forwarded-for': '198.51.100.1' }), source)).toBe('203.0.113.5')
    expect(clientAddressFrom(request({ 'x-forwarded-for': '198.51.100.1' }), source)).toBeNull()
    expect(clientAddressFrom(request({ 'x-real-ip': '2001:db8::1' }), source)).toBe('2001:db8:0:0::/64')
  })

  it('takes no list under only, the last hop under last, and nothing that is not an address', () => {
    const only = clientAddressSource(env({ [CLIENT_IP_HEADER_SETTING]: 'x-forwarded-for' }))
    expect(clientAddressFrom(request({ 'x-forwarded-for': '203.0.113.9, 198.51.100.2' }), only)).toBeNull()
    expect(clientAddressFrom(request({ 'x-forwarded-for': '198.51.100.2' }), only)).toBe('198.51.100.2')
    const last = clientAddressSource(env({ [CLIENT_IP_HEADER_SETTING]: 'x-forwarded-for', [CLIENT_IP_HOP_SETTING]: 'last' }))
    expect(clientAddressFrom(request({ 'x-forwarded-for': '203.0.113.9, 198.51.100.2' }), last)).toBe('198.51.100.2')
    expect(clientAddressFrom(request({ 'x-forwarded-for': '203.0.113.9, ' }), last)).toBeNull()
    expect(clientAddressFrom(request({ 'x-forwarded-for': 'Demo <script>' }), last)).toBeNull()
    expect(clientAddressFrom(request({ 'x-forwarded-for': 'a'.repeat(101) }), last)).toBeNull()
  })
})

describe('a rotated x-forwarded-for does not dodge the per-address limit', () => {
  it('under the default: each try is the same caller to the door, held by the limit for everyone (600)', async () => {
    expect(await rotatedTries(NO_CLIENT_ADDRESS, 650)).toBe(600)
  })

  it('under the default, rotating the header lets no more through than sending none at all', async () => {
    const clock = { now: Date.UTC(2026, 11, 11, 6) }
    const limits = door(clock)
    let plain = 0
    for (let n = 0; n < 650; n += 1) if (await throughDoor({ ...limits, clientKey: clientAddressFrom(request({}), NO_CLIENT_ADDRESS) })) plain += 1
    expect(await rotatedTries(NO_CLIENT_ADDRESS, 650)).toBe(plain)
  })

  it('with a named header the host sets: the per-address limit (20) holds while x-forwarded-for changes', async () => {
    const source = clientAddressSource(env({ [CLIENT_IP_HEADER_SETTING]: 'x-real-ip' }))
    expect(await rotatedTries(source, 40, { 'x-real-ip': '198.51.100.77' })).toBe(20)
  })

  it('with x-forwarded-for and the last hop: entries the caller adds in front change nothing', async () => {
    const source = clientAddressSource(env({ [CLIENT_IP_HEADER_SETTING]: 'x-forwarded-for', [CLIENT_IP_HOP_SETTING]: 'last' }))
    const clock = { now: Date.UTC(2026, 11, 11, 6) }
    const limits = door(clock)
    let allowed = 0
    for (let n = 0; n < 40; n += 1) {
      const headers = request({ 'x-forwarded-for': `203.0.113.${n}, 198.51.100.77` })
      if (await throughDoor({ ...limits, clientKey: clientAddressFrom(headers, source) })) allowed += 1
    }
    expect(allowed).toBe(20)
  })
})

describe('one client is one key, however its address is written (address review)', () => {
  const source = clientAddressSource(env({ [CLIENT_IP_HEADER_SETTING]: 'x-real-ip' }))
  const key = (value: string) => clientAddressFrom(request({ 'x-real-ip': value }), source)

  it('counts an IPv6 client by its /64, so rotating the interface part does not dodge the per-address limit', async () => {
    const clock = { now: Date.UTC(2026, 11, 11, 6) }
    const limits = door(clock)
    let allowed = 0
    for (let n = 1; n <= 40; n += 1) {
      if (await throughDoor({ ...limits, clientKey: key(`2001:db8:aa:bb::${n.toString(16)}`) })) allowed += 1
    }
    expect(allowed).toBe(20)
    expect(key('2001:db8:aa:bc::1')).not.toBe(key('2001:db8:aa:bb::1'))
  })

  it('reads one IPv6 address the same in any case or spelling', () => {
    expect(key('2001:DB8:0:0::1')).toBe(key('2001:db8::1'))
    expect(key('[2001:db8::1]')).toBe(key('2001:db8::1'))
    expect(key('fe80::1%eth0')).toBe(key('fe80::1'))
  })

  it('drops a port, so a new connection is not a new client', () => {
    expect(key('198.51.100.77:51234')).toBe('198.51.100.77')
    expect(key('198.51.100.77:51235')).toBe('198.51.100.77')
    expect(key('[2001:db8::1]:443')).toBe(key('2001:db8::1'))
  })

  it('reads an IPv4 address written as IPv6 as the IPv4 address', () => {
    expect(key('::ffff:198.51.100.77')).toBe('198.51.100.77')
  })

  it('takes nothing that is not an IP address', () => {
    for (const value of ['unknown', 'demo-host', '999.1.1.1', '198.51.100.77:99999', '::ffff:zz', '%']) expect(key(value), value).toBeNull()
  })
})

describe('the party link with no trusted address', () => {
  it('counts no per-address key and holds at the limit for everyone', async () => {
    const clock = { now: Date.UTC(2026, 11, 11, 6) }
    const perAddress = createSlidingWindowRateLimiter({ limit: 1, windowMs: 60_000, now: () => clock.now })
    const everyone = createSlidingWindowRateLimiter({ limit: 3, windowMs: 60_000, now: () => clock.now })
    const system = { findLinkByTokenHash: async () => null } as unknown as SystemPort
    const answers = []
    for (let n = 0; n < 4; n += 1) answers.push((await openPartyLink({ system, now: new Date(clock.now), rateLimiter: perAddress, globalRateLimiter: everyone }, { token: 'demo-token', clientKey: null })))
    expect(answers.map((answer) => (answer.ok ? 'ok' : answer.reason))).toEqual(['unavailable', 'unavailable', 'unavailable', 'rate_limited'])
  })
})

describe('one place reads the address', () => {
  it('no server file but client-address.ts names an address header in code', () => {
    const root = path.resolve(import.meta.dirname, '..')
    const offenders: string[] = []
    const walk = (dir: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name)
        if (entry.isDirectory()) walk(full)
        else if (/\.(ts|tsx)$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) && !full.endsWith(path.join('server', 'client-address.ts'))) {
          const code = fs.readFileSync(full, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '')
          if (/['"`](x-real-ip|x-forwarded-for)['"`]/i.test(code)) offenders.push(path.relative(root, full))
        }
      }
    }
    walk(root)
    expect(offenders).toEqual([])
  })
})
