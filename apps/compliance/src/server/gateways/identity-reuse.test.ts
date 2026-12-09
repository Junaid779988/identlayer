import { sha256Hex } from '@identlayer/core'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { createFileReuseState, createNotConfiguredReuseGateway, createSimulatorReuseGateway, ReuseWithdrawnError } from './identity-reuse'
import { NotConfiguredError } from './types'

const AT = '2026-12-09T06:00:00.000Z'

describe('the reusable identity simulator', () => {
  it('finds the identity for every party scripted as the same person, and only for them', async () => {
    const gateway = createSimulatorReuseGateway()
    const reference = gateway.register({ sourceOrgId: 'org-a', sourcePartyId: 'p-a', verifiedAt: AT, alsoHeldBy: [{ orgId: 'org-b', partyId: 'p-b' }] })
    expect(gateway.simulated).toBe(true)
    expect(gateway.label).toBe('Simulated check')
    expect(await gateway.find({ orgId: 'org-b', partyId: 'p-b' })).toMatchObject({ reference, sourceOrgId: 'org-a', verifiedAt: AT, reviewAnswer: 'GREEN', withdrawnAt: null })
    expect(await gateway.find({ orgId: 'org-b', partyId: 'p-other' })).toBeNull()
    expect(await gateway.find({ orgId: 'org-c', partyId: 'p-b' })).toBeNull()
  })

  it('shares the result and a synthetic document whose hash matches the record, and refuses anyone else', async () => {
    const gateway = createSimulatorReuseGateway()
    const reference = gateway.register({ sourceOrgId: 'org-a', sourcePartyId: 'p-a', verifiedAt: AT, alsoHeldBy: [{ orgId: 'org-b', partyId: 'p-b' }] })
    const shared = await gateway.share({ reference, toOrgId: 'org-b', toPartyId: 'p-b', consentReference: 'c', at: AT })
    expect(shared.shareReference).toMatch(/^DEMO-SHARE-/)
    expect(shared.documents).toHaveLength(1)
    expect(sha256Hex(shared.documents[0]?.bytes ?? new Uint8Array())).toBe(shared.record.documents[0]?.sha256)
    await expect(gateway.share({ reference, toOrgId: 'org-c', toPartyId: 'p-c', consentReference: 'c', at: AT })).rejects.toThrow()
  })

  it('stops sharing once withdrawn, and keeps the withdrawal when the identity is registered again', async () => {
    const gateway = createSimulatorReuseGateway()
    const input = { sourceOrgId: 'org-a', sourcePartyId: 'p-a', verifiedAt: AT, alsoHeldBy: [{ orgId: 'org-b', partyId: 'p-b' }] }
    const reference = gateway.register(input)
    await gateway.withdraw({ reference, at: AT })
    expect(await gateway.withdrawnAt(reference)).toBe(AT)
    await expect(gateway.share({ reference, toOrgId: 'org-b', toPartyId: 'p-b', consentReference: 'c', at: AT })).rejects.toBeInstanceOf(ReuseWithdrawnError)
    gateway.register(input)
    expect(await gateway.withdrawnAt(reference)).toBe(AT)
  })

  it('keeps its script in a file, so a restart does not lose it', async () => {
    const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'reuse-')), 'reuse.json')
    const reference = createSimulatorReuseGateway(createFileReuseState(file)).register({ sourceOrgId: 'org-a', sourcePartyId: 'p-a', verifiedAt: AT, alsoHeldBy: [{ orgId: 'org-b', partyId: 'p-b' }] })
    const again = createSimulatorReuseGateway(createFileReuseState(file))
    expect((await again.find({ orgId: 'org-b', partyId: 'p-b' }))?.reference).toBe(reference)
    fs.rmSync(path.dirname(file), { recursive: true, force: true })
  })
})

describe('the production seam', () => {
  it('refuses every call until the provider is confirmed, and invents nothing', async () => {
    const gateway = createNotConfiguredReuseGateway()
    expect(gateway.simulated).toBe(false)
    await expect(gateway.find({ orgId: 'o', partyId: 'p' })).rejects.toBeInstanceOf(NotConfiguredError)
    await expect(gateway.share({ reference: 'r', toOrgId: 'o', toPartyId: 'p', consentReference: 'c', at: AT })).rejects.toBeInstanceOf(NotConfiguredError)
    await expect(gateway.withdraw({ reference: 'r', at: AT })).rejects.toBeInstanceOf(NotConfiguredError)
    await expect(gateway.withdrawnAt('r')).rejects.toBeInstanceOf(NotConfiguredError)
  })
})
