/**
 * Desk pass (11 December 2026): a desk officer named on /admin/desks decides
 * for a dealer client only once the client's owner has uploaded the
 * supervisor's approval of them and the platform has checked it
 * (deskOfficerApproval.ts, open question 282). On the seeded local store.
 */
import { approvedRowId, type CandidateMatch } from '@identlayer/core'
import { beforeEach, describe, expect, it } from 'vitest'
import { seededHarness, type Harness } from '../../test/harness'
import { buildUserCtx } from '../ctx-factory'
import { DEMO_ORGS } from '../personas'
import {
  approvalsForPlatform,
  assignDeskOfficer,
  deskOfficerForOwner,
  recordDeskOfficerApproval,
  recordMatchDecision,
  reviewOfficerApproval,
  UseCaseError,
  type Ctx,
} from '.'
import { WORDS } from './_words'

const DEALER = DEMO_ORGS.dealer.id
const DESK = DEMO_ORGS.desk.id
const FATIMA = 'user-demo-managed-officer'
const OWNER = 'user-demo-dealer-owner-test'
const PDF = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34, 0x0a, 0x25, 0x25, 0x45, 0x4f, 0x46])
const REFERENCE = 'DEMO-LIST-ENTRY-0282'

let h: Harness
let owner: Ctx
let customerId: string

async function code(promise: Promise<unknown>): Promise<string> {
  try {
    await promise
    return 'ok'
  } catch (error) {
    if (error instanceof UseCaseError) return error.code
    throw error
  }
}

const admin = () => h.as('platform-admin')
const OTHER = 'user-demo-dealer-other'
const desk = () => h.as('managed-officer', DEALER)
const call = (ctx: Ctx) => recordMatchDecision(ctx, { partyId: customerId, listEntryReference: REFERENCE, listEntryHash: 'f'.repeat(64), decision: 'false_positive', reason: 'Demo: another date of birth on the passport.' })
const name = () => assignDeskOfficer(admin(), { managedOrgId: DESK, clientOrgId: DEALER, userId: FATIMA, assignment: 'named', reason: 'Demo: desk officer for the dealer test' })
const upload = (ctx: Ctx = owner) => recordDeskOfficerApproval(ctx, { contentType: 'application/pdf', bytes: PDF, supervisorReference: 'DEMO-MOET-0282' })

beforeEach(async () => {
  h = await seededHarness()
  /* The demo dealer has no owner persona: one for this test, written as the seed writes members. */
  await h.host.store.memberships.insert(DEALER, { userId: OWNER, role: 'owner', mfaRequired: true })
  owner = buildUserCtx(h.base(), { userId: OWNER, orgId: DEALER, role: 'owner', orgType: 'brokerage' })
  const saleId = h.seed.dealer.saleEntityWire
  const party = (await h.host.store.dealParties.list(DEALER)).find((row) => row.dealId === saleId)
  if (party === undefined) throw new Error('The wire sale has no customer')
  customerId = party.partyId
  const match: CandidateMatch = { partyId: customerId, listId: 'demo-list', listVersionHash: 'e'.repeat(64), listEntryRef: REFERENCE, listEntryHash: 'f'.repeat(64), score: 0.84, nameScore: 0.84, band: 'possible', matchedPartyName: 'Demo', matchedEntryName: 'Demo Desk Entry', reasons: [] }
  await h.host.store.screenings.insert(DEALER, { partyId: customerId, listId: 'demo-list', listVersionHash: 'e'.repeat(64), result: 'possible_match', matches: [match] })
})

