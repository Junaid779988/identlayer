/**
 * Store pass (11 December 2026): the officer approval uploads check the
 * approval state under the organisation's decider lock before any write, and
 * a desk upload stores its document only once the store has accepted its row
 * (question 126: nothing can remove a stored file). On the seeded local store.
 */
import { OfficerApprovalWaitingError, sha256Hex, type OfficerApprovalRow } from '@identlayer/core'
import { beforeEach, describe, expect, it } from 'vitest'
import { seededHarness, type Harness } from '../../test/harness'
import { buildUserCtx } from '../ctx-factory'
import { DEMO_ORGS } from '../personas'
import {
  assignDeskOfficer,
  chooseSector,
  recordDeskOfficerApproval,
  reviewOfficerApproval,
  saveOrganisationDetails,
  signUpOrganisation,
  submitOfficerApproval,
  UseCaseError,
  type Ctx,
} from '.'
import { WORDS } from './_words'
import { recordUnclaimedDocument, UNCLAIMED_DOCUMENT_EVENT, unclaimedDocumentHash } from './_storedDocument'

const PDF = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34, 0x0a, 0x25, 0x25, 0x45, 0x4f, 0x46])
const DEALER = DEMO_ORGS.dealer.id
const DESK = DEMO_ORGS.desk.id
const FATIMA = 'user-demo-managed-officer'
const DEALER_OWNER = 'user-demo-dealer-owner-order'

let h: Harness

beforeEach(async () => {
  h = await seededHarness()
})

async function outcome(promise: Promise<unknown>): Promise<string> {
  try {
    await promise
    return 'ok'
  } catch (error) {
    return error instanceof UseCaseError ? `${error.code}: ${error.message}` : error instanceof Error ? error.message : String(error)
  }
}

const storedPaths = () => (h.gateways.storage as unknown as { paths(): string[] }).paths()
const documentPath = (orgId: string, bytes: Uint8Array) => `uploads/${orgId}/officer/${sha256Hex(bytes)}.pdf`
/** A different PDF each time, so each upload has its own path. */
const pdf = (n: number) => new Uint8Array([...PDF, ...new Array<number>(n).fill(0x0a)])

async function submittedEvents(orgId: string): Promise<number> {
  return (await h.host.store.events.list(h.as('platform-admin').caller as never, orgId)).filter((event) => event.kind === 'officer_approval.submitted').length
}

describe('the desk officer approval upload stores its document after its row (store pass)', () => {
  let owner: Ctx
  beforeEach(async () => {
    await h.host.store.memberships.insert(DEALER, { userId: DEALER_OWNER, role: 'owner', mfaRequired: true })
    owner = buildUserCtx(h.base(), { userId: DEALER_OWNER, orgId: DEALER, role: 'owner', orgType: 'brokerage' })
    await assignDeskOfficer(h.as('platform-admin'), { managedOrgId: DESK, clientOrgId: DEALER, userId: FATIMA, assignment: 'named', reason: 'Demo: desk officer for the order test' })
  })

  it('leaves no stored file when the store refuses the row after the check passed', async () => {
    const approvals = h.host.store.officerApprovals
    const append = approvals.append
    /* As the database refusing the insert (officer_approval_one_waiting) after the state read under the lock said nothing waits. */
    approvals.append = async () => {
      throw new OfficerApprovalWaitingError()
    }
    const bytes = pdf(1)
    const rows = (await h.host.store.officerApprovals.list(DEALER)).length
    try {
      expect(await outcome(recordDeskOfficerApproval(owner, { contentType: 'application/pdf', bytes }))).toBe(`conflict: ${WORDS.onboarding.approvalWaiting}`)
    } finally {
      approvals.append = append
    }
    expect(storedPaths()).not.toContain(documentPath(DEALER, bytes))
    expect((await h.host.store.officerApprovals.list(DEALER)).length).toBe(rows)
    /* With the store back, the same document is taken, stored and named by its row. */
    expect(await outcome(recordDeskOfficerApproval(owner, { contentType: 'application/pdf', bytes }))).toBe('ok')
    expect(storedPaths()).toContain(documentPath(DEALER, bytes))
    const latest = (await h.host.store.officerApprovals.list(DEALER)).at(-1) as OfficerApprovalRow
    expect(latest.documentPath).toBe(documentPath(DEALER, bytes))
  })

  it('takes the row and its event back when the document cannot be stored', async () => {
    const broken = buildUserCtx({ ...h.base(), gateways: { ...h.gateways, storage: { ...h.gateways.storage, put: async () => Promise.reject(new Error('Demo storage is down')) } } }, owner.caller as never)
    const rows = (await h.host.store.officerApprovals.list(DEALER)).length
    const events = await submittedEvents(DEALER)
    expect(await outcome(recordDeskOfficerApproval(broken, { contentType: 'application/pdf', bytes: pdf(2) }))).toBe('Demo storage is down')
    expect((await h.host.store.officerApprovals.list(DEALER)).length).toBe(rows)
    expect(await submittedEvents(DEALER)).toBe(events)
  })
})

