import { describe, expect, it } from 'vitest'
import { isAcceptableProjectUrl, missingSupabaseSettings, supabaseAuthConfig, supabaseDatabaseUrl } from './config'

describe('supabase settings', () => {
  it('reads nothing when nothing is set, and names what is missing without values', () => {
    expect(supabaseAuthConfig({})).toBeNull()
    expect(supabaseDatabaseUrl({})).toBeNull()
    expect(missingSupabaseSettings({})).toEqual(['SUPABASE_URL', 'SUPABASE_ANON_KEY', 'SUPABASE_DB_URL'])
  })

  it('takes an https project address, or http on this computer only', () => {
    expect(isAcceptableProjectUrl('https://demo-ref.supabase.co')).toBe(true)
    expect(isAcceptableProjectUrl('http://127.0.0.1:54321')).toBe(true)
    expect(isAcceptableProjectUrl('http://demo-ref.supabase.co')).toBe(false)
    expect(isAcceptableProjectUrl('not a url')).toBe(false)
    expect(supabaseAuthConfig({ SUPABASE_URL: 'https://demo-ref.supabase.co/', SUPABASE_ANON_KEY: ' demo-anon ' })).toEqual({ url: 'https://demo-ref.supabase.co', anonKey: 'demo-anon' })
    expect(supabaseAuthConfig({ SUPABASE_URL: 'http://demo-ref.supabase.co', SUPABASE_ANON_KEY: 'demo-anon' })).toBeNull()
  })

  it('takes only a postgres connection string for the store', () => {
    expect(supabaseDatabaseUrl({ SUPABASE_DB_URL: 'postgresql://postgres:demo@db.demo-ref.supabase.co:5432/postgres' })).toMatch(/^postgresql:/)
    expect(supabaseDatabaseUrl({ SUPABASE_DB_URL: 'https://demo-ref.supabase.co' })).toBeNull()
    expect(missingSupabaseSettings({ SUPABASE_URL: 'https://demo-ref.supabase.co', SUPABASE_ANON_KEY: 'demo', SUPABASE_DB_URL: 'postgres://x' })).toEqual([])
  })
})
