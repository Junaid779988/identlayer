/**
 * Sign-up in supabase mode against the real system port on the Postgres
 * store (PGlite with every migration), with only Supabase Auth faked.
 *
 * The unit tests in ./sign-up.test.ts fake the system port too, so they pass
 * whatever ids it makes. This one shows what happens on the database,
 * including a failed owner membership: the organisation written in the same
 * transaction goes with it.
 */
import { afterEach, describe, expect, it } from 'vitest'
import { atomically, createPostgresStore } from '@identlayer/db'
import { createTestDatabase, type TestDatabase } from '@identlayer/db/testing'
import { createSystemPort } from '../system'
import { createNotConfiguredAuthProvider } from './provider'
import { signUpWithSupabase } from './sign-up'

const USER_ID = '5b7f0b3e-6f1e-4c55-9a3e-2d1c0b9a8f71'

describe('sign-up on the Postgres store', () => {
  let db: TestDatabase | null = null
  afterEach(async () => {
    await db?.close()
    db = null
  })

  it('creates the organisation and the owner membership in the database', async () => {
    db = await createTestDatabase()
    await db.superuser(`insert into auth.users (id) values ($1::uuid)`, [USER_ID])
    const store = createPostgresStore(db.client)
    const result = await signUpWithSupabase(
      {
        system: createSystemPort(store),
        accounts: { remove: async () => undefined },
        auth: { ...createNotConfiguredAuthProvider(), mode: 'supabase', signUp: async () => ({ ok: true, userId: USER_ID, needsConfirmation: true }) },
        now: new Date('2026-12-09T09:00:00.000Z'),
        redirectTo: 'https://app.example.com/auth/callback',
      },
      { name: 'Omar Demo', email: 'omar.demo@example.com', organisationName: 'Demo Realty Signup', password: 'a long demo password' },
    )
    expect(await store.memberships.list(result.orgId, { userId: USER_ID })).toMatchObject([{ role: 'owner' }])
  }, 60_000)

  it('leaves no organisation behind when the owner membership fails, and takes the person back out', async () => {
    db = await createTestDatabase()
    const opened = db
    await opened.superuser(`insert into auth.users (id) values ($1::uuid)`, [USER_ID])
    const store = createPostgresStore(opened.client)
    const system = createSystemPort(store, { atomically: (fn) => atomically(opened.client, fn) })
    const removed: string[] = []
    const failing = { ...system, addFirstOwner: async () => Promise.reject(new Error('Demo database is down')) }
    await expect(
      signUpWithSupabase(
        {
          system: failing,
          accounts: { remove: async (userId) => void removed.push(userId) },
          auth: { ...createNotConfiguredAuthProvider(), mode: 'supabase', signUp: async () => ({ ok: true, userId: USER_ID, needsConfirmation: true }) },
          now: new Date('2026-12-09T09:00:00.000Z'),
          redirectTo: 'https://app.example.com/auth/callback',
        },
        { name: 'Omar Demo', email: 'omar.demo@example.com', organisationName: 'Demo Realty Lost', password: 'a long demo password' },
      ),
    ).rejects.toThrow('Demo database is down')
    /* The organisation was written in the same transaction and went with it. */
    expect((await store.organisations.list()).some((org) => org.name === 'Demo Realty Lost')).toBe(false)
    expect(removed).toEqual([USER_ID])
  }, 60_000)
})
