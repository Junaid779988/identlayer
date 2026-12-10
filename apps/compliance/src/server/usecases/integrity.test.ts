/**
 * Multi-step writes (integrity pass, 10 December 2026), in local mode. Each
 * case is a write of several rows where a failure, or a second request at the
 * same moment, left a state no rule allows:
 *
 *  1. Two requests for emergency access at the same moment were both granted.
 *  2. The inspection pack left out the reads made under emergency access,
 *     though they are part of the access log an inspector asks for.
 *  3. Naming a new officer: when the approval row after the membership
 *     failed, the person stayed an officer of the organisation with no
 *     approval, and their account stayed behind.
 *  4. Sign-up: when the organisation could not be set up, the person's
 *     account stayed behind with no organisation.
 *  5. Taking a person back out of the accounts gateway was tried once and a
 *     failure was dropped. Now it is tried again, and recorded for an
 *     operator (system.operatorTasks) when it still fails.
 *
 * The same cases on Postgres, where the steps run in one transaction:
 * ../integrity.postgres.test.ts.
 */
import { approvedRowId, EMERGENCY_ACCESS_GRANTED_EVENT, readZip, type Caller, type Store } from '@identlayer/core'
import { beforeEach, describe, expect, it } from 'vitest'
import { seededHarness, type Harness } from '../../test/harness'
import { buildUserCtx } from '../ctx-factory'
import type { AccountsGateway } from '../gateways/types'
import { DEMO_ORGS } from '../personas'
import {
  chooseSector,
  downloadInspectionPack,
  emergencyRecordForPlatform,
  exportInspectionPack,
  inspectionPackForOfficer,
  requestEmergencyAccess,
  saveOrganisationDetails,
  signUpOrganisation,
  submitOfficerApproval,
  UseCaseError,
  type Ctx,
} from './index'

const REALTY = DEMO_ORGS.realty.id
const REASON = 'Demo owner asked us to check a stuck filing'
const PDF = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34, 0x0a, 0x25, 0x25, 0x45, 0x4f, 0x46])
const OFFICER_EMAIL = 'officer@demo-integrity.test'

let h: Harness
beforeEach(async () => {
  h = await seededHarness()
  h.host.setNow(h.now)
})

async function code(promise: Promise<unknown>): Promise<string> {
  try {
    await promise
    return 'ok'
  } catch (error) {
    return error instanceof UseCaseError ? error.code : 'error'
  }
}

describe('one live emergency access grant per person per organisation', () => {
  it('six requests at the same moment give one grant, one granted event and five conflicts', async () => {
    const admin = h.as('platform-admin')
    const outcomes = await Promise.all(Array.from({ length: 6 }, () => code(requestEmergencyAccess(admin, { orgId: REALTY, reason: REASON, hours: 1 }))))
    expect(outcomes.filter((outcome) => outcome === 'ok')).toHaveLength(1)
    expect(outcomes.filter((outcome) => outcome === 'conflict')).toHaveLength(5)
    expect(await h.host.store.emergencyAccess.list(REALTY)).toHaveLength(1)
    const officer: Caller = { userId: 'user-demo-officer', orgId: REALTY, role: 'officer', orgType: 'brokerage' }
    expect((await h.host.store.events.list(officer, REALTY)).filter((event) => event.kind === EMERGENCY_ACCESS_GRANTED_EVENT)).toHaveLength(1)
  })
})

