/**
 * The accounts gateway over Supabase Auth's admin API, against a stand-in
 * for that API. What Supabase itself answers is not tested here
 * (docs/SUPABASE.md, "Not tested without a Supabase project").
 */
import { describe, expect, it } from 'vitest'
import { AccountExistsError } from '../gateways/types'
import { AccountsUnavailableError, createSupabaseAdminAccounts, type SupabaseAdminApi } from './accounts'
import type { ProviderError } from './provider'

function admin(options: { inviteError?: ProviderError; factors?: Array<{ id: string; factor_type: string; status: string }>; deleteError?: ProviderError } = {}) {
  const calls: Array<[string, unknown]> = []
  const api: SupabaseAdminApi = {
    async inviteUserByEmail(email, invite) {
      calls.push(['invite', { email, invite }])
      if (options.inviteError !== undefined) return { data: { user: null }, error: options.inviteError }
      return { data: { user: { id: '6f7a8b9c-adbe-4fc0-8132-4d5e6f7a8b9c', email } }, error: null }
    },
    async getUserById(uid) {
      calls.push(['get', uid])
      return { data: { user: { id: uid, email: 'demo@demo-accounts.test', user_metadata: { display_name: ' Demo Person ' } } }, error: null }
    },
    mfa: {
      async listFactors({ userId }) {
        calls.push(['list', userId])
        return { data: { factors: options.factors ?? [] }, error: null }
      },
      async deleteFactor({ id, userId }) {
        calls.push(['delete', { id, userId }])
        return options.deleteError !== undefined ? { data: null, error: options.deleteError } : { data: { id }, error: null }
      },
    },
  }
  return { api, calls }
}

describe('accounts over the Supabase admin API', () => {
  it('invites a new person by email, with their name and where the link lands', async () => {
    const { api, calls } = admin()
    const gateway = createSupabaseAdminAccounts(api, () => new Date('2026-12-09T09:00:00.000Z'))
    const created = await gateway.create({ orgId: 'org-demo', displayName: ' Demo Officer ', email: ' Officer@Demo-Accounts.test ', redirectTo: 'https://demo.invalid/auth/callback' })
    expect(created).toEqual({ userId: '6f7a8b9c-adbe-4fc0-8132-4d5e6f7a8b9c', orgId: '', displayName: 'Demo Officer', email: 'officer@demo-accounts.test', createdAt: '2026-12-09T09:00:00.000Z' })
    expect(calls).toEqual([['invite', { email: 'officer@demo-accounts.test', invite: { data: { display_name: 'Demo Officer' }, redirectTo: 'https://demo.invalid/auth/callback' } }]])
  })

  it('says an address is taken, and gives nothing else of the provider\'s answer', async () => {
    await expect(createSupabaseAdminAccounts(admin({ inviteError: { message: 'A user with this email address has already been registered', code: 'email_exists', status: 422 } }).api).create({ orgId: 'org-demo', displayName: 'Demo', email: 'a@demo.test' })).rejects.toBeInstanceOf(AccountExistsError)
    const other = createSupabaseAdminAccounts(admin({ inviteError: { message: 'secret detail a@demo.test', code: 'unexpected_failure', status: 500 } }).api).create({ orgId: 'org-demo', displayName: 'Demo', email: 'a@demo.test' })
    await expect(other).rejects.toBeInstanceOf(AccountsUnavailableError)
    await expect(other).rejects.not.toThrow(/a@demo\.test|secret/)
  })

  it('reads a person\'s name', async () => {
    expect(await createSupabaseAdminAccounts(admin().api).get('7a8b9cad-becf-4d01-9243-5e6f7a8b9cad')).toMatchObject({ displayName: 'Demo Person', email: 'demo@demo-accounts.test' })
  })

  it('removes only authenticator apps when a reset is approved', async () => {
    const { api, calls } = admin({ factors: [{ id: 'f1', factor_type: 'totp', status: 'verified' }, { id: 'f2', factor_type: 'phone', status: 'verified' }] })
    expect(await createSupabaseAdminAccounts(api).resetSecondFactor('u1')).toBe('removed')
    expect(calls.filter(([kind]) => kind === 'delete')).toEqual([['delete', { id: 'f1', userId: 'u1' }]])
    expect(await createSupabaseAdminAccounts(admin().api).resetSecondFactor('u1')).toBe('none')
    await expect(createSupabaseAdminAccounts(admin({ factors: [{ id: 'f1', factor_type: 'totp', status: 'verified' }], deleteError: { message: 'no' } }).api).resetSecondFactor('u1')).rejects.toBeInstanceOf(AccountsUnavailableError)
  })
})
