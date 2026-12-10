/**
 * Settings and branding saves on the Postgres store (hardening, 10 December
 * 2026). Each save locks the organisation's row in its transaction
 * (ctx.system.lockOrganisation, lockOrganisationRow in packages/db) before it
 * reads, so saves made at the same moment are each kept: none reads the row
 * before another's write commits and writes the old value back. On PGlite
 * with every migration and, when IDENTLAYER_TEST_DATABASE_URL names a
 * throwaway Postgres server, on that server, where the saves run on separate
 * connections at once.
 */
import type { Caller, Store } from '@identlayer/core'
import { atomically, createPostgresStore, lockOrganisationRow } from '@identlayer/db'
import { createServerTestDatabase, createTestDatabase, type TestDatabase } from '@identlayer/db/testing'
import { afterEach, describe, expect, it } from 'vitest'
import { TEST_BASE_URL, TEST_CLOCK } from '../test/harness'
import { storeBoundToPerson } from './auth/bound-store'
import { buildUserCtx } from './ctx-factory'
import { createMemoryGateways } from './gateways'
import { createSystemPort } from './system'
import { updateBranding, updateLinkDefaults, updateNotificationPreferences, workspaceSettings, type Ctx } from './usecases'

const ORG = '4f5a6b7c-8d9e-4f0a-8b1c-2d3e4f5a6b7c'
const OWNER: Caller = { userId: '5a6b7c8d-9e0f-4a1b-8c2d-3e4f5a6b7c8d', orgId: ORG, role: 'owner', orgType: 'brokerage' }

function suite(name: string, open: () => Promise<TestDatabase>) {
  describe(name, () => {
    let db: TestDatabase | null = null
    afterEach(async () => {
      await db?.close()
      db = null
    })

    async function setUp() {
      db = await open()
      const opened = db
      const bare: Store = createPostgresStore(opened.client)
      await opened.superuser(`insert into auth.users (id) values ($1::uuid)`, [OWNER.userId])
      await bare.organisations.insert({
        id: ORG,
        type: 'brokerage',
        name: 'Demo Settings Realty',
        slug: 'settings-lock-realty',
        tradeLicenceNumber: null,
        licensingAuthority: null,
        jurisdictionKind: null,
        goamlOrgReference: null,
        branding: {},
        sectorPackIds: ['ae.real_estate'],
        plan: null,
      })
      await bare.memberships.insert(ORG, { userId: OWNER.userId, role: 'owner', mfaRequired: true })
      let locks = 0
      const system = createSystemPort(bare, {
        atomically: (fn) => atomically(opened.client, fn),
        lockOrganisation: async (orgId) => {
          locks += 1
          await lockOrganisationRow(opened.client, orgId)
        },
      })
      const base = { gateways: createMemoryGateways(), baseUrl: TEST_BASE_URL, now: TEST_CLOCK, system }
      const as = (): Ctx => buildUserCtx({ ...base, store: storeBoundToPerson(opened.client, { userId: OWNER.userId, aal: 'aal2' }) }, OWNER)
      return { bare, as, locks: () => locks }
    }

    it('saves of the link lifetime, email preferences and the link colour at the same moment are all kept', async () => {
      const { bare, as, locks } = await setUp()
      await Promise.all([
        updateLinkDefaults(as(), { linkLifetimeHours: 168 }),
        updateNotificationPreferences(as(), { agentUpdates: false }),
        updateNotificationPreferences(as(), { officerReminders: false }),
        updateBranding(as(), { accentColour: '#0A6B5E' }),
        updateNotificationPreferences(as(), { agentUpdates: false }),
      ])
      const view = await workspaceSettings(as())
      expect(view.linkLifetimeHours).toBe(168)
      expect(view.notifications).toMatchObject({ agentUpdates: false, officerReminders: false })
      expect((await bare.organisations.get(ORG))?.branding).toMatchObject({ accentColour: '#0A6B5E' })
      expect(locks()).toBe(5)
      /* Each change has its event; the repeated preference is one change. */
      const kinds = (await bare.events.list(OWNER, ORG)).map((event) => event.kind)
      expect(kinds.filter((kind) => kind === 'organisation.settings_changed')).toHaveLength(3)
      expect(kinds.filter((kind) => kind === 'organisation.branding_changed')).toHaveLength(1)
    }, 120_000)
  })
}

suite('settings saves hold the organisation row (PGlite)', createTestDatabase)

const serverUrl = process.env['IDENTLAYER_TEST_DATABASE_URL']
if (serverUrl !== undefined && serverUrl.length > 0) suite('settings saves hold the organisation row (Postgres server)', () => createServerTestDatabase(serverUrl))
