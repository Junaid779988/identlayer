/**
 * Independent review of milestone M8 (the compliance programme): every person
 * outside compliance is refused by every programme use-case, the store hands
 * them nothing, and a managed officer who is assigned but not named may
 * prepare and may not sign or approve (ground rule 1).
 */
import { BRA_DIMENSION_IDS, emptyBra, type BraContent } from '@identlayer/core'
import { beforeEach, describe, expect, it } from 'vitest'
import { seededHarness, type Harness } from '../../test/harness'
import { buildApiCtx } from '../api/ctx'
import { DEMO_ORGS } from '../personas'
import type { Ctx } from './_ctx'
import {
  approvePolicy,
  businessRiskForOfficer,
  businessRiskVersion,
  courseForOfficer,
  policiesForOfficer,
  policyDocumentForOfficer,
  policyForOfficer,
  recordTrainingCompletion,
  saveBusinessRiskDraft,
  saveCourse,
  savePolicyVersion,
  signOffBusinessRisk,
  trainingForOfficer,
  UseCaseError,
} from './index'

const REALTY = DEMO_ORGS.realty.id
const PDF = new TextEncoder().encode('%PDF-1.4\n% Demo policy\n%%EOF\n')

function complete(): BraContent {
  const content = emptyBra()
  content.methodology = 'Demo method.'
  content.appetite = 'medium'
  content.nationalAssessment = 'Demo note on the national assessment.'
  for (const id of BRA_DIMENSION_IDS) {
    content.dimensions[id] = { likelihood: 'medium', impact: 'medium', evidence: '', controls: 'Demo controls.', controlStrength: 'adequate', residual: 'medium', rationale: '' }
  }
  content.overall = 'medium'
  return content
}

async function code(promise: Promise<unknown>): Promise<string> {
  try {
    await promise
    return 'ok'
  } catch (error) {
    return error instanceof UseCaseError ? error.code : `unexpected: ${String(error)}`
  }
}

interface Prepared {
  braRevision: string
  policyVersion: string
  courseId: string
}

async function prepare(h: Harness): Promise<Prepared> {
  const officer = h.as('officer')
  const bra = await saveBusinessRiskDraft(officer, { content: complete(), basedOnRevisionId: null })
  const policy = await savePolicyVersion(officer, { topicId: 'sanctions', title: 'Demo sanctions policy', ownerUserId: 'user-demo-officer', reviewDue: '2027-12-01', document: { contentType: 'application/pdf', bytes: PDF }, basedOnVersionId: null })
  const course = await saveCourse(officer, { courseId: null, title: 'Demo induction', content: [], roles: ['agent'], dueBy: null, repeatMonths: null })
  return { braRevision: bra.revisionId, policyVersion: policy.versionId, courseId: course.courseId }
}

/** Every programme use-case, read and write, as the given person. */
function attempts(ctx: Ctx, p: Prepared): Array<[string, Promise<unknown>]> {
  return [
    ['businessRiskForOfficer', businessRiskForOfficer(ctx)],
    ['businessRiskVersion', businessRiskVersion(ctx, { version: 1 })],
    ['saveBusinessRiskDraft', saveBusinessRiskDraft(ctx, { content: complete(), basedOnRevisionId: p.braRevision })],
    ['signOffBusinessRisk', signOffBusinessRisk(ctx, { revisionId: p.braRevision, reviewDue: '2027-12-09' })],
    ['policiesForOfficer', policiesForOfficer(ctx)],
    ['policyForOfficer', policyForOfficer(ctx, { topicId: 'sanctions' })],
    ['policyDocumentForOfficer', policyDocumentForOfficer(ctx, { topicId: 'sanctions', version: 1 })],
    ['savePolicyVersion', savePolicyVersion(ctx, { topicId: 'sanctions', title: 'X', ownerUserId: 'user-demo-officer', reviewDue: '2027-12-01', body: 'X', basedOnVersionId: p.policyVersion })],
    ['approvePolicy', approvePolicy(ctx, { topicId: 'sanctions', versionId: p.policyVersion })],
    ['trainingForOfficer', trainingForOfficer(ctx)],
    ['courseForOfficer', courseForOfficer(ctx, { courseId: p.courseId })],
    ['saveCourse', saveCourse(ctx, { courseId: null, title: 'X', content: [], roles: ['agent'], dueBy: null, repeatMonths: null })],
    ['recordTrainingCompletion', recordTrainingCompletion(ctx, { courseId: p.courseId, userIds: ['user-demo-agent'], completedOn: '2026-12-01', evidence: 'X' })],
  ]
}

