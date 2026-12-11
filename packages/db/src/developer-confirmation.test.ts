/**
 * A buyer file is never shared with a developer that signed itself up until
 * the platform team confirms it (20261210254300_developer_confirmation.sql,
 * open question 144; hardening, 10 December 2026), whoever writes the share:
 * the server or a brokerage officer through the Data API. A confirmation
 * counts only from a platform owner or admin, and is kept once. On PGlite
 * with every migration, and on a real server when
 * IDENTLAYER_TEST_DATABASE_URL is set.
 */
import { randomUUID } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Store } from '@identlayer/core'
import { acceptedApproval } from './contract'
import { createPostgresStore } from './postgres-store'
import { sqlState } from './sql'
import { createTestDatabase, type TestDatabase } from './testing/pglite'
import { createServerTestDatabase } from './testing/server'

const BROKERAGE = '6b7c8d9e-0f1a-4b2c-8d3e-4f5a6b7c8d9e'
const SELF_MADE = '7c8d9e0f-1a2b-4c3d-8e4f-5a6b7c8d9e0f'
const PLATFORM_MADE = '8d9e0f1a-2b3c-4d4e-8f5a-6b7c8d9e0f1a'
const PLATFORM = '9e0f1a2b-3c4d-4e5f-8a6b-7c8d9e0f1a2b'
const OFFICER = '0f1a2b3c-4d5e-4f6a-8b7c-8d9e0f1a2b3c'
const DEV_OWNER = '1a2b3c4d-5e6f-4a7b-8c8d-9e0f1a2b3c4d'
const STAFF = '2b3c4d5e-6f7a-4b8c-8d9e-0f1a2b3c4d5e'
const HASH = 'a'.repeat(64)

function suite(name: string, open: () => Promise<TestDatabase>) {
  describe(name, () => {
    let db: TestDatabase
    let store: Store
    let partyId = ''

    const org = (id: string, slug: string, type: 'brokerage' | 'developer' | 'platform') => ({
      id,
      type,
      name: `Demo ${slug}`,
      slug,
      tradeLicenceNumber: null,
      licensingAuthority: null,
      jurisdictionKind: null,
      goamlOrgReference: null,
      branding: {},
      sectorPackIds: [],
      plan: null,
    })
    const event = (orgId: string, kind: string, actor: string, subjectId = orgId) =>
      store.events.append(orgId, { subjectType: 'organisation', subjectId, kind, actor, summary: 'Demo event', payloadHash: HASH, at: new Date().toISOString(), officerOnly: false })

    beforeEach(async () => {
      db = await open()
      store = createPostgresStore(db.client)
      for (const user of [OFFICER, DEV_OWNER, STAFF]) await db.superuser(`insert into auth.users (id) values ($1::uuid)`, [user])
      await store.organisations.insert(org(BROKERAGE, 'confirm-realty', 'brokerage'))
      await store.organisations.insert(org(SELF_MADE, 'confirm-self-made', 'developer'))
      await store.organisations.insert(org(PLATFORM_MADE, 'confirm-platform-made', 'developer'))
      await store.organisations.insert(org(PLATFORM, 'confirm-platform', 'platform'))
      await store.memberships.insert(BROKERAGE, { userId: OFFICER, role: 'officer', mfaRequired: true })
      /* The officer the accepted approval names: only a person who may decide now shares a buyer file (20261211193000_buyer_file_rows_by_decider.sql). */
      await store.officerApprovals.append(BROKERAGE, acceptedApproval(OFFICER))
      await store.memberships.insert(SELF_MADE, { userId: DEV_OWNER, role: 'owner', mfaRequired: true })
      await store.memberships.insert(PLATFORM, { userId: STAFF, role: 'admin', mfaRequired: true })
      const party = await store.parties.insert(BROKERAGE, { kind: 'individual', displayName: 'Demo Buyer Confirm', residenceCountry: null, nationalityCountry: null, sumsubApplicantId: null, riskRating: null, status: 'invited' })
      partyId = party.id
      await event(SELF_MADE, 'organisation.created', 'system:sign_up')
      await event(PLATFORM_MADE, 'organisation.created', `system:platform`)
    })

    afterEach(async () => {
      await db.close()
    })

    async function share(toOrg: string): Promise<string> {
      const fileId = randomUUID()
      await db.superuser(
        `insert into public.files (id, org_id, kind, subject_type, subject_id, manifest, root_hash, storage_path, created_by) values ($1::uuid, $2::uuid, 'buyer_file', 'party', $3::uuid, '{}'::jsonb, $4, 'files/demo.pdf', $5::uuid)`,
        [fileId, BROKERAGE, partyId, HASH, OFFICER],
      )
      const consent = await event(BROKERAGE, 'consent.recorded', OFFICER, randomUUID())
      try {
        await db.superuser(`insert into public.shares (org_id, file_id, to_org_id, consent_event_hash, shared_by) values ($1::uuid, $2::uuid, $3::uuid, $4, $5::uuid)`, [BROKERAGE, fileId, toOrg, (consent as { hash: string }).hash, OFFICER])
        return 'ok'
      } catch (error) {
        return `${sqlState(error) ?? 'error'} ${error instanceof Error ? error.message : ''}`.trim()
      }
    }

    it('refuses a share to a self-made developer until a platform admin confirms it', async () => {
      expect(await share(PLATFORM_MADE)).toBe('ok')
      expect(await share(SELF_MADE)).toMatch(/^IL002 This developer has not been confirmed/)
      /* The developer's own owner cannot write a confirmation, and one they wrote would not count. */
      expect(await event(SELF_MADE, 'organisation.developer_confirmed', DEV_OWNER).then(() => 'ok', (error: unknown) => sqlState(error) ?? String(error))).toMatch(/IL002/)
      expect(await share(SELF_MADE)).toMatch(/^IL002 This developer has not been confirmed/)
      await event(SELF_MADE, 'organisation.developer_confirmed', STAFF)
      expect(await share(SELF_MADE)).toBe('ok')
      /* Kept once. */
      expect(await event(SELF_MADE, 'organisation.developer_confirmed', STAFF).then(() => 'ok', (error: unknown) => sqlState(error) ?? String(error))).toMatch(/23505/)
    })
  })
}

suite('developer confirmation (PGlite)', createTestDatabase)

const serverUrl = process.env['IDENTLAYER_TEST_DATABASE_URL']
if (serverUrl !== undefined && serverUrl.length > 0) suite('developer confirmation (Postgres server)', () => createServerTestDatabase(serverUrl))