describe('a named desk officer deciding for a dealer client', () => {
  it('is refused while only /admin names them, and the platform check alone cannot change that', async () => {
    await name()
    expect(await code(call(desk()))).toBe('not_permitted')
    /* Nothing waits for a check, so the platform has nothing to accept. */
    const before = await h.host.store.officerApprovals.list(DEALER)
    expect(await code(reviewOfficerApproval(admin(), { orgId: DEALER, submissionId: before[0]?.id ?? '', outcome: 'approved' }))).toBe('conflict')
    expect(await h.host.store.officerApprovals.list(DEALER)).toEqual(before)
  })

  it('decides once the owner uploads the approval naming them and the platform accepts it; the earlier approval stays on record', async () => {
    await name()
    expect(await deskOfficerForOwner(owner)).toMatchObject({ named: { userId: FATIMA, name: 'Fatima Demo', deskName: DEMO_ORGS.desk.name }, approval: 'not_recorded', mayRecord: true })
    const earlier = await h.host.store.officerApprovals.list(DEALER)

    const { submissionId } = await upload()
    const rows = await h.host.store.officerApprovals.list(DEALER)
    expect(rows.slice(0, earlier.length)).toEqual(earlier)
    expect(rows[rows.length - 1]).toMatchObject({ id: submissionId, userId: FATIMA, kind: 'officer', outsourced: true, moetApprovalReference: 'DEMO-MOET-0282', approvedAt: null })
    expect(await deskOfficerForOwner(owner)).toMatchObject({ approval: 'waiting', mayRecord: false })
    /* Leftovers pass: the platform's check says the upload names an outsourced desk officer and replaces the dealer's approved officer. */
    const check = (await approvalsForPlatform(admin())).find((item) => item.orgId === DEALER)
    expect(check).toMatchObject({ waiting: true, outsourced: true, officerName: 'Fatima Demo', replaces: { officerName: expect.stringContaining('Demo') } })
    expect(check?.replaces?.approvedAt).toBe(earlier.filter((row) => row.kind === 'officer' && row.approvedAt !== null).at(-1)?.approvedAt)
    /* Waiting for the check: nobody decides, the desk officer nor the dealer's own officer. */
    expect(await code(call(desk()))).toBe('blocked')
    expect(await code(call(h.as('dealer-officer')))).toBe('blocked')

    await reviewOfficerApproval(admin(), { orgId: DEALER, submissionId, outcome: 'approved' })
    expect((await h.host.store.officerApprovals.list(DEALER)).map((row) => row.id)).toEqual([...earlier.map((row) => row.id), submissionId, approvedRowId(submissionId)])
    expect(await deskOfficerForOwner(owner)).toMatchObject({ approval: 'approved', mayRecord: false })

    await call(desk())
    const decisions = await h.host.store.matchDecisions.list(DEALER)
    expect(decisions.map((row) => [row.partyId, row.listEntryReference, row.decidedBy])).toContainEqual([customerId, REFERENCE, FATIMA])
    /* The approval names one officer: the dealer's own officer no longer decides. */
    expect(await code(call(h.as('dealer-officer')))).toBe('not_permitted')
    const events = await h.host.store.events.list({ userId: FATIMA, orgId: DESK, role: 'officer', orgType: 'managed_service' }, DEALER)
    expect(events.filter((event) => event.subjectId === submissionId).map((event) => [event.kind, event.actor])).toEqual([
      ['officer_approval.submitted', OWNER],
      ['officer_approval.approved', 'user-demo-platform-admin'],
    ])
  })

  it('stops deciding when the desk assignment ends, though the approval still names them', async () => {
    await name()
    const { submissionId } = await upload()
    await reviewOfficerApproval(admin(), { orgId: DEALER, submissionId, outcome: 'approved' })
    await assignDeskOfficer(admin(), { managedOrgId: DESK, clientOrgId: DEALER, userId: FATIMA, assignment: 'assisting', reason: 'Demo: the desk officer now assists' })
    expect(await code(call(desk()))).toBe('not_permitted')
    expect(await deskOfficerForOwner(owner)).toMatchObject({ named: null, mayRecord: false })
  })

  it('keeps the upload to the owner, refuses it with no desk officer named, while one waits, and once they are approved', async () => {
    expect(await code(upload())).toBe('blocked')
    expect(await deskOfficerForOwner(owner)).toEqual({ named: null, approval: 'not_recorded', returned: false, mayRecord: false })
    await name()
    for (const ctx of [h.as('dealer-officer'), h.as('dealer-sales'), desk(), admin()]) expect(await code(upload(ctx))).toBe('not_permitted')
    expect(await deskOfficerForOwner(h.as('dealer-officer'))).toBeNull()
    expect(await code(recordDeskOfficerApproval(owner, { contentType: 'application/pdf', bytes: new Uint8Array([1, 2, 3]) }))).toBe('invalid_input')
    const { submissionId } = await upload()
    expect(await code(upload())).toBe('conflict')
    await reviewOfficerApproval(admin(), { orgId: DEALER, submissionId, outcome: 'approved' })
    expect(await code(upload())).toBe('conflict')
  })

  it('lets the owner upload again once the platform returns the upload (review pass)', async () => {
    await name()
    const { submissionId } = await upload()
    await reviewOfficerApproval(admin(), { orgId: DEALER, submissionId, outcome: 'returned', reason: 'not_signed' })
    /* A returned upload no longer waits: the owner sees it may upload again, and the upload is taken. */
    expect(await deskOfficerForOwner(owner)).toMatchObject({ approval: 'none', returned: true, mayRecord: true })
    /* Review of the leftovers pass: the check no longer says "until this upload is checked" on an upload already checked and returned. */
    expect((await approvalsForPlatform(admin())).find((item) => item.orgId === DEALER)).toMatchObject({ waiting: false, replaces: null })
    const again = await upload()
    expect(again.submissionId).not.toBe(submissionId)
    expect(await deskOfficerForOwner(owner)).toMatchObject({ approval: 'waiting', returned: false, mayRecord: false })
  })

  it('says nobody decides while an upload naming another officer waits, not that the approved officer still does (leftovers pass)', async () => {
    await name()
    /* An onboarding upload naming another person, waiting for the platform's check (the latest row decides: question 283). */
    await h.host.store.officerApprovals.append(DEALER, { userId: OTHER, kind: 'officer', outsourced: false, moetApprovalReference: 'DEMO-MOET-0302', documentPath: 'demo/other.pdf', approvedAt: null })
    expect(await deskOfficerForOwner(owner)).toMatchObject({ approval: 'other_waiting', returned: false, mayRecord: false })
    expect(await code(call(h.as('dealer-officer')))).toBe('blocked')
  })

  it('names only the desk officer the platform team named: the upload carries no person', async () => {
    await name()
    await recordDeskOfficerApproval(owner, { contentType: 'application/pdf', bytes: PDF, userId: 'user-demo-dealer-sales' } as never)
    const rows = await h.host.store.officerApprovals.list(DEALER)
    expect(rows[rows.length - 1]?.userId).toBe(FATIMA)
  })
})

