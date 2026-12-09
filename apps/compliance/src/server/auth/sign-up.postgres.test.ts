/**
 * Sign-up in supabase mode against the real system port on the Postgres
 * store (PGlite with every migration), with only Supabase Auth faked.
 *
 * The unit tests in ./sign-up.test.ts fake the system port too, so they pass
 * whatever ids it makes. This one shows what happens on the database: the
 * system port's createOrganisation (src/server/system-account.ts) makes an id
 * `org-<uuid>`, which the Postgres store refuses, so sign-up cannot finish in
 * supabase mode. The test is marked as expected to fail until that id is a
 * plain uuid; when it starts passing, vitest reports it, and `.fails` comes off.
 */
import { afterEach, describe, expect, it } from 'vitest'
import { createPostgresStore } from '@identlayer/db'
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
        auth: { ...createNotConfiguredAuthProvider(), mode: 'supabase', signUp: async () => ({ ok: true, userId: USER_ID, needsConfirmation: true }) },
        now: new Date('2026-12-09T09:00:00.000Z'),
        redirectTo: 'https://app.example.com/auth/callback',
      },
      { name: 'Omar Demo', email: 'omar.demo@example.com', organisationName: 'Demo Realty Signup', password: 'a long demo password' },
    )
    expect(await store.memberships.list(result.orgId, { userId: USER_ID })).toMatchObject([{ role: 'owner' }])
  }, 60_000)
})