describe('the owner’s officer approval upload checks under the lock before any write (store pass)', () => {
  async function returnedOrganisation() {
    const { orgId, userId } = await signUpOrganisation({ system: h.system, accounts: h.gateways.accounts, now: h.now }, { name: 'Demo Order Owner', email: 'owner@demo-order.test', organisationName: 'Demo Order Brokerage' })
    const owner = buildUserCtx(h.base(), { userId, orgId, role: 'owner', orgType: 'brokerage' })
    await saveOrganisationDetails(owner, { name: 'Demo Order Brokerage', tradeLicenceNumber: 'DEMO-TL-9401', licensingAuthority: 'Demo Licensing Authority', jurisdictionKind: 'mainland' })
    await chooseSector(owner, { sectorPackId: 'ae.real_estate' })
    const { submissionId } = await submitOfficerApproval(owner, { officer: { kind: 'new', name: 'Demo Order Officer', email: 'officer@demo-order.test' }, contentType: 'application/pdf', bytes: pdf(3) })
    await reviewOfficerApproval(h.as('platform-admin'), { orgId, submissionId, outcome: 'returned', reason: 'not_signed' })
    const officer = await h.gateways.accounts.findByEmail('officer@demo-order.test')
    if (officer === null) throw new Error('no officer account')
    return { orgId, owner, officerUserId: officer.userId }
  }

  it('sees an upload written after its first read, refuses, and stores nothing', async () => {
    const { orgId, owner, officerUserId } = await returnedOrganisation()
    let release!: () => void
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    /* Another upload, held open in the store's transaction until the owner's upload has read the state and is waiting for the lock. */
    const other = h.system.atomically(async () => {
      await gate
      await h.host.store.officerApprovals.append(orgId, { userId: officerUserId, kind: 'officer', outsourced: false, moetApprovalReference: null, documentPath: null, approvedAt: null })
    })
    await new Promise((resolve) => setTimeout(resolve, 10))
    const bytes = pdf(4)
    const mine = outcome(submitOfficerApproval(owner, { officer: { kind: 'current' }, contentType: 'application/pdf', bytes }))
    await new Promise((resolve) => setTimeout(resolve, 50))
    release()
    await other
    expect(await mine).toBe(`conflict: ${WORDS.onboarding.approvalWaiting}`)
    /* Before, the document was stored first, outside the lock, and kept with no row naming it. */
    expect(storedPaths()).not.toContain(documentPath(orgId, bytes))
    const rows = await h.host.store.officerApprovals.list(orgId)
    expect(rows.filter((row) => row.documentPath === documentPath(orgId, bytes))).toEqual([])
  })

  it('takes the row and its event back when the current officer’s document cannot be stored', async () => {
    const { orgId, owner } = await returnedOrganisation()
    const broken = buildUserCtx({ ...h.base(), gateways: { ...h.gateways, storage: { ...h.gateways.storage, put: async () => Promise.reject(new Error('Demo storage is down')) } } }, owner.caller as never)
    const rows = (await h.host.store.officerApprovals.list(orgId)).length
    const events = await submittedEvents(orgId)
    expect(await outcome(submitOfficerApproval(broken, { officer: { kind: 'current' }, contentType: 'application/pdf', bytes: pdf(5) }))).toBe('Demo storage is down')
    expect((await h.host.store.officerApprovals.list(orgId)).length).toBe(rows)
    expect(await submittedEvents(orgId)).toBe(events)
    /* With storage back, the upload goes through and names its stored document. */
    const bytes = pdf(6)
    expect(await outcome(submitOfficerApproval(owner, { officer: { kind: 'current' }, contentType: 'application/pdf', bytes }))).toBe('ok')
    expect(storedPaths()).toContain(documentPath(orgId, bytes))
  })
})

