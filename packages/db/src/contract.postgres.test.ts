/**
 * The Store contract against the Postgres store, on PGlite with every
 * migration in supabase/migrations applied. With IDENTLAYER_TEST_DATABASE_URL
 * set (a superuser connection to a throwaway Postgres server, see
 * docs/SUPABASE.md) the same suite also runs on that server through
 * postgres.js, with the migrations applied as the non-superuser `postgres`.
 */
import { describeStoreContract, type OpenedStore } from './contract'
import { createPostgresStore } from './postgres-store'
import { createTestDatabase, type TestDatabase } from './testing/pglite'
import { createServerTestDatabase } from './testing/server'

function harness(open: () => Promise<TestDatabase>) {
  return {
    clock: 'database' as const,
    async open(): Promise<OpenedStore> {
      const db = await open()
      return {
        store: createPostgresStore(db.client),
        async addUsers(ids: readonly string[]) {
          for (const userId of ids) await db.superuser(`insert into auth.users (id) values ($1::uuid) on conflict do nothing`, [userId])
        },
        close: () => db.close(),
        writingAs: (userId) => createPostgresStore(db.client, { identity: { kind: 'user', userId, aal: 'aal2' } }),
      }
    },
  }
}

describeStoreContract('postgres store (PGlite)', harness(createTestDatabase))

const serverUrl = process.env['IDENTLAYER_TEST_DATABASE_URL']
if (serverUrl !== undefined && serverUrl.length > 0) {
  describeStoreContract('postgres store (Postgres server)', harness(() => createServerTestDatabase(serverUrl)))
}