describe('the inspection pack holds the reads made under emergency access', () => {
  async function packEntry(ctx: Ctx, packId: string, path: string): Promise<unknown> {
    const zip = await downloadInspectionPack(ctx, { packId, format: 'zip' })
    const entry = readZip(zip.bytes).find((item) => item.path === path)
    if (entry === undefined) throw new Error(`${path} is not in the pack`)
    return JSON.parse(new TextDecoder().decode(entry.bytes))
  }

  it('lists each read beside the reads of issued files, with the grant it was made under, and no report content', async () => {
    const admin = h.as('platform-admin')
    const grant = await requestEmergencyAccess(admin, { orgId: REALTY, reason: REASON, hours: 1 })
    await emergencyRecordForPlatform(admin, { grantId: grant.grantId })

    const officer = h.as('officer')
    const exported = await exportInspectionPack(officer, { from: '2026-11-01', to: '2026-12-09', scope: 'all' })
    const log = (await packEntry(officer, exported.packId, 'record/access-log.json')) as Array<Record<string, unknown>>
    const emergency = log.filter((row) => row['kind'] === 'emergency_read')
    expect(emergency.length).toBeGreaterThan(0)
    expect(emergency.some((row) => row['subjectType'] === 'report_list')).toBe(true)
    for (const row of emergency) {
      expect(row).toMatchObject({ emergencyAccessId: grant.grantId, viewerOrgId: DEMO_ORGS.platform.id, grant: { reason: REASON, expiresAt: grant.expiresAt } })
      expect(typeof row['viewer']).toBe('string')
    }
    expect(log.filter((row) => row['kind'] === 'file_read').length + emergency.length).toBe(log.length)
    /* What was read is named by kind and id only: no report type, state, grounds or payload. */
    expect(JSON.stringify(emergency)).not.toMatch(/grounds|payload|narrative|"type"|"status"/i)

    const view = await inspectionPackForOfficer(officer, { packId: exported.packId })
    expect(view.index?.accessLog).toBe(log.length)
    expect(view.index?.emergencyReads).toBe(emergency.length)
  })

  it('a pack of selected deals keeps the reads of the whole record and drops reads of other records', async () => {
    const admin = h.as('platform-admin')
    const grant = await requestEmergencyAccess(admin, { orgId: REALTY, reason: REASON, hours: 1 })
    const reader = admin.emergencyReader!(REALTY)
    const caller: Caller = { userId: 'user-demo-platform-admin', orgId: DEMO_ORGS.platform.id, role: 'admin', orgType: 'platform' }
    const reports = await reader.reports.list(caller, REALTY)
    const [one] = reports
    if (one === undefined) throw new Error('The seed should have a report')
    await reader.reports.get(caller, REALTY, one.id)

    const officer = h.as('officer')
    const deals = await h.host.store.deals.list(REALTY)
    const other = deals.find((deal) => deal.id !== one.dealId)
    if (other === undefined) throw new Error('The seed should have another deal')
    const exported = await exportInspectionPack(officer, { from: '2026-11-01', to: '2026-12-09', scope: 'selected', dealIds: [other.id], partyIds: [] })
    const log = (await packEntry(officer, exported.packId, 'record/access-log.json')) as Array<Record<string, unknown>>
    const emergency = log.filter((row) => row['kind'] === 'emergency_read')
    expect(emergency.some((row) => row['subjectType'] === 'report_list' && row['emergencyAccessId'] === grant.grantId)).toBe(true)
    expect(emergency.some((row) => row['subjectType'] === 'report' && row['subjectId'] === one.id)).toBe(false)
  })

  it('nobody outside compliance can open the pack, so nobody else reads that an emergency read touched a report', async () => {
    const admin = h.as('platform-admin')
    const grant = await requestEmergencyAccess(admin, { orgId: REALTY, reason: REASON, hours: 1 })
    await emergencyRecordForPlatform(admin, { grantId: grant.grantId })
    const exported = await exportInspectionPack(h.as('officer'), { from: '2026-11-01', to: '2026-12-09', scope: 'all' })
    for (const persona of ['agent', 'agent-2', 'viewer', 'developer-owner', 'platform-admin'] as const) {
      expect(await code(downloadInspectionPack(h.as(persona), { packId: exported.packId, format: 'zip' })), persona).not.toBe('ok')
      expect(await code(inspectionPackForOfficer(h.as(persona), { packId: exported.packId })), persona).not.toBe('ok')
    }
    /* Officers of other organisations and the desk's officer (not named for Demo Realty) see nothing of another organisation's pack. */
    for (const persona of ['dealer-officer', 'csp-officer', 'auditors-officer', 'managed-officer', 'developer-member'] as const) {
      expect(await code(downloadInspectionPack(h.as(persona), { packId: exported.packId, format: 'zip' })), persona).not.toBe('ok')
      expect(await code(inspectionPackForOfficer(h.as(persona), { packId: exported.packId })), persona).not.toBe('ok')
    }
    /* The deputy, named in the organisation, can, and so can the owner (brief 5: the owner exports the inspection pack). */
    expect(await code(downloadInspectionPack(h.as('deputy'), { packId: exported.packId, format: 'zip' }))).toBe('ok')
    expect(await code(downloadInspectionPack(h.as('owner'), { packId: exported.packId, format: 'zip' }))).toBe('ok')
  })
})

