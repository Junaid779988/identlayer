/**
 * Opening an unclaimed officer approval document (leftovers pass, 11 December
 * 2026; question 369). The platform team opens one read only, through a link
 * that works for five minutes, and each opening is a row in the
 * organisation's access log naming the stored path. Keeping and removing one
 * stay with question 369: nothing here moves or removes a file.
 *
 * On the local store (the app's own five minute route) and on a fake storage
 * that signs links as the supabase gateway does (a signed address, only for
 * bytes that hash to the name, at most five minutes), including a letter the
 * bucket holds with no ledger row.
 */
import { EmergencyAccessRefusedError, readZip, sha256Hex } from '@identlayer/core'
import { beforeEach, describe, expect, it } from 'vitest'
import { seededHarness, type Harness } from '../../test/harness'
import { buildUserCtx } from '../ctx-factory'
import { createMemoryStorage, SIGNED_URL_MAX_TTL_SECONDS } from '../gateways/storage'
import type { StorageGateway } from '../gateways/types'
import { DEMO_ORGS } from '../personas'
import { officerDocumentPrefix } from './onboarding'
import { downloadInspectionPack, exportInspectionPack, openUnclaimedOfficerDocument, unclaimedDocumentForPlatform, unclaimedOfficerDocumentsForPlatform, UNCLAIMED_LINK_SECONDS, UseCaseError } from './index'

const bytes = (text: string) => new TextEncoder().encode(text)
const LETTER = 'Demo approval letter nobody claimed'
const REALTY = DEMO_ORGS.realty.id
const PLATFORM = DEMO_ORGS.platform.id
const fileName = (text: string) => `${sha256Hex(bytes(text))}.pdf`
const pathOf = (text: string) => `${officerDocumentPrefix(REALTY)}${fileName(text)}`

let h: Harness
beforeEach(async () => {
  h = await seededHarness()
})

async function code(promise: Promise<unknown>): Promise<string> {
  try {
    await promise
    return 'ok'
  } catch (error) {
    return error instanceof UseCaseError ? error.code : 'error'
  }
}

const reads = async () => (await h.host.store.accessLog.list(REALTY)).filter((row) => typeof row.storedPath === 'string')

