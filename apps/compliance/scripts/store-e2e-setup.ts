/**
 * Prepares a throwaway Postgres database for the supabase-mode end to end
 * specs (e2e/store.spec.ts, e2e/second-factor.spec.ts). Never point it at a
 * Supabase project: it drops and creates a database.
 *
 *   STORE_E2E_ADMIN_URL   superuser connection to a throwaway server on this
 *                         computer, for example the one `DB_TEST_KEEP=1
 *                         scripts/db-test.sh` leaves running
 *   STORE_E2E_DATABASE    the database to create from the migrations (replaced)
 *   IDENTLAYER_FAKE_AUTH_FILE  optional: also write the demo people below to
 *                         the fake sign-in provider's file, and add them and
 *                         their brokerage to the database
 *
 * Prints the SUPABASE_DB_URL to start the app with.
 */
import fs from 'node:fs'
import path from 'node:path'
import { approvedRowId, invitationEmailHash, invitationExpiry, invitationTokenHash } from '@identlayer/core'
import { createPostgresInvitations, createPostgresStore } from '@identlayer/db'
import { createPostgresClient } from '@identlayer/db/driver'
import { createMigratedDatabase } from '@identlayer/db/testing'
import type { FakeAuthState } from '../src/server/auth/fake-provider'

/** The made-up people the second-factor spec signs in as. The password is not a secret: it opens a throwaway database on this computer only. */
export const STORE_E2E_PASSWORD = 'demo password for a throwaway database'
export const STORE_E2E_ORG = 'a1b2c3d4-0000-4000-8000-00000000e2e1'
export const STORE_E2E_PEOPLE = {
  owner: { id: 'a1b2c3d4-0000-4000-8000-00000000e2e5', email: 'owner@demo-store.test', displayName: 'Demo Store Owner', role: 'owner' },
  officer: { id: 'a1b2c3d4-0000-4000-8000-00000000e2e2', email: 'officer@demo-store.test', displayName: 'Demo Store Officer', role: 'officer' },
  agent: { id: 'a1b2c3d4-0000-4000-8000-00000000e2e3', email: 'agent@demo-store.test', displayName: 'Demo Store Agent', role: 'agent' },
} as const
const SUBMISSION = 'a1b2c3d4-0000-4000-8000-00000000e2e4'
/**
 * The owner's authenticator app, already set up, so the spec can give the
 * owner's code without a screen to read it from. Not a secret: it opens a
 * made-up person on a throwaway database on this computer only.
 */
export const STORE_E2E_OWNER_TOTP = 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP'

/**
 * A second brokerage, whose owner has invited the agent above to be its admin
 * (screens pass): the agent signs in at aal1 (an agent needs no second factor)
 * and accepts, so the spec can follow the supabase-mode branch of
 * acceptInvitationAction to the set-up step in a browser. The owner exists in
 * the database only (they never sign in). The token stands in for the one an
 * email would carry: the app stores only its hash (invitationTokenHash), and
 * in supabase mode the email goes to Resend, which this throwaway run has no
 * key for. Not a secret: it opens a made-up invitation on this computer only.
 */
export const STORE_E2E_SECOND_ORG = 'a1b2c3d4-0000-4000-8000-00000000e2e6'
const SECOND_ORG_OWNER = { id: 'a1b2c3d4-0000-4000-8000-00000000e2e7', email: 'owner@demo-store-two.test', displayName: 'Demo Store Two Owner' } as const
export const STORE_E2E_INVITATION_TOKEN = 'DemoStoreTwoAdminInvitationForTheAgent00001'

function required(name: string): string {
  const value = process.env[name]
  if (value === undefined || value.trim() === '') throw new Error(`Set ${name}`)
  return value.trim()
}