/* Naming a new officer ------------------------------------------------------ */

interface Brokerage {
  orgId: string
  owner: Caller
}

async function newBrokerage(): Promise<Brokerage> {
  const { orgId, userId } = await signUpOrganisation({ system: h.system, accounts: h.gateways.accounts, now: h.now }, { name: 'Demo Integrity Owner', email: 'owner@demo-integrity.test', organisationName: 'Demo Integrity Brokerage' })
  const owner: Caller = { userId, orgId, role: 'owner', orgType: 'brokerage' }
  const ctx = buildUserCtx(h.base(), owner)
  await saveOrganisationDetails(ctx, { name: 'Demo Integrity Brokerage', tradeLicenceNumber: 'DEMO-TL-9401', licensingAuthority: 'Demo Licensing Authority', jurisdictionKind: 'mainland' })
  await chooseSector(ctx, { sectorPackId: 'ae.real_estate' })
  return { orgId, owner }
}

/** The bare store with one collection's writes failing. */
function failing(store: Store, fault: Partial<{ approvals: boolean; removeMembership: boolean }>): Store {
  return {
    ...store,
    officerApprovals: fault.approvals ? { ...store.officerApprovals, append: async () => Promise.reject(new Error('Demo database is down')) } : store.officerApprovals,
    memberships: fault.removeMembership ? { ...store.memberships, remove: async () => Promise.reject(new Error('Demo database is down')) } : store.memberships,
  }
}

function accountsWith(fault: { removeFails?: boolean }, calls: string[]): AccountsGateway {
  const real = h.gateways.accounts
  return {
    ...real,
    create: async (input) => (calls.push('create'), real.create(input)),
    remove: async (userId) => {
      calls.push('remove')
      if (fault.removeFails) throw new Error('Demo accounts service is down')
      return real.remove(userId)
    },
  }
}

const submitNew = (ctx: Ctx) =>
  submitOfficerApproval(ctx, { officer: { kind: 'new', name: 'Demo Integrity Officer', email: OFFICER_EMAIL }, contentType: 'application/pdf', bytes: PDF, supervisorReference: 'DEMO-MOET-9401' })