describe('the owner’s upload reads the approval inside its own write (writes pass)', () => {
  it('waits for a platform check still open, then refuses because the accepted approval already names the desk officer', async () => {
    await name()
    const { submissionId } = await upload()
    const before = (await h.host.store.officerApprovals.list(DEALER)).length
    let release!: () => void
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    /* The platform's acceptance, held open in the store's transaction until the owner's upload has started. */
    const acceptance = h.system.atomically(async () => {
      await gate
      await h.host.store.officerApprovals.append(DEALER, { id: approvedRowId(submissionId), userId: FATIMA, kind: 'officer', outsourced: true, moetApprovalReference: 'DEMO-MOET-0282', documentPath: null, approvedAt: h.now.toISOString() })
    })
    await new Promise((resolve) => setTimeout(resolve, 10))
    const second = upload().then(
      () => 'ok',
      (error: unknown) => (error instanceof UseCaseError ? `${error.code}: ${error.message}` : String(error)),
    )
    await new Promise((resolve) => setTimeout(resolve, 50))
    release()
    await acceptance
    /* Read before the write, the upload saw the waiting row and said so; read inside it, it sees the acceptance. */
    expect(await second).toBe(`conflict: ${WORDS.deskOfficerApproval.alreadyNamed}`)
    expect((await h.host.store.officerApprovals.list(DEALER)).length).toBe(before + 1)
  })
})

describe('a refused upload stores nothing (dbwrites pass)', () => {
  it('checks the approval before the document is stored, so a refusal leaves no file no row names', async () => {
    await name()
    const officerFiles = () => (h.gateways.storage as unknown as { paths(): string[] }).paths().filter((path) => path.startsWith(`uploads/${DEALER}/officer/`))
    const before = officerFiles()
    const { submissionId } = await upload()
    expect(officerFiles().length).toBe(before.length + 1)
    /* Another document while the first waits: refused, and its bytes are not kept. */
    const other = new Uint8Array([...PDF, 0x0a])
    expect(await code(recordDeskOfficerApproval(owner, { contentType: 'application/pdf', bytes: other }))).toBe('conflict')
    expect(officerFiles().length).toBe(before.length + 1)
    /* Accepted: an upload naming the desk officer again is refused, and stores nothing either. */
    await reviewOfficerApproval(admin(), { orgId: DEALER, submissionId, outcome: 'approved' })
    expect(await code(recordDeskOfficerApproval(owner, { contentType: 'application/pdf', bytes: other }))).toBe('conflict')
    expect(officerFiles().length).toBe(before.length + 1)
    /* Every stored officer document is named by an approval row. */
    const named = new Set((await h.host.store.officerApprovals.list(DEALER)).map((row) => row.documentPath))
    for (const path of officerFiles()) expect(named.has(path), path).toBe(true)
  })
})