describe('the platform opens an unclaimed document, read only (local store)', () => {
  it('logs the opening in the organisation’s access log and serves the bytes to the same person for five minutes', async () => {
    const storage = createMemoryStorage()
    h.gateways.storage = storage
    await storage.put({ path: pathOf(LETTER), bytes: bytes(LETTER) })
    const opened = await openUnclaimedOfficerDocument(h.as('platform-admin'), { orgId: REALTY, fileName: fileName(LETTER) })
    expect(UNCLAIMED_LINK_SECONDS).toBeLessThanOrEqual(300)
    expect(Date.parse(opened.expiresAt) - h.now.getTime()).toBe(UNCLAIMED_LINK_SECONDS * 1000)
    const logged = await reads()
    expect(logged).toHaveLength(1)
    expect(logged[0]).toMatchObject({ storedPath: pathOf(LETTER), fileId: null, viewerUserId: 'user-demo-platform-admin', viewerOrgId: PLATFORM })
    const readId = logged[0]?.id ?? ''
    expect(opened.url).toBe(`/admin/unclaimed-documents/${REALTY}/${readId}`)

    const served = await unclaimedDocumentForPlatform(h.as('platform-admin'), { orgId: REALTY, readId })
    expect(new TextDecoder().decode(served.bytes)).toBe(LETTER)
    expect(served.contentType).toBe('application/pdf')
    /* Read only: still stored, still unclaimed, no event on the organisation's chain. */
    expect(storage.paths()).toContain(pathOf(LETTER))
    expect((await unclaimedOfficerDocumentsForPlatform(h.as('platform-admin'))).documents.map((item) => item.path)).toEqual([pathOf(LETTER)])

    /* After five minutes the link opens nothing; a new opening is a new row. */
    h.now = new Date(h.now.getTime() + (UNCLAIMED_LINK_SECONDS + 1) * 1000)
    expect(await code(unclaimedDocumentForPlatform(h.as('platform-admin'), { orgId: REALTY, readId }))).toBe('not_found')
    await openUnclaimedOfficerDocument(h.as('platform-admin'), { orgId: REALTY, fileName: fileName(LETTER) })
    expect(await reads()).toHaveLength(2)
  })

  it('is the platform team’s only, opens only a document still unclaimed, and the link is the opener’s alone', async () => {
    const storage = createMemoryStorage()
    h.gateways.storage = storage
    await storage.put({ path: pathOf(LETTER), bytes: bytes(LETTER) })
    for (const persona of ['owner', 'officer', 'managed-officer', 'developer-owner'] as const) {
      expect(await code(openUnclaimedOfficerDocument(h.as(persona), { orgId: REALTY, fileName: fileName(LETTER) })), persona).toBe('not_permitted')
    }
    expect(await code(openUnclaimedOfficerDocument(h.as('platform-admin'), { orgId: REALTY, fileName: fileName('Demo never stored') }))).toBe('not_found')
    expect(await code(openUnclaimedOfficerDocument(h.as('platform-admin'), { orgId: DEMO_ORGS.estates.id, fileName: fileName(LETTER) }))).toBe('not_found')
    expect(await code(openUnclaimedOfficerDocument(h.as('platform-admin'), { orgId: REALTY, fileName: '../notes.pdf' }))).toBe('invalid_input')
    /* A document an approval names is not unclaimed: the platform's check opens it, not this. */
    const named = 'Demo approval letter on record'
    await storage.put({ path: pathOf(named), bytes: bytes(named) })
    await h.host.store.officerApprovals.append(REALTY, { userId: 'user-demo-officer', kind: 'officer', outsourced: false, moetApprovalReference: 'DEMO-MOET-OPEN', documentPath: pathOf(named), approvedAt: null })
    expect(await code(openUnclaimedOfficerDocument(h.as('platform-admin'), { orgId: REALTY, fileName: fileName(named) }))).toBe('not_found')
    expect(await reads()).toEqual([])

    await openUnclaimedOfficerDocument(h.as('platform-admin'), { orgId: REALTY, fileName: fileName(LETTER) })
    const readId = (await reads())[0]?.id ?? ''
    /* Another platform admin, signed in as themselves, cannot use the first one's link. */
    await h.host.store.memberships.insert(PLATFORM, { userId: 'user-demo-platform-admin-two', role: 'admin', mfaRequired: true })
    expect(await code(unclaimedDocumentForPlatform(buildUserCtx(h.base(), { userId: 'user-demo-platform-admin-two', orgId: PLATFORM, role: 'admin', orgType: 'platform' }), { orgId: REALTY, readId }))).toBe('not_found')
    expect(await code(unclaimedDocumentForPlatform(h.as('officer'), { orgId: REALTY, readId }))).toBe('not_permitted')
    /* A letter changed since it was stored is not served. */
    await storage.put({ path: pathOf(LETTER), bytes: bytes('Demo changed letter') })
    expect(await code(unclaimedDocumentForPlatform(h.as('platform-admin'), { orgId: REALTY, readId }))).toBe('conflict')
  })

  it('the local store logs such a read only for the platform team, a path of the organisation’s own officer folder, named alone', async () => {
    const row = { fileId: null, storedPath: pathOf(LETTER), viewerUserId: 'user-demo-platform-admin', viewerOrgId: PLATFORM, at: h.now.toISOString() }
    await expect(h.host.store.accessLog.append(REALTY, { ...row, viewerUserId: 'user-demo-officer', viewerOrgId: REALTY })).rejects.toBeInstanceOf(EmergencyAccessRefusedError)
    await expect(h.host.store.accessLog.append(DEMO_ORGS.estates.id, row)).rejects.toBeInstanceOf(EmergencyAccessRefusedError)
    await expect(h.host.store.accessLog.append(REALTY, { ...row, storedPath: `uploads/${REALTY}/party-1/${fileName(LETTER)}` })).rejects.toBeInstanceOf(EmergencyAccessRefusedError)
    await expect(h.host.store.accessLog.append(REALTY, { ...row, subjectType: 'report' })).rejects.toBeInstanceOf(EmergencyAccessRefusedError)
    expect((await h.host.store.accessLog.append(REALTY, row)).storedPath).toBe(pathOf(LETTER))
  })
})