describe('naming a new officer when a later step fails', () => {
  it('when the approval row cannot be written, the person is not left an officer and their account is taken back', async () => {
    const { orgId, owner } = await newBrokerage()
    const calls: string[] = []
    const ctx = buildUserCtx({ ...h.base(), store: failing(h.host.store, { approvals: true }), gateways: { ...h.gateways, accounts: accountsWith({}, calls) } }, owner)

    expect(await code(submitNew(ctx))).toBe('error')
    expect(calls).toEqual(['create', 'remove'])
    expect(await h.gateways.accounts.findByEmail(OFFICER_EMAIL)).toBeNull()
    expect((await h.host.store.memberships.list(orgId)).map((row) => row.role)).toEqual(['owner'])
    expect(await h.host.store.officerApprovals.list(orgId)).toEqual([])
    const events = await h.host.store.events.list(owner, orgId)
    expect(events.filter((event) => event.kind === 'membership.added')).toHaveLength(1)
    expect(await h.system.operatorTasks()).toEqual([])

    /* Nothing is left in the way: the owner names the same person again. */
    expect(await code(submitNew(buildUserCtx(h.base(), owner)))).toBe('ok')
    expect((await h.host.store.memberships.list(orgId)).map((row) => row.role).sort()).toEqual(['officer', 'owner'])
  })

  it('tries taking the account back three times, then records it for an operator', async () => {
    const { orgId, owner } = await newBrokerage()
    const calls: string[] = []
    const ctx = buildUserCtx({ ...h.base(), store: failing(h.host.store, { approvals: true }), gateways: { ...h.gateways, accounts: accountsWith({ removeFails: true }, calls) } }, owner)

    expect(await code(submitNew(ctx))).toBe('error')
    expect(calls).toEqual(['create', 'remove', 'remove', 'remove'])
    /* The membership is gone even though the account could not be removed. */
    expect((await h.host.store.memberships.list(orgId)).map((row) => row.role)).toEqual(['owner'])
    const invited = await h.gateways.accounts.findByEmail(OFFICER_EMAIL)
    const tasks = await h.system.operatorTasks()
    expect(tasks).toEqual([expect.objectContaining({ kind: 'remove_account', userId: invited?.userId, at: h.now.toISOString() })])
  })

  it('in local mode the transaction takes the membership back: nothing needs removing and no operator task is written', async () => {
    const { orgId, owner } = await newBrokerage()
    const calls: string[] = []
    const ctx = buildUserCtx({ ...h.base(), store: failing(h.host.store, { approvals: true, removeMembership: true }), gateways: { ...h.gateways, accounts: accountsWith({}, calls) } }, owner)

    expect(await code(submitNew(ctx))).toBe('error')
    /* memberships.remove fails here, and was never needed. */
    expect((await h.host.store.memberships.list(orgId)).map((row) => row.role)).toEqual(['owner'])
    expect(calls).toEqual(['create', 'remove'])
    expect(await h.system.operatorTasks()).toEqual([])
  })

  it('without a transaction, when the membership cannot be taken out either, that is recorded for an operator too', async () => {
    const { orgId, owner } = await newBrokerage()
    const calls: string[] = []
    const system = { ...h.system, atomically: <T>(fn: () => Promise<T>) => fn() }
    const ctx = buildUserCtx({ ...h.base(), system, store: failing(h.host.store, { approvals: true, removeMembership: true }), gateways: { ...h.gateways, accounts: accountsWith({}, calls) } }, owner)

    expect(await code(submitNew(ctx))).toBe('error')
    const kinds = (await h.system.operatorTasks()).map((task) => task.kind).sort()
    expect(kinds).toEqual(['remove_account', 'remove_membership'])
    /* The account stays while its membership does: removing it would leave a membership with nobody behind it. */
    expect(calls).toEqual(['create'])
    expect((await h.host.store.memberships.list(orgId)).map((row) => row.role).sort()).toEqual(['officer', 'owner'])
  })
})

/* Sign-up ------------------------------------------------------------------- */

describe('sign-up when the organisation cannot be set up', () => {
  it('takes the new account back, so nobody is left without an organisation', async () => {
    const calls: string[] = []
    const system = { ...h.system, addFirstOwner: async () => Promise.reject(new Error('Demo database is down')) }
    expect(await code(signUpOrganisation({ system, accounts: accountsWith({}, calls), now: h.now }, { name: 'Demo Lost Owner', email: 'lost@demo-integrity.test', organisationName: 'Demo Lost Brokerage' }))).toBe('error')
    expect(calls).toEqual(['create', 'remove'])
    expect(await h.gateways.accounts.findByEmail('lost@demo-integrity.test')).toBeNull()
    /* And no organisation is left with no members: the local store's transaction took it back. */
    expect((await h.host.store.organisations.list()).filter((org) => org.name === 'Demo Lost Brokerage')).toEqual([])
  })

  it('a refused owner membership takes the account back too, and a failure to remove it is recorded for an operator', async () => {
    const calls: string[] = []
    const system = { ...h.system, addFirstOwner: async () => 'refused' as const }
    expect(await code(signUpOrganisation({ system, accounts: accountsWith({ removeFails: true }, calls), now: h.now }, { name: 'Demo Lost Owner', email: 'lost@demo-integrity.test', organisationName: 'Demo Lost Brokerage' }))).toBe('conflict')
    expect(calls).toEqual(['create', 'remove', 'remove', 'remove'])
    expect((await h.system.operatorTasks()).map((task) => task.kind)).toEqual(['remove_account'])
    expect((await h.host.store.organisations.list()).filter((org) => org.name === 'Demo Lost Brokerage')).toEqual([])
  })

  it('a failure to make the account leaves no organisation behind either', async () => {
    const accounts: AccountsGateway = { ...h.gateways.accounts, create: async () => Promise.reject(new Error('Demo accounts service is down')) }
    expect(await code(signUpOrganisation({ system: h.system, accounts, now: h.now }, { name: 'Demo Lost Owner', email: 'lost@demo-integrity.test', organisationName: 'Demo Lost Brokerage' }))).toBe('error')
    expect((await h.host.store.organisations.list()).filter((org) => org.name === 'Demo Lost Brokerage')).toEqual([])
  })
})

