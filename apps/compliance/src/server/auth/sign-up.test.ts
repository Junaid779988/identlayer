import { describe, expect, it } from 'vitest'
import { UseCaseError } from '../usecases/_ctx'
import { createNotConfiguredAuthProvider, type AuthProvider } from './provider'
import { signUpWithSupabase, type SupabaseSignUpDeps } from './sign-up'

const USER_ID = '5b7f0b3e-6f1e-4c55-9a3e-2d1c0b9a8f70'
const ORG_ID = 'a0000000-0000-4000-8000-000000000001'

function deps(
  auth: Partial<AuthProvider>,
  log: string[] = [],
  owner: 'added' | 'refused' | 'fails' = 'added',
  options: { removeFails?: boolean; belongsTo?: string[] } = {},
): SupabaseSignUpDeps {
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
        if (owner === 'fails') throw new Error('Demo database is down')
        return owner
      },
      async atomically(fn) {
        log.push('begin')
        try {
          const result = await fn()
          log.push('commit')
          return result
        } catch (error) {
          log.push('rollback')
          throw error
        }
      },
      async organisationsOfPerson() {
        return options.belongsTo ?? []
      },
      async recordOperatorTask({ kind, userId }) {
        log.push(`task:${kind}:${userId}`)
        return 'recorded'
      },
    },
    accounts: {
      async remove(userId) {
        log.push(`remove:${userId}`)
        if (options.removeFails) throw new Error('Demo sign-in service is down')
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
    expect(log).toEqual(['begin', 'org:Demo Realty', `owner:${ORG_ID}:${USER_ID}`, 'commit'])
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

  it('reports a refused owner membership as a conflict, rolls the organisation back and takes the person back out', async () => {
    const log: string[] = []
    await expect(signUpWithSupabase(deps({}, log, 'refused'), input)).rejects.toMatchObject({ code: 'conflict' })
    expect(log).toEqual(['begin', 'org:Demo Realty', `owner:${ORG_ID}:${USER_ID}`, 'rollback', `remove:${USER_ID}`])
  })

  it('when the database fails, the person created in Supabase Auth is taken back out', async () => {
    const log: string[] = []
    await expect(signUpWithSupabase(deps({}, log, 'fails'), input)).rejects.toThrow('Demo database is down')
    expect(log.slice(-2)).toEqual(['rollback', `remove:${USER_ID}`])
  })

  it('tries the removal three times, then records it for the platform team', async () => {
    const log: string[] = []
    await expect(signUpWithSupabase(deps({}, log, 'fails', { removeFails: true }), input)).rejects.toThrow('Demo database is down')
    expect(log.filter((line) => line.startsWith('remove:'))).toHaveLength(3)
    expect(log.at(-1)).toBe(`task:remove_account:${USER_ID}`)
  })

  it('never removes a person who belongs to an organisation already', async () => {
    const log: string[] = []
    await expect(signUpWithSupabase(deps({}, log, 'fails', { belongsTo: ['a0000000-0000-4000-8000-000000000002'] }), input)).rejects.toThrow()
    expect(log.some((line) => line.startsWith('remove:') || line.startsWith('task:'))).toBe(false)
  })
})
