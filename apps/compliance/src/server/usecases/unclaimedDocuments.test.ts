/**
 * The platform's list of stored officer approval documents no approval names
 * (/admin/unclaimed-documents; shares leftovers pass, 11 December 2026;
 * question 369). It reads what is stored under each organisation's officer
 * document prefix and leaves out every path an approval row names. Read-only:
 * nothing is written, opened or removed. Platform staff only.
 */
import { sha256Hex } from '@identlayer/core'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { beforeEach, describe, expect, it } from 'vitest'
import { seededHarness, type Harness } from '../../test/harness'
import { createLocalDiskStorage, createMemoryStorage, holdStorageWrites } from '../gateways/storage'
import { DEMO_ORGS } from '../personas'
import { officerDocumentPrefix } from './onboarding'
import { unclaimedOfficerDocumentsForPlatform, UseCaseError } from './index'

const bytes = (text: string) => new TextEncoder().encode(text)
const docPath = (orgId: string, text: string, extension = 'pdf') => `${officerDocumentPrefix(orgId)}${sha256Hex(bytes(text))}.${extension}`
const DAY = 24 * 60 * 60 * 1000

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

describe('stored officer approval documents no approval names', () => {
  it('lists each with its organisation and age, oldest first, and leaves out a document an approval names', async () => {
    const realty = DEMO_ORGS.realty.id
    const estates = DEMO_ORGS.estates.id
    /* The harness's memory store dates each file by the clock it is given; the documents below are stored 9 and 2 days ago. */
    const clock = { now: new Date(h.now.getTime() - 9 * DAY) }
    const storage = createMemoryStorage({ now: () => clock.now })
    h.gateways.storage = storage
    const older = docPath(realty, 'Demo approval letter left behind')
    await storage.put({ path: older, bytes: bytes('Demo approval letter left behind') })
    clock.now = new Date(h.now.getTime() - 2 * DAY)
    const newer = docPath(estates, 'Demo second approval letter left behind', 'png')
    await storage.put({ path: newer, bytes: bytes('Demo second approval letter left behind') })
    /* Named by an upload row: not listed. */
    const named = docPath(estates, 'Demo approval letter on record')
    await storage.put({ path: named, bytes: bytes('Demo approval letter on record') })
    await h.host.store.officerApprovals.append(estates, { userId: 'user-demo-estates-agent', kind: 'officer', outsourced: false, moetApprovalReference: 'DEMO-MOET-UNCLAIMED', documentPath: named, approvedAt: null })
    /* Not an officer document name, or not under an officer prefix: not listed. */
    await storage.put({ path: `${officerDocumentPrefix(realty)}notes.txt`, bytes: bytes('Demo note') })
    await storage.put({ path: `uploads/${realty}/party-1/${sha256Hex(bytes('Demo party file'))}.pdf`, bytes: bytes('Demo party file') })

    const before = await h.host.store.events.list({ userId: 'user-demo-platform-admin', orgId: DEMO_ORGS.platform.id, role: 'admin', orgType: 'platform' }, DEMO_ORGS.platform.id)
    const view = await unclaimedOfficerDocumentsForPlatform(h.as('platform-admin'))
    expect(view.listable).toBe(true)
    expect(view.unread).toEqual([])
    expect(view.documents.map((item) => ({ organisation: item.organisation, path: item.path, ageDays: item.ageDays }))).toEqual([
      { organisation: DEMO_ORGS.realty.name, path: older, ageDays: 9 },
      { organisation: DEMO_ORGS.estates.name, path: newer, ageDays: 2 },
    ])
    expect(view.documents[0]).toMatchObject({ orgId: realty, fileName: older.slice(officerDocumentPrefix(realty).length), size: bytes('Demo approval letter left behind').byteLength })
    /* Read-only: the platform's record has nothing new, and every document is still stored. */
    const after = await h.host.store.events.list({ userId: 'user-demo-platform-admin', orgId: DEMO_ORGS.platform.id, role: 'admin', orgType: 'platform' }, DEMO_ORGS.platform.id)
    expect(after.length).toBe(before.length)
    expect(storage.paths()).toContain(older)
  })

  it('is empty when every stored document is named, and says when the store cannot list', async () => {
    h.gateways.storage = createMemoryStorage()
    expect(await unclaimedOfficerDocumentsForPlatform(h.as('platform-admin'))).toEqual({ listable: true, documents: [], unread: [] })
    const { list: _list, ...unlisted } = createMemoryStorage()
    h.gateways.storage = unlisted
    expect(await unclaimedOfficerDocumentsForPlatform(h.as('platform-admin'))).toEqual({ listable: false, documents: [], unread: [] })
  })

  it('reads files on disk in local mode, and through storage that holds its writes', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'identlayer-unclaimed-'))
    try {
      const disk = createLocalDiskStorage(dir)
      const left = docPath(DEMO_ORGS.realty.id, 'Demo letter on disk')
      await disk.put({ path: left, bytes: bytes('Demo letter on disk') })
      h.gateways.storage = holdStorageWrites(disk).storage
      const view = await unclaimedOfficerDocumentsForPlatform(h.as('platform-admin'))
      expect(view.documents.map((item) => item.path)).toEqual([left])
      expect(view.documents[0]?.storedAt).not.toBeNull()
      expect(await disk.list?.(`uploads/${DEMO_ORGS.realty.id}/`)).toHaveLength(1)
      expect(await disk.list?.('uploads/no-such-org/officer/')).toEqual([])
    } finally {
      fs.rmSync(dir, { recursive: true, force: true })
    }
  })

  it('is the platform team’s only', async () => {
    h.gateways.storage = createMemoryStorage()
    for (const persona of ['owner', 'officer', 'agent', 'viewer', 'managed-officer', 'developer-owner'] as const) {
      expect(await code(unclaimedOfficerDocumentsForPlatform(h.as(persona))), persona).toBe('not_permitted')
    }
  })
})
