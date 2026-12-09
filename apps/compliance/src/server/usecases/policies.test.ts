import { POLICY_TOPICS } from '@identlayer/core'
import { beforeEach, describe, expect, it } from 'vitest'
import { seededHarness, type Harness } from '../../test/harness'
import { approvePolicy, policiesForOfficer, policyDocumentForOfficer, policyDocumentPath, policyForOfficer, savePolicyVersion, UseCaseError } from './index'

const PDF = new TextEncoder().encode('%PDF-1.4\n% Demo policy document\n%%EOF\n')

async function code(promise: Promise<unknown>): Promise<string> {
  try {
    await promise
    return 'ok'
  } catch (error) {
    return error instanceof UseCaseError ? error.code : `unexpected: ${String(error)}`
  }
}

describe('policies register', () => {
  let h: Harness
  beforeEach(async () => {
    h = await seededHarness()
  })

  it('lists every topic the sources name, all missing at first', async () => {
    const view = await policiesForOfficer(h.as('officer'))
    expect(view.rows.map((row) => row.topicId)).toEqual(POLICY_TOPICS.map((topic) => topic.id))
    expect(view.rows.every((row) => row.status === 'missing')).toBe(true)
    expect(view.counts.missing).toBe(POLICY_TOPICS.filter((topic) => topic.always).length)
    for (const row of view.rows) expect(row.sources.length, row.topicId).toBeGreaterThan(0)
    expect(view.canPrepare && view.canSign).toBe(true)
  })

  it('writes, approves and revises a policy; a past review date shows as overdue', async () => {
    const officer = h.as('officer')
    const saved = await savePolicyVersion(officer, { topicId: 'sanctions', title: 'Sanctions screening policy', ownerUserId: 'user-demo-deputy', reviewDue: '2026-11-30', body: 'Screen every party before any deal.', basedOnVersionId: null })
    expect(saved.version).toBe(1)
    let row = (await policiesForOfficer(officer)).rows.find((item) => item.topicId === 'sanctions')
    /* Waiting for approval, and its review date has passed already. */
    expect(row?.status).toBe('review_overdue')

    await approvePolicy(officer, { topicId: 'sanctions', versionId: saved.versionId, seniorManagement: { name: 'Omar Demo', role: 'Owner', approvedOn: '2026-12-01' } })
    const view = await policiesForOfficer(officer)
    row = view.rows.find((item) => item.topicId === 'sanctions')
    expect(row).toMatchObject({ status: 'review_overdue', approvedVersion: 1, title: 'Sanctions screening policy', owner: { kind: 'person', name: 'Layla Demo' }, approvedBy: { kind: 'person', name: 'Sara Demo' } })
    expect(row?.daysToReview).toBe(-9)
    expect(view.counts.overdue).toBe(1)

    const v2 = await savePolicyVersion(officer, { topicId: 'sanctions', title: 'Sanctions screening policy', ownerUserId: 'user-demo-deputy', reviewDue: '2027-12-01', body: 'Screen every party before any deal, and again on every list change.', basedOnVersionId: saved.versionId })
    expect(v2.version).toBe(2)
    expect((await policiesForOfficer(officer)).rows.find((item) => item.topicId === 'sanctions')?.status).toBe('review_overdue')
    await approvePolicy(officer, { topicId: 'sanctions', versionId: v2.versionId })
    const detail = await policyForOfficer(officer, { topicId: 'sanctions' })
    expect(detail.row.status).toBe('approved')
    expect(detail.versions.map((item) => [item.version, item.approval !== null])).toEqual([
      [2, true],
      [1, true],
    ])
    expect(detail.versions[1]?.approval?.seniorManagement?.name).toBe('Omar Demo')
    expect(detail.members.some((member) => member.userId === 'user-demo-agent')).toBe(true)
  })

  it('stores an uploaded PDF by its hash, serves it back checked, and refuses one that changed', async () => {
    const officer = h.as('officer')
    const saved = await savePolicyVersion(officer, { topicId: 'record_keeping', title: 'Record keeping', ownerUserId: 'user-demo-officer', reviewDue: '2027-12-01', document: { contentType: 'application/pdf', bytes: PDF }, basedOnVersionId: null })
    const detail = await policyForOfficer(officer, { topicId: 'record_keeping' })
    const sha = detail.latest?.document?.sha256 ?? ''
    expect(sha).toMatch(/^[0-9a-f]{64}$/)
    const served = await policyDocumentForOfficer(officer, { topicId: 'record_keeping', version: 1 })
    expect(new TextDecoder().decode(served.bytes)).toContain('Demo policy document')
    expect(served.fileName).toBe('policy-record-keeping-v1.pdf')

    /* A second version can keep the same document. */
    const kept = await savePolicyVersion(officer, { topicId: 'record_keeping', title: 'Record keeping', ownerUserId: 'user-demo-officer', reviewDue: '2028-12-01', document: 'keep', basedOnVersionId: saved.versionId })
    expect((await policyForOfficer(officer, { topicId: 'record_keeping' })).latest?.document?.sha256).toBe(sha)
    expect(kept.version).toBe(2)

    await h.gateways.storage.put({ path: policyDocumentPath(officer.orgId, sha), bytes: new TextEncoder().encode('%PDF-1.4 changed'), contentType: 'application/pdf' })
    expect(await code(policyDocumentForOfficer(officer, { topicId: 'record_keeping', version: 1 }))).toBe('blocked')
    expect(await code(policyDocumentForOfficer(officer, { topicId: 'sanctions', version: 1 }))).toBe('not_found')
  })

  it('refuses a file that is not a PDF, both text and a file, an owner from outside the team and a stale save', async () => {
    const officer = h.as('officer')
    const base = { topicId: 'training' as const, title: 'Training', ownerUserId: 'user-demo-officer', reviewDue: '2027-12-01', basedOnVersionId: null }
    expect(await code(savePolicyVersion(officer, { ...base, document: { contentType: 'application/pdf', bytes: new TextEncoder().encode('<script>') } }))).toBe('invalid_input')
    expect(await code(savePolicyVersion(officer, { ...base, body: 'Text', document: { contentType: 'application/pdf', bytes: PDF } }))).toBe('invalid_input')
    expect(await code(savePolicyVersion(officer, { ...base, body: '   ' }))).toBe('invalid_input')
    expect(await code(savePolicyVersion(officer, { ...base, body: 'Text', ownerUserId: 'user-demo-estates-owner' }))).toBe('invalid_input')
    expect(await code(savePolicyVersion(officer, { ...base, document: 'keep' }))).toBe('invalid_input')
    expect(await code(savePolicyVersion(officer, { ...base, body: 'Text', reviewDue: '2027-13-01' }))).toBe('invalid_input')
    await savePolicyVersion(officer, { ...base, body: 'Text' })
    expect(await code(savePolicyVersion(officer, { ...base, body: 'Other text' }))).toBe('conflict')
  })

  it('approves only the newest version, once, and only by the named officer', async () => {
    const officer = h.as('officer')
    const v1 = await savePolicyVersion(h.as('deputy'), { topicId: 'governance', title: 'Governance', ownerUserId: 'user-demo-owner', reviewDue: '2027-12-01', body: 'Who does what.', basedOnVersionId: null })
    expect(await code(approvePolicy(h.as('owner'), { topicId: 'governance', versionId: v1.versionId }))).toBe('not_permitted')
    const v2 = await savePolicyVersion(officer, { topicId: 'governance', title: 'Governance', ownerUserId: 'user-demo-owner', reviewDue: '2027-12-01', body: 'Who does what, and when.', basedOnVersionId: v1.versionId })
    expect(await code(approvePolicy(officer, { topicId: 'governance', versionId: v1.versionId }))).toBe('conflict')
    expect(await code(approvePolicy(officer, { topicId: 'governance', versionId: 'nope' }))).toBe('not_found')
    expect(await code(approvePolicy(officer, { topicId: 'governance', versionId: v2.versionId }))).toBe('ok')
    expect(await code(approvePolicy(officer, { topicId: 'governance', versionId: v2.versionId }))).toBe('conflict')
  })

  it('refuses everyone outside compliance', async () => {
    await savePolicyVersion(h.as('officer'), { topicId: 'sanctions', title: 'Sanctions', ownerUserId: 'user-demo-officer', reviewDue: '2027-12-01', body: 'Text', basedOnVersionId: null })
    for (const persona of ['agent', 'viewer', 'developer-owner', 'platform-admin'] as const) {
      expect(await code(policiesForOfficer(h.as(persona))), persona).toBe('not_permitted')
      expect(await code(policyForOfficer(h.as(persona), { topicId: 'sanctions' })), persona).toBe('not_permitted')
      expect(await code(policyDocumentForOfficer(h.as(persona), { topicId: 'sanctions', version: 1 })), persona).toBe('not_permitted')
      expect(await code(savePolicyVersion(h.as(persona), { topicId: 'sanctions', title: 'X', ownerUserId: 'user-demo-officer', reviewDue: '2027-12-01', body: 'X', basedOnVersionId: null })), persona).toBe('not_permitted')
    }
    const owner = await policiesForOfficer(h.as('owner'))
    expect(owner.canPrepare).toBe(false)
    expect(owner.rows.find((row) => row.topicId === 'sanctions')?.status).toBe('awaiting_approval')
  })
})
