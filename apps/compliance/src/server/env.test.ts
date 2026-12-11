/**
 * IDENTLAYER_BASE_URL (hardening pass, 10 December 2026). Every email link is
 * built on it and must be one of core EMAIL_LINK_PATHS, so a base with a path
 * stopped every email with a link, and nothing checked it at start. Now
 * baseUrl() refuses anything but an http or https origin, and a production
 * server stops at start (src/instrumentation.ts) with a message naming the
 * variable and the reason.
 */
import { describe, expect, it, vi } from 'vitest'
import { register } from '../instrumentation'
import { BaseUrlError, baseUrl, checkStartupEnv, DEFAULT_BASE_URL, startupEnvProblems } from './env'

const env = (values: Record<string, string>) => values as unknown as NodeJS.ProcessEnv

describe('baseUrl', () => {
  it('gives the origin with no trailing slash, and the local default when unset', () => {
    expect(baseUrl(env({}))).toBe(DEFAULT_BASE_URL)
    expect(baseUrl(env({ IDENTLAYER_BASE_URL: '' }))).toBe(DEFAULT_BASE_URL)
    expect(baseUrl(env({ IDENTLAYER_BASE_URL: 'https://app.identlayer.test/' }))).toBe('https://app.identlayer.test')
    expect(baseUrl(env({ IDENTLAYER_BASE_URL: 'http://localhost:3383' }))).toBe('http://localhost:3383')
  })

  it('refuses a path, a query, a fragment, another scheme and a host holding a refused word, naming the variable', () => {
    for (const value of ['https://app.identlayer.test/app', 'https://app.identlayer.test/?x=1', 'https://app.identlayer.test/#x', 'ftp://app.identlayer.test', 'app.identlayer.test', 'https://reports.identlayer.test']) {
      expect(() => baseUrl(env({ IDENTLAYER_BASE_URL: value })), value).toThrow(BaseUrlError)
      expect(() => baseUrl(env({ IDENTLAYER_BASE_URL: value })), value).toThrow(/^IDENTLAYER_BASE_URL is not usable: .+ Set it to the app's public origin/)
    }
  })
})

describe('the startup check', () => {
  it('finds nothing wrong with an origin, or with no value in local mode', () => {
    expect(startupEnvProblems(env({ IDENTLAYER_BASE_URL: 'https://app.identlayer.test' }))).toEqual([])
    expect(startupEnvProblems(env({}))).toEqual([])
    expect(startupEnvProblems(env({ IDENTLAYER_DATA_MODE: 'supabase', IDENTLAYER_BASE_URL: 'https://app.identlayer.test' }))).toEqual([])
  })

  it('names a base with a path, and a missing base in supabase mode', () => {
    expect(startupEnvProblems(env({ IDENTLAYER_BASE_URL: 'https://app.identlayer.test/compliance' }))).toEqual([expect.stringMatching(/IDENTLAYER_BASE_URL is not usable: it must be an origin with no path, and "\/compliance" is a path/)])
    expect(startupEnvProblems(env({ IDENTLAYER_DATA_MODE: 'supabase' }))).toEqual([expect.stringMatching(/IDENTLAYER_BASE_URL is not set/)])
  })

  it('stops a production server and lets a development server start', () => {
    const bad = { IDENTLAYER_BASE_URL: 'https://app.identlayer.test/app' }
    expect(() => checkStartupEnv(env({ ...bad, NODE_ENV: 'production' }))).toThrow(/^The server cannot start\. IDENTLAYER_BASE_URL is not usable/)
    expect(() => checkStartupEnv(env({ ...bad, NODE_ENV: 'development' }))).not.toThrow()
    expect(() => checkStartupEnv(env({ NODE_ENV: 'production', IDENTLAYER_BASE_URL: 'https://app.identlayer.test' }))).not.toThrow()
  })

  it('stops a server in every mode on an unusable client address setting, once at start (doors pass)', async () => {
    for (const mode of ['production', 'development', 'test']) {
      const base = { NODE_ENV: mode, IDENTLAYER_BASE_URL: 'https://app.identlayer.test' }
      expect(() => checkStartupEnv(env({ ...base, IDENTLAYER_CLIENT_IP_HEADER: 'x real ip' })), mode).toThrow(/^The server cannot start\. IDENTLAYER_CLIENT_IP_HEADER is not a header name/)
      expect(() => checkStartupEnv(env({ ...base, IDENTLAYER_CLIENT_IP_HOP: 'last' })), mode).toThrow(/IDENTLAYER_CLIENT_IP_HOP is set without IDENTLAYER_CLIENT_IP_HEADER/)
      expect(() => checkStartupEnv(env({ ...base, IDENTLAYER_CLIENT_IP_HEADER: 'x-real-ip', IDENTLAYER_CLIENT_IP_HOP: 'first' })), mode).toThrow(/IDENTLAYER_CLIENT_IP_HOP must be only or last/)
      expect(() => checkStartupEnv(env({ ...base, IDENTLAYER_CLIENT_IP_HEADER: 'x-real-ip', IDENTLAYER_CLIENT_IP_HOP: 'last' })), mode).not.toThrow()
    }
    /* Outside production a bad base address is still left to first use, as before. */
    expect(() => checkStartupEnv(env({ NODE_ENV: 'development', IDENTLAYER_BASE_URL: 'https://app.identlayer.test/app' }))).not.toThrow()
    /* The development server exits at start through register, instead of failing each request to a door. */
    const saved = { ...process.env }
    const exit = vi.spyOn(process, 'exit').mockImplementation(((code?: number) => {
      throw new Error(`exit ${String(code)}`)
    }) as typeof process.exit)
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    try {
      Object.assign(process.env, { NODE_ENV: 'development', NEXT_RUNTIME: 'nodejs', IDENTLAYER_CLIENT_IP_HEADER: 'x real ip' })
      delete process.env['NEXT_PHASE']
      await expect(register()).rejects.toThrow('exit 1')
      expect(logged).toHaveBeenCalledWith(expect.stringMatching(/^\[startup\] The server cannot start\. IDENTLAYER_CLIENT_IP_HEADER is not a header name/))
    } finally {
      exit.mockRestore()
      logged.mockRestore()
      for (const key of Object.keys(process.env)) if (!(key in saved)) delete process.env[key]
      Object.assign(process.env, saved)
    }
  })

  it('runs from instrumentation register on the Node.js server, which exits with the message, and not in a build or on the edge', async () => {
    const saved = { ...process.env }
    const exit = vi.spyOn(process, 'exit').mockImplementation(((code?: number) => {
      throw new Error(`exit ${String(code)}`)
    }) as typeof process.exit)
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    try {
      Object.assign(process.env, { NODE_ENV: 'production', NEXT_RUNTIME: 'nodejs', IDENTLAYER_BASE_URL: 'https://app.identlayer.test/app' })
      delete process.env['NEXT_PHASE']
      await expect(register()).rejects.toThrow('exit 1')
      expect(logged).toHaveBeenCalledWith(expect.stringMatching(/^\[startup\] The server cannot start\. IDENTLAYER_BASE_URL is not usable/))
      exit.mockClear()
      process.env['NEXT_PHASE'] = 'phase-production-build'
      await expect(register()).resolves.toBeUndefined()
      delete process.env['NEXT_PHASE']
      process.env['NEXT_RUNTIME'] = 'edge'
      await expect(register()).resolves.toBeUndefined()
      process.env['NEXT_RUNTIME'] = 'nodejs'
      process.env['IDENTLAYER_BASE_URL'] = 'https://app.identlayer.test'
      await expect(register()).resolves.toBeUndefined()
      expect(exit).not.toHaveBeenCalled()
    } finally {
      exit.mockRestore()
      logged.mockRestore()
      for (const key of Object.keys(process.env)) if (!(key in saved)) delete process.env[key]
      Object.assign(process.env, saved)
    }
  })
})