async function main(): Promise<void> {
  const adminUrl = required('STORE_E2E_ADMIN_URL')
  const host = new URL(adminUrl).hostname
  if (host !== '127.0.0.1' && host !== 'localhost') throw new Error('STORE_E2E_ADMIN_URL must be a server on this computer')
  const url = await createMigratedDatabase(adminUrl, required('STORE_E2E_DATABASE'))
  const fakeFile = process.env['IDENTLAYER_FAKE_AUTH_FILE']
  if (fakeFile !== undefined && fakeFile.trim() !== '') {
    const client = createPostgresClient(url, { max: 1 })
    try {
      const people = Object.values(STORE_E2E_PEOPLE)
      await client.transaction(async (tx) => {
        /* As Supabase Auth keeps them: the email, and the name in the metadata (the accounts gateway reads both). */
        for (const person of [...people, SECOND_ORG_OWNER]) {
          await tx.query(`insert into auth.users (id, email, raw_user_meta_data) values ($1::uuid, $2, jsonb_build_object('display_name', $3::text))`, [person.id, person.email, person.displayName])
        }
      })
      const store = createPostgresStore(client)
      await store.organisations.insert({
        id: STORE_E2E_ORG,
        type: 'brokerage',
        name: 'Demo Store Brokerage',
        slug: 'demo-store-brokerage',
        tradeLicenceNumber: 'DEMO-TL-E2E1',
        licensingAuthority: 'Demo Licensing Authority',
        jurisdictionKind: 'mainland',
        goamlOrgReference: null,
        branding: {},
        sectorPackIds: ['ae.real_estate'],
        plan: null,
      })
      for (const person of people) await store.memberships.insert(STORE_E2E_ORG, { userId: person.id, role: person.role, mfaRequired: person.role !== 'agent' })
      const approval = { userId: STORE_E2E_PEOPLE.officer.id, kind: 'officer' as const, outsourced: false, moetApprovalReference: 'DEMO-MOET-E2E1', documentPath: `uploads/${STORE_E2E_ORG}/officer/demo.pdf` }
      await store.officerApprovals.append(STORE_E2E_ORG, { id: SUBMISSION, ...approval, approvedAt: null })
      await store.officerApprovals.append(STORE_E2E_ORG, { id: approvedRowId(SUBMISSION), ...approval, approvedAt: new Date().toISOString() })
      await store.organisations.insert({
        id: STORE_E2E_SECOND_ORG,
        type: 'brokerage',
        name: 'Demo Store Two Brokerage',
        slug: 'demo-store-two-brokerage',
        tradeLicenceNumber: 'DEMO-TL-E2E2',
        licensingAuthority: 'Demo Licensing Authority',
        jurisdictionKind: 'mainland',
        goamlOrgReference: null,
        branding: {},
        sectorPackIds: ['ae.real_estate'],
        plan: null,
      })
      await store.memberships.insert(STORE_E2E_SECOND_ORG, { userId: SECOND_ORG_OWNER.id, role: 'owner', mfaRequired: true })
      const sent = await createPostgresInvitations(() => client).create({
        orgId: STORE_E2E_SECOND_ORG,
        emailHash: invitationEmailHash(STORE_E2E_PEOPLE.agent.email),
        role: 'admin',
        tokenHash: invitationTokenHash(STORE_E2E_INVITATION_TOKEN),
        invitedBy: SECOND_ORG_OWNER.id,
        seatLimit: null,
        expiresAt: invitationExpiry(new Date()),
      }, new Date())
      if (sent.result !== 'created') throw new Error(`The demo invitation was not written (${sent.result})`)
    } finally {
      await client.close()
    }
    const state: FakeAuthState = {
      users: Object.values(STORE_E2E_PEOPLE).map((person) => ({
        id: person.id,
        email: person.email,
        password: STORE_E2E_PASSWORD,
        displayName: person.displayName,
        totp: person.role === 'owner' ? { factorId: 'demo-store-owner-factor', secret: STORE_E2E_OWNER_TOTP, verified: true } : null,
      })),
      sessions: {},
    }
    /* A fresh checkout has no data directory for the run yet. */
    fs.mkdirSync(path.dirname(fakeFile), { recursive: true })
    fs.writeFileSync(fakeFile, JSON.stringify(state, null, 2), 'utf8')
  }
  console.log(url)
}

if (process.argv[1]?.endsWith('store-e2e-setup.ts')) {
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error)
    process.exit(1)
  })
}