/* One waiting officer approval ---------------------------------------------- */

describe('one officer approval waiting for its check per organisation', () => {
  it('six uploads for the current officer at the same moment give one waiting upload, one event and five conflicts', async () => {
    const { orgId, owner } = await newBrokerage()
    const ctx = buildUserCtx(h.base(), owner)
    const first = await submitNew(ctx)
    /* The platform returns it, so the officer step is open again for the named officer. */
    await h.system.recordOfficerApprovalCheck({ orgId, submissionId: first.submissionId, outcome: 'returned', reason: 'unreadable', actorUserId: 'user-demo-platform-admin', at: h.now })
    const before = (await h.host.store.officerApprovals.list(orgId)).length
    const upload = () => submitOfficerApproval(buildUserCtx(h.base(), owner), { officer: { kind: 'current' }, contentType: 'application/pdf', bytes: PDF, supervisorReference: 'DEMO-MOET-9402' })
    const outcomes = await Promise.all(Array.from({ length: 6 }, () => code(upload())))
    expect(outcomes.filter((outcome) => outcome === 'ok')).toHaveLength(1)
    expect(outcomes.filter((outcome) => outcome === 'conflict')).toHaveLength(5)
    expect((await h.host.store.officerApprovals.list(orgId)).length).toBe(before + 1)
    const submitted = (await h.host.store.events.list(owner, orgId)).filter((event) => event.kind === 'officer_approval.submitted')
    expect(submitted).toHaveLength(2)
  })

  it('the platform accepting and returning the same upload at the same moment records one outcome, never both', async () => {
    const { orgId, owner } = await newBrokerage()
    const { submissionId } = await submitNew(buildUserCtx(h.base(), owner))
    const check = (outcome: 'approved' | 'returned') =>
      h.system.recordOfficerApprovalCheck({ orgId, submissionId, outcome, reason: outcome === 'returned' ? 'unreadable' : null, actorUserId: 'user-demo-platform-admin', at: h.now })
    const outcomes = await Promise.all([check('approved'), check('returned'), check('returned'), check('approved')])
    expect(outcomes.filter((outcome) => outcome === 'recorded')).toHaveLength(1)
    expect(outcomes.filter((outcome) => outcome === 'conflict')).toHaveLength(3)
    const accepted = (await h.host.store.officerApprovals.list(orgId)).filter((row) => row.id === approvedRowId(submissionId)).length
    const returned = (await h.host.store.events.list(owner, orgId)).filter((event) => event.subjectId === submissionId && event.kind.startsWith('officer_approval.returned.')).length
    expect(accepted + returned).toBe(1)
  })

  it('two owners naming two new people at the same moment: one is named, the other is refused and their account taken back', async () => {
    const { orgId, owner } = await newBrokerage()
    const second: Caller = { ...owner, userId: 'user-demo-second-owner' }
    await h.host.store.memberships.insert(orgId, { userId: second.userId, role: 'owner', mfaRequired: true })
    const name = (who: Caller, email: string) =>
      submitOfficerApproval(buildUserCtx(h.base(), who), { officer: { kind: 'new', name: 'Demo Racing Officer', email }, contentType: 'application/pdf', bytes: PDF })
    const outcomes = await Promise.all([code(name(owner, 'first@demo-integrity.test')), code(name(second, 'second@demo-integrity.test'))])
    expect(outcomes.sort()).toEqual(['conflict', 'ok'])
    expect((await h.host.store.officerApprovals.list(orgId)).filter((row) => row.kind === 'officer')).toHaveLength(1)
    /* One officer, not two, and the refused person's account is gone. */
    expect((await h.host.store.memberships.list(orgId)).filter((row) => row.role === 'officer')).toHaveLength(1)
    const left = [await h.gateways.accounts.findByEmail('first@demo-integrity.test'), await h.gateways.accounts.findByEmail('second@demo-integrity.test')]
    expect(left.filter((account) => account !== null)).toHaveLength(1)
  })
})
