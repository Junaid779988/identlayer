/**
 * /status names the store the app runs on, read from the running mode
 * (getSystemStatus), never a fixed "Local demo store": in supabase mode it
 * says "Supabase database", with or without the database's settings.
 */
import { createTranslator } from 'next-intl'
import { afterEach, describe, expect, it, vi } from 'vitest'
import system from '@/messages/en/system.json'
import { getSystemStatus } from '@/server/context'
import { statusRows } from './rows'

const t = createTranslator({ locale: 'en', messages: { system }, namespace: 'system' })
const store = (health: { organisations: number; eventChainsOk: boolean } | null) => statusRows(t, health, getSystemStatus()).find((row) => row.id === 'dataStore')?.detail

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('the status page in each data mode', () => {
  it('says "Supabase database" in supabase mode, whether or not the store can be read', () => {
    vi.stubEnv('IDENTLAYER_DATA_MODE', 'supabase')
    expect(getSystemStatus().mode).toBe('supabase')
    expect(store({ organisations: 3, eventChainsOk: true })).toBe('Supabase database with 3 organisations')
    expect(store(null)).toBe('Supabase database cannot be read')
    expect(store(null)).not.toMatch(/local|demo/i)
  })

  it('says "Local demo store" only in local mode', () => {
    vi.stubEnv('IDENTLAYER_DATA_MODE', 'local')
    expect(getSystemStatus().mode).toBe('local')
    expect(store({ organisations: 8, eventChainsOk: true })).toBe('Local demo store with 8 organisations')
  })

  it('sends no data store wording to the browser, so no page carries the other mode\'s store name', async () => {
    const { clientMessages } = await import('@/i18n/messages')
    expect(JSON.stringify(clientMessages)).not.toMatch(/Local demo store|Supabase database/)
    expect(Object.keys(clientMessages.system)).toContain('error')
  })

  it('reads every word of the data store row from the mode, so the page has no fixed store name', async () => {
    const fs = await import('node:fs')
    const page = fs.readFileSync(new URL('../../app/status/page.tsx', import.meta.url), 'utf8')
    expect(page).toMatch(/getSystemStatus\(\)/)
    expect(page).not.toMatch(/dataStoreLocal|Local demo store/)
  })
})