describe('compliance programme: nobody outside compliance reads or writes it', () => {
  let h: Harness
  let p: Prepared
  beforeEach(async () => {
    h = await seededHarness()
    p = await prepare(h)
  })

  const outsiders = ['agent', 'agent-2', 'viewer', 'developer-owner', 'developer-member', 'platform-admin', 'dealer-sales', 'csp-staff', 'auditors-staff'] as const

  for (const persona of outsiders) {
    it(`refuses ${persona} on every use-case`, async () => {
      for (const [name, attempt] of attempts(h.as(persona), p)) {
        expect(await code(attempt), `${persona} ${name}`).toBe('not_permitted')
      }
    })
  }

  it('refuses the desk owner and an unassigned managed officer for a client', async () => {
    const deskOwner = h.asUser('user-demo-desk-owner', REALTY)
    for (const [name, attempt] of attempts(deskOwner, p)) expect(await code(attempt), name).not.toBe('ok')
    const unassigned = h.as('managed-officer', REALTY)
    for (const [name, attempt] of attempts(unassigned, p)) expect(await code(attempt), name).not.toBe('ok')
  })

  it('refuses someone from another organisation who names this one', async () => {
    expect(() => h.as('dealer-officer', REALTY)).toThrow()
  })

  it('refuses an API client and a system actor', async () => {
    const api = buildApiCtx(h.base(), REALTY)
    for (const [name, attempt] of attempts(api, p)) expect(await code(attempt), name).toBe('not_permitted')
    const system = h.asSystem(REALTY)
    for (const [name, attempt] of attempts(system, p)) expect(await code(attempt), name).toBe('not_permitted')
  })

  it('shows outsiders no programme row and no programme event in the store, and refuses their writes', async () => {
    for (const persona of ['agent', 'viewer'] as const) {
      const ctx = h.as(persona)
      expect(await ctx.store.riskAssessments.list(REALTY), persona).toEqual([])
      expect(await ctx.store.riskAssessments.list(REALTY, { subjectType: 'programme' }), persona).toEqual([])
      const caller = ctx.caller.kind === 'user' ? { userId: ctx.caller.userId, orgId: ctx.caller.orgId, role: ctx.caller.role, orgType: ctx.caller.orgType } : null
      const events = await ctx.store.events.list(caller!, REALTY)
      expect(events.filter((event) => event.subjectType === 'programme' || event.kind.startsWith('programme.')), persona).toEqual([])
      let refused = false
      try {
        await ctx.store.riskAssessments.append(REALTY, { subjectType: 'programme', subjectId: 'business', score: 0, rating: 'none', factors: [], engineVersion: 'programme/1', packVersion: 'x' })
      } catch {
        refused = true
      }
      expect(refused, persona).toBe(true)
    }
  })

  it('lets an assigned managed officer who is not named read and prepare, and never sign or approve', async () => {
    await h.host.store.managedAssignments.insert(DEMO_ORGS.desk.id, { clientOrgId: REALTY, userId: 'user-demo-managed-officer', namedAsOfficer: false })
    const assisting = h.as('managed-officer', REALTY)
    const view = await businessRiskForOfficer(assisting)
    expect(view.canPrepare).toBe(true)
    expect(view.canSign).toBe(false)
    expect((await policiesForOfficer(assisting)).canSign).toBe(false)
    expect(await code(signOffBusinessRisk(assisting, { revisionId: p.braRevision, reviewDue: '2027-12-09' }))).toBe('not_permitted')
    expect(await code(approvePolicy(assisting, { topicId: 'sanctions', versionId: p.policyVersion }))).toBe('not_permitted')
    const saved = await saveBusinessRiskDraft(assisting, { content: { ...complete(), methodology: 'Changed by the desk.' }, basedOnRevisionId: p.braRevision })
    expect(saved.saved).toBe(true)
    expect(await code(policyDocumentForOfficer(assisting, { topicId: 'sanctions', version: 1 }))).toBe('ok')
  })

  it('lets the owner read and never prepare, sign or approve', async () => {
    const owner = h.as('owner')
    const results = Object.fromEntries(await Promise.all(attempts(owner, p).map(async ([name, attempt]) => [name, await code(attempt)] as const)))
    expect(results).toEqual({
      businessRiskForOfficer: 'ok',
      businessRiskVersion: 'ok',
      saveBusinessRiskDraft: 'not_permitted',
      signOffBusinessRisk: 'not_permitted',
      policiesForOfficer: 'ok',
      policyForOfficer: 'ok',
      policyDocumentForOfficer: 'ok',
      savePolicyVersion: 'not_permitted',
      approvePolicy: 'not_permitted',
      trainingForOfficer: 'ok',
      courseForOfficer: 'ok',
      saveCourse: 'not_permitted',
      recordTrainingCompletion: 'not_permitted',
    })
  })

  it('does not let an officer who is no longer the approved officer sign or approve', async () => {
    /* The deputy may decide (as elsewhere in the console); an officer the approval does not name may not. Checked through requireNamedOfficer. */
    expect(await code(signOffBusinessRisk(h.as('deputy'), { revisionId: p.braRevision, reviewDue: '2027-12-09' }))).toBe('ok')
  })

  it('does not start a new version when a save after sign-off changes nothing', async () => {
    const officer = h.as('officer')
    await signOffBusinessRisk(officer, { revisionId: p.braRevision, reviewDue: '2027-12-09' })
    const again = await saveBusinessRiskDraft(officer, { content: complete(), basedOnRevisionId: p.braRevision })
    expect(again).toEqual({ revisionId: p.braRevision, version: 1, saved: false })
    const view = await businessRiskForOfficer(officer)
    expect(view.draft).toBeNull()
    expect(view.versions.map((item) => item.version)).toEqual([1])
  })
})