/*
 * Shares pass (11 December 2026): a document stored before a failure the
 * transaction cannot take back (its commit, a new officer's invitation, or the
 * new officer's second write) is put on the record: an officer-only
 * officer_approval.document_unclaimed event, its payload hash naming the
 * path, hash and size. Before, it was left behind silently (question 126:
 * nothing removes a stored file).
 */
describe('a stored document no approval names is put on the record (shares pass)', () => {
  /* Read as the organisation's owner, who reads officer-only events (the platform does not). */
  const owners = new Map<string, Ctx>()
  const unclaimedEvents = async (orgId: string) =>
    (await h.host.store.events.list(owners.get(orgId)!.caller as never, orgId)).filter((event) => event.kind === UNCLAIMED_DOCUMENT_EVENT)
  const docOf = (orgId: string, bytes: Uint8Array) => ({ path: documentPath(orgId, bytes), sha256: sha256Hex(bytes), size: bytes.byteLength })
  /** The store's transaction, except that its commit fails after `fn` has run: every write in it is taken back, as a failed commit would. */
  const failingCommit = (base: ReturnType<Harness['base']>): ReturnType<Harness['base']> => {
    const system = h.system
    return {
      ...base,
      system: {
        ...system,
        atomically: <T,>(fn: () => Promise<T>): Promise<T> =>
          system.atomically(async () => {
            await fn()
            throw new Error('Demo commit failed')
          }),
      },
    }
  }

  it('records the desk upload’s document when the commit fails after the store', async () => {
    await h.host.store.memberships.insert(DEALER, { userId: DEALER_OWNER, role: 'owner', mfaRequired: true })
    await assignDeskOfficer(h.as('platform-admin'), { managedOrgId: DESK, clientOrgId: DEALER, userId: FATIMA, assignment: 'named', reason: 'Demo: desk officer for the order test' })
    const owner = buildUserCtx(failingCommit(h.base()), { userId: DEALER_OWNER, orgId: DEALER, role: 'owner', orgType: 'brokerage' })
    owners.set(DEALER, owner)
    const bytes = pdf(11)
    const rows = (await h.host.store.officerApprovals.list(DEALER)).length
    expect(await outcome(recordDeskOfficerApproval(owner, { contentType: 'application/pdf', bytes }))).toBe('Demo commit failed')
    expect(storedPaths()).toContain(documentPath(DEALER, bytes))
    expect((await h.host.store.officerApprovals.list(DEALER)).length).toBe(rows)
    const events = await unclaimedEvents(DEALER)
    expect(events).toHaveLength(1)
    expect(events[0]).toMatchObject({ officerOnly: true, subjectType: 'organisation', subjectId: DEALER, actor: DEALER_OWNER, payloadHash: unclaimedDocumentHash(docOf(DEALER, bytes)) })
    /* Officer-only: an agent of the organisation reads nothing of it. */
    const agentCaller = { userId: 'user-demo-dealer-agent-order', orgId: DEALER, role: 'agent' as const, orgType: 'brokerage' as const }
    await h.host.store.memberships.insert(DEALER, { userId: agentCaller.userId, role: 'agent', mfaRequired: false })
    expect((await h.host.store.events.list(agentCaller, DEALER)).map((event) => event.kind)).not.toContain(UNCLAIMED_DOCUMENT_EVENT)
  })

  async function returnedOrganisation(label: string) {
    const { orgId, userId } = await signUpOrganisation({ system: h.system, accounts: h.gateways.accounts, now: h.now }, { name: `Demo ${label} Owner`, email: `owner@demo-${label}.test`, organisationName: `Demo ${label} Brokerage` })
    const owner = buildUserCtx(h.base(), { userId, orgId, role: 'owner', orgType: 'brokerage' })
    await saveOrganisationDetails(owner, { name: `Demo ${label} Brokerage`, tradeLicenceNumber: 'DEMO-TL-9402', licensingAuthority: 'Demo Licensing Authority', jurisdictionKind: 'mainland' })
    await chooseSector(owner, { sectorPackId: 'ae.real_estate' })
    const { submissionId } = await submitOfficerApproval(owner, { officer: { kind: 'new', name: `Demo ${label} Officer`, email: `officer@demo-${label}.test` }, contentType: 'application/pdf', bytes: pdf(20 + label.length) })
    await reviewOfficerApproval(h.as('platform-admin'), { orgId, submissionId, outcome: 'returned', reason: 'not_signed' })
    owners.set(orgId, owner)
    return { orgId, owner }
  }

  it('records the current officer’s document when the commit fails after the store', async () => {
    const { orgId, owner } = await returnedOrganisation('unclaimed-current')
    const failing = buildUserCtx(failingCommit(h.base()), owner.caller as never)
    const bytes = pdf(12)
    expect(await outcome(submitOfficerApproval(failing, { officer: { kind: 'current' }, contentType: 'application/pdf', bytes }))).toBe('Demo commit failed')
    expect(storedPaths()).toContain(documentPath(orgId, bytes))
    expect((await unclaimedEvents(orgId)).map((event) => event.payloadHash)).toEqual([unclaimedDocumentHash(docOf(orgId, bytes))])
    /* Sent again and committed, the same document is named by its row; the earlier event stays as history. */
    expect(await outcome(submitOfficerApproval(owner, { officer: { kind: 'current' }, contentType: 'application/pdf', bytes }))).toBe('ok')
    expect((await h.host.store.officerApprovals.list(orgId)).at(-1)?.documentPath).toBe(documentPath(orgId, bytes))
    expect(await unclaimedEvents(orgId)).toHaveLength(1)
  })

  it('records a new officer’s document when the invitation fails, and invites nobody', async () => {
    const { orgId, owner } = await returnedOrganisation('unclaimed-invite')
    const broken = buildUserCtx({ ...h.base(), gateways: { ...h.gateways, accounts: { ...h.gateways.accounts, create: async () => Promise.reject(new Error('Demo sign-in service is down')) } } }, owner.caller as never)
    const bytes = pdf(13)
    expect(await outcome(submitOfficerApproval(broken, { officer: { kind: 'new', name: 'Demo Second Officer', email: 'second@demo-unclaimed-invite.test' }, contentType: 'application/pdf', bytes }))).toBe('Demo sign-in service is down')
    expect(storedPaths()).toContain(documentPath(orgId, bytes))
    expect(await h.gateways.accounts.findByEmail('second@demo-unclaimed-invite.test')).toBeNull()
    expect((await unclaimedEvents(orgId)).map((event) => event.payloadHash)).toEqual([unclaimedDocumentHash(docOf(orgId, bytes))])
  })

  it('records a new officer’s document when an upload written between the two checks refuses the rows', async () => {
    const { orgId, owner } = await returnedOrganisation('unclaimed-between')
    const officers = await h.host.store.officerApprovals.list(orgId)
    const accounts = h.gateways.accounts
    /* While the person is invited, another upload is committed: the second check under the lock sees it. */
    const racing = buildUserCtx({
      ...h.base(),
      gateways: {
        ...h.gateways,
        accounts: {
          ...accounts,
          create: async (input: Parameters<typeof accounts.create>[0]) => {
            const made = await accounts.create(input)
            await h.host.store.officerApprovals.append(orgId, { userId: officers[0]!.userId, kind: 'officer', outsourced: false, moetApprovalReference: null, documentPath: null, approvedAt: null })
            return made
          },
        },
      },
    }, owner.caller as never)
    const bytes = pdf(14)
    expect(await outcome(submitOfficerApproval(racing, { officer: { kind: 'new', name: 'Demo Third Officer', email: 'third@demo-unclaimed-between.test' }, contentType: 'application/pdf', bytes }))).toBe(`conflict: ${WORDS.onboarding.approvalWaiting}`)
    expect(storedPaths()).toContain(documentPath(orgId, bytes))
    expect((await h.host.store.officerApprovals.list(orgId)).filter((row) => row.documentPath === documentPath(orgId, bytes))).toEqual([])
    expect((await unclaimedEvents(orgId)).map((event) => event.payloadHash)).toEqual([unclaimedDocumentHash(docOf(orgId, bytes))])
  })

  it('writes nothing for a document an approval names, or when nothing was stored', async () => {
    const { orgId, owner } = await returnedOrganisation('unclaimed-named')
    const named = (await h.host.store.officerApprovals.list(orgId)).find((row) => row.documentPath !== null)!
    expect(await recordUnclaimedDocument(owner, { path: named.documentPath!, sha256: 'a'.repeat(64), size: 1 })).toBe('claimed')
    /* A store that fails before keeping anything leaves nothing to record. */
    const broken = buildUserCtx({ ...h.base(), gateways: { ...h.gateways, storage: { ...h.gateways.storage, put: async () => Promise.reject(new Error('Demo storage is down')) } } }, owner.caller as never)
    expect(await outcome(submitOfficerApproval(broken, { officer: { kind: 'current' }, contentType: 'application/pdf', bytes: pdf(15) }))).toBe('Demo storage is down')
    expect(await unclaimedEvents(orgId)).toEqual([])
  })
})
