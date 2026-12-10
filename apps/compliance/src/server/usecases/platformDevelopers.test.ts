/**
 * Confirming a developer that signed itself up (hardening, open question
 * 144): it is listed for the platform team, offered to no brokerage and
 * refused a share until a platform owner or admin confirms it with a written
 * reason; then it is offered and accepted. Nobody else can confirm it, and it
 * is confirmed once. Local mode; the database's own refusal is tested in
 * developer-confirmation.postgres.test.ts.
 */
import type { EventRecord } from '@identlayer/core'
import { beforeEach, describe, expect, it } from 'vitest'
import { seededHarness, type Harness } from '../../test/harness'
import { buildUserCtx } from '../ctx-factory'
import { DEMO_ORGS } from '../personas'
import { buyerFilesForParty, confirmDeveloper, createOrganisationForPlatform, developersForPlatform, issueBuyerFile, shareBuyerFile, signUpOrganisation, UseCaseError } from './index'

const REALTY = DEMO_ORGS.realty.id
const REASON = 'Demo licence checked against the regulator register'

async function code(work: () => Promise<unknown>): Promise<string> {
  try {
    await work()
    return 'ok'
  } catch (error) {
    if (error instanceof UseCaseError) return error.code
    throw error
  }
}

let h: Harness
beforeEach(async () => {
  h = await seededHarness()
})

async function signedUpDeveloper(name = 'Demo Creek Developments') {
  const { orgId, userId } = await signUpOrganisation(
    { system: h.system, accounts: h.gateways.accounts, now: h.now },
    { name: 'Demo Creek Owner', email: `demo.${name.length}.creek@example.test`, organisationName: name, organisationKind: 'developer' },
  )
  return { orgId, userId }
}

describe('developers that signed themselves up', () => {
  it('wait for the platform team, then are offered and accepted once confirmed', async () => {
    const { orgId } = await signedUpDeveloper()
    const { orgId: made } = await createOrganisationForPlatform(h.as('platform-admin'), { type: 'developer', name: 'Demo Towers', ownerName: 'Demo Towers Owner', ownerEmail: 'demo.towers@example.test' })
    const listed = await developersForPlatform(h.as('platform-admin'))
    expect(listed.map((row) => row.orgId)).toEqual([orgId])
    expect(listed[0]).toMatchObject({ name: 'Demo Creek Developments', confirmed: null, members: 1 })
    expect(listed.map((row) => row.orgId)).not.toContain(made)

    const dealId = h.seed.deals.cleared
    const partyId = (await h.host.store.dealParties.list(REALTY, { dealId, side: 'buyer' }))[0]?.partyId
    if (partyId === undefined) throw new Error('The seed should have a buyer on the cleared deal')
    const issued = await issueBuyerFile(h.as('officer'), { dealId, partyId })
    expect((await buyerFilesForParty(h.as('officer'), { partyId })).developers.map((org) => org.id)).not.toContain(orgId)
    expect(await code(() => shareBuyerFile(h.as('officer'), { fileId: issued.file.id, toOrgId: orgId }))).toBe('invalid_input')

    expect(await confirmDeveloper(h.as('platform-admin'), { orgId, reason: REASON })).toEqual({ orgId })
    expect(await code(() => confirmDeveloper(h.as('platform-admin'), { orgId, reason: REASON }))).toBe('conflict')
    const after = await developersForPlatform(h.as('platform-admin'))
    expect(after[0]?.confirmed).toMatchObject({ by: 'user-demo-platform-admin' })

    expect((await buyerFilesForParty(h.as('officer'), { partyId })).developers.map((org) => org.id)).toContain(orgId)
    expect(await shareBuyerFile(h.as('officer'), { fileId: issued.file.id, toOrgId: orgId })).toMatchObject({ share: { toOrgId: orgId } })

    /* On both chains, with the reason kept as a hash only. */
    const platform = (await h.host.store.organisations.list({ type: 'platform' }))[0]
    if (platform === undefined) throw new Error('No platform organisation')
    const reader = (await h.host.store.memberships.list(platform.id)).find((row) => row.role === 'owner' || row.role === 'admin')
    const onPlatform = (await h.host.store.events.list({ userId: reader!.userId, orgId: platform.id, role: reader!.role, orgType: 'platform' }, platform.id)) as EventRecord[]
    expect(onPlatform.filter((event) => event.kind === 'platform.developer_confirmed').map((event) => event.subjectId)).toEqual([orgId])
    expect(JSON.stringify(onPlatform)).not.toContain('regulator register')
  })

  it('nobody but a platform owner or admin lists or confirms, and a brokerage or platform-made developer cannot be confirmed', async () => {
    const { orgId, userId } = await signedUpDeveloper()
    const { orgId: made } = await createOrganisationForPlatform(h.as('platform-admin'), { type: 'developer', name: 'Demo Towers', ownerName: 'Demo Towers Owner', ownerEmail: 'demo.towers@example.test' })
    for (const persona of ['officer', 'owner', 'developer-owner', 'managed-officer'] as const) {
      expect(await code(() => developersForPlatform(h.as(persona))), persona).toBe('not_permitted')
      expect(await code(() => confirmDeveloper(h.as(persona), { orgId, reason: REASON })), persona).toBe('not_permitted')
    }
    expect(await code(() => confirmDeveloper(buildUserCtx(h.base(), { userId, orgId, role: 'owner', orgType: 'developer' }), { orgId, reason: REASON }))).toBe('not_permitted')
    expect(await code(() => confirmDeveloper(h.as('platform-admin'), { orgId, reason: 'short' }))).toBe('invalid_input')
    expect(await code(() => confirmDeveloper(h.as('platform-admin'), { orgId: made, reason: REASON }))).toBe('not_found')
    expect(await code(() => confirmDeveloper(h.as('platform-admin'), { orgId: REALTY, reason: REASON }))).toBe('not_found')
    expect(await code(() => confirmDeveloper(h.as('platform-admin'), { orgId: 'org-none', reason: REASON }))).toBe('not_found')
    /* An event the developer's own owner writes on its chain is not a confirmation. */
    await h.host.store.events.append(orgId, { subjectType: 'organisation', subjectId: orgId, kind: 'organisation.developer_confirmed', actor: userId, summary: 'Developer confirmed by the platform team', payloadHash: '0'.repeat(64), at: h.now.toISOString(), officerOnly: false })
    expect((await developersForPlatform(h.as('platform-admin')))[0]?.confirmed).toBeNull()
  })
})
