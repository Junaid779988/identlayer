import { describe, expect, it } from 'vitest'
import { UseCaseError } from '../usecases/_ctx'
import { createNotConfiguredAuthProvider, type AuthProvider } from './provider'
import { signUpWithSupabase, type SupabaseSignUpDeps } from './sign-up'

const USER_ID = '5b7f0b3e-6f1e-4c55-9a3e-2d1c0b9a8f70'
const ORG_ID = 'a0000000-0000-4000-8000-000000000001'

function deps(auth: Partial<AuthProvider>, log: string[] = [], owner: 'added' | 'refused' = 'added'): SupabaseSignUpDeps {
  const base = createNotConfiguredAuthProvider()
  return {
    auth: { ...base, mode: 'supabase', signUp: async () => ({ ok: true, userId: USER_ID, needsConfirmation: true }), ...auth },
    system: {
      async createOrganisation({ name }) {
        log.push(`org:${name}`)
        return { orgId: ORG_ID }
      },
      async addFirstOwner({ orgId, userId }) {
        log.push(`owner:${orgId}:${userId}`)
        return owner
      },
    },
    now: new Date('2026-12-09T09:00:00.000Z'),
    redirectTo: 'https://app.example.com/auth/callback',
  }
}

const input = { name: 'Omar Demo', email: 'omar.demo@example.com', organisationName: 'Demo Realty', password: 'a long demo password' }

describe('signUpWithSupabase', () => {
  it('creates the person in Supabase Auth, then the organisation, then their owner membership', async () => {
    const log: string[] = []
    expect(await signUpWithSupabase(deps({}, log), input)).toEqual({ orgId: ORG_ID, userId: USER_ID, needsConfirmation: true })
    expect(log).toEqual(['org:Demo Realty', `owner:${ORG_ID}:${USER_ID}`])
  })

  it('checks the input first and writes nothing for a short password', async () => {
    const log: string[] = []
    await expect(signUpWithSupabase(deps({}, log), { ...input, password: 'short' })).rejects.toMatchObject({ code: 'invalid_input' })
    expect(log).toEqual([])
  })

  it('refuses without keys, and says an address is taken without creating an organisation', async () => {
    await expect(signUpWithSupabase({ ...deps({}), auth: createNotConfiguredAuthProvider() }, input)).rejects.toMatchObject({ code: 'not_configured' })
    const log: string[] = []
    const taken = deps({ signUp: async () => ({ ok: false, reason: 'already_registered' }) }, log)
    await expect(signUpWithSupabase(taken, input)).rejects.toBeInstanceOf(UseCaseError)
    await expect(signUpWithSupabase(taken, input)).rejects.toMatchObject({ code: 'conflict' })
    expect(log).toEqual([])
  })

  it('reports a refused owner membership as a conflict', async () => {
    await expect(signUpWithSupabase(deps({}, [], 'refused'), input)).rejects.toMatchObject({ code: 'conflict' })
  })
})
