import { describe, expect, it } from 'vitest'
import { fakeAuthFileFrom, isAcceptableProjectUrl, missingSupabaseSettings, supabaseAuthConfig, supabaseDatabaseUrl } from './config'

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

  it('uses the fake sign-in provider only without auth keys and with a database on this computer', () => {
    const local = { IDENTLAYER_FAKE_AUTH_FILE: '/tmp/demo-fake-auth.json', SUPABASE_DB_URL: 'postgres://supabase_admin@127.0.0.1:54419/demo' }
    expect(fakeAuthFileFrom(local)).toBe('/tmp/demo-fake-auth.json')
    expect(fakeAuthFileFrom({ ...local, SUPABASE_DB_URL: 'postgres://postgres@localhost/demo' })).toBe('/tmp/demo-fake-auth.json')
    expect(fakeAuthFileFrom({ SUPABASE_DB_URL: local.SUPABASE_DB_URL })).toBeNull()
    expect(fakeAuthFileFrom({ ...local, SUPABASE_DB_URL: 'postgresql://postgres:demo@db.demo-ref.supabase.co:5432/postgres' })).toBeNull()
    expect(fakeAuthFileFrom({ ...local, SUPABASE_DB_URL: undefined })).toBeNull()
    expect(fakeAuthFileFrom({ ...local, SUPABASE_URL: 'https://demo-ref.supabase.co' })).toBeNull()
    expect(fakeAuthFileFrom({ ...local, SUPABASE_ANON_KEY: 'demo' })).toBeNull()
  })

  it('never takes a connection string whose driver would reach another computer for the fake provider', () => {
    /* Review: postgres.js connects to a `host` in the query and to every host of a list, whatever the address part says. */
    const local = { IDENTLAYER_FAKE_AUTH_FILE: '/tmp/demo-fake-auth.json' }
    for (const url of [
      'postgres://postgres@127.0.0.1:54419/demo?host=db.demo-ref.supabase.co',
      'postgres://postgres@localhost/demo?sslmode=require&host=db.demo-ref.supabase.co',
      'postgres://postgres@localhost/demo?hostaddr=203.0.113.9',
      'postgres://postgres@127.0.0.1,db.demo-ref.supabase.co/demo',
      'postgres://postgres@/demo',
    ]) {
      expect(fakeAuthFileFrom({ ...local, SUPABASE_DB_URL: url }), url).toBeNull()
    }
    /* PGHOST is read by the driver when the address names no host. */
    expect(fakeAuthFileFrom({ ...local, SUPABASE_DB_URL: 'postgres://postgres@localhost/demo', PGHOST: 'db.demo-ref.supabase.co' })).toBe('/tmp/demo-fake-auth.json')
    expect(fakeAuthFileFrom({ ...local, SUPABASE_DB_URL: 'postgres://postgres@127.0.0.1:54419/demo?sslmode=disable' })).toBe('/tmp/demo-fake-auth.json')
  })
})