/** A storage that signs as the supabase gateway does: a signed address for at most five minutes, only for bytes with the named hash; `ledger` marks what has a checksum row. */
function signingStorage(): StorageGateway & { signed: Array<{ path: string; ttl: number; sha256: string | undefined }>; put: StorageGateway['put']; unrecorded: Set<string> } {
  const inner = createMemoryStorage()
  const signed: Array<{ path: string; ttl: number; sha256: string | undefined }> = []
  const unrecorded = new Set<string>()
  return {
    put: inner.put,
    get: inner.get,
    async list(prefix) {
      return ((await inner.list?.(prefix)) ?? []).map((item) => ({ ...item, recorded: !unrecorded.has(item.path) }))
    },
    async signedUrl(path, ttl, options) {
      const stored = await inner.get(path)
      if (stored === null) return null
      if (unrecorded.has(path) && options?.sha256 === undefined) return null
      if (options?.sha256 !== undefined && sha256Hex(stored) !== options.sha256) throw new Error('Demo mismatch')
      const seconds = Math.min(ttl, SIGNED_URL_MAX_TTL_SECONDS)
      signed.push({ path, ttl: seconds, sha256: options?.sha256 })
      return `https://demo-project.supabase.co/storage/v1/object/sign/identlayer-officer/${path}?token=demo-${seconds}`
    },
    signed,
    unrecorded,
  }
}

describe('the platform opens an unclaimed document, read only (fake signing storage)', () => {
  it('lists a letter the bucket holds with no ledger row, and opens it with a signed link of five minutes, logged first', async () => {
    const storage = signingStorage()
    h.gateways.storage = storage
    await storage.put({ path: pathOf(LETTER), bytes: bytes(LETTER) })
    storage.unrecorded.add(pathOf(LETTER))
    const view = await unclaimedOfficerDocumentsForPlatform(h.as('platform-admin'))
    expect(view.documents.map((item) => ({ path: item.path, recorded: item.recorded }))).toEqual([{ path: pathOf(LETTER), recorded: false }])

    const opened = await openUnclaimedOfficerDocument(h.as('platform-admin'), { orgId: REALTY, fileName: fileName(LETTER) })
    expect(opened.url).toMatch(/^https:\/\/demo-project\.supabase\.co\/storage\/v1\/object\/sign\//)
    expect(storage.signed).toEqual([{ path: pathOf(LETTER), ttl: 300, sha256: sha256Hex(bytes(LETTER)) }])
    expect(await reads()).toHaveLength(1)
  })
})

/* Review of the leftovers pass. */
describe('a logged opening is evidence the organisation can see, and its link opens nothing elsewhere', () => {
  it('the organisation’s inspection pack lists the platform’s opening in its access log', async () => {
    const storage = createMemoryStorage()
    h.gateways.storage = storage
    await storage.put({ path: pathOf(LETTER), bytes: bytes(LETTER) })
    await openUnclaimedOfficerDocument(h.as('platform-admin'), { orgId: REALTY, fileName: fileName(LETTER) })
    const day = h.now.toISOString().slice(0, 10)
    for (const scope of ['all', 'selected'] as const) {
      const input = scope === 'all' ? { from: day, to: day, scope } : { from: day, to: day, scope, dealIds: [(await h.host.store.deals.list(REALTY))[0]?.id ?? ''], partyIds: [] }
      const exported = await exportInspectionPack(h.as('officer'), input as Parameters<typeof exportInspectionPack>[1])
      const zip = await downloadInspectionPack(h.as('officer'), { packId: exported.packId, format: 'zip' })
      const entry = readZip(zip.bytes).find((item) => item.path === 'record/access-log.json')
      const lines = JSON.parse(new TextDecoder().decode(entry?.bytes)) as Array<Record<string, unknown>>
      expect(lines.filter((line) => line.kind === 'stored_document_read'), scope).toEqual([
        expect.objectContaining({ storedPath: pathOf(LETTER), viewerUserId: 'user-demo-platform-admin', viewerOrgId: PLATFORM, organisation: 'Demo Platform' }),
      ])
    }
  })

  it('a read logged for one organisation opens nothing when replayed under another', async () => {
    const storage = createMemoryStorage()
    h.gateways.storage = storage
    await storage.put({ path: pathOf(LETTER), bytes: bytes(LETTER) })
    const estatesPath = `${officerDocumentPrefix(DEMO_ORGS.estates.id)}${fileName(LETTER)}`
    await storage.put({ path: estatesPath, bytes: bytes(LETTER) })
    await openUnclaimedOfficerDocument(h.as('platform-admin'), { orgId: REALTY, fileName: fileName(LETTER) })
    const readId = (await reads())[0]?.id ?? ''
    expect(await code(unclaimedDocumentForPlatform(h.as('platform-admin'), { orgId: DEMO_ORGS.estates.id, readId }))).toBe('not_found')
  })
})
