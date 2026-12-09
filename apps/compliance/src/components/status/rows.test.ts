import { createTranslator } from 'next-intl'
import { describe, expect, it } from 'vitest'
import system from '@/messages/en/system.json'
import { statusRows } from './rows'

const t = createTranslator({ locale: 'en', messages: { system }, namespace: 'system' })
const health = { organisations: 7, eventChainsOk: true }

describe('the status page rows', () => {
  it('names the store the app really runs on', () => {
    const local = statusRows(t, health, { mode: 'local', identitySimulated: true, emailOutbox: true })
    expect(local.find((row) => row.id === 'dataStore')?.detail).toBe('Local demo store with 7 organisations')
    const supabase = statusRows(t, health, { mode: 'supabase', identitySimulated: false, emailOutbox: false })
    const store = supabase.find((row) => row.id === 'dataStore')?.detail ?? ''
    expect(store).not.toMatch(/local|demo/i)
    expect(store).toBe('Supabase database with 7 organisations')
  })

  it('says the store needs attention when it cannot be read, and still names the store it runs on', () => {
    const row = (mode: 'local' | 'supabase') => statusRows(t, null, { mode, identitySimulated: true, emailOutbox: true }).find((item) => item.id === 'dataStore')
    expect(row('local')).toMatchObject({ ok: false, detail: 'Local demo store cannot be read' })
    expect(row('supabase')).toMatchObject({ ok: false, detail: 'Supabase database cannot be read' })
  })

  it('keeps the gateway rows as they were', () => {
    const rows = statusRows(t, health, { mode: 'supabase', identitySimulated: false, emailOutbox: false })
    expect(rows.map((row) => row.id)).toEqual(['dataStore', 'eventChains', 'identity', 'email'])
    expect(rows.find((row) => row.id === 'identity')?.detail).toBe('Live provider')
    expect(rows.find((row) => row.id === 'email')?.detail).toBe('Live provider')
  })
})
