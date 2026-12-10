/**
 * The main use-cases on a store bound to the signed-in person, as in supabase
 * mode (./bound-store.ts, personBase() in ../context.ts): every statement as
 * that person under row-level security, with the session's assurance level.
 * On PGlite with every migration and, when IDENTLAYER_TEST_DATABASE_URL names
 * a throwaway Postgres server (docs/SUPABASE.md), on that server too.
 *
 * Link holders and the system port use the service role store, as the app
 * does. Nothing else is faked, with one exception: the dealer and engagement
 * workspaces open only for demo organisations (ids starting `org-demo-`,
 * src/config/availability.ts), and a Postgres id is a uuid, so this file
 * opens them for its own organisations to reach the use-cases behind them.
 */
import {
  approvedRowId,
  BRA_DIMENSION_IDS,
  createSlidingWindowRateLimiter,
  emptyBra,
  engagementControls,
  getSectorPack,
  type BraContent,
  type Caller,
  type Store,
} from '@identlayer/core'
import { createPostgresInvitations, createPostgresStore } from '@identlayer/db'
import { createServerTestDatabase, createTestDatabase, type TestDatabase } from '@identlayer/db/testing'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { TEST_BASE_URL, TEST_CLOCK } from '../../test/harness'
import { buildLinkCtx, buildUserCtx } from '../ctx-factory'
import { createMemoryGateways } from '../gateways'
import { createSystemPort } from '../system'
import {
  addEngagementOwner,
  addParty,
  dealListForAgent,
  approvePolicy,
  assessEngagementRisk,
  assessPartyRisk,
  businessRiskForOfficer,
  confirmEngagementControl,
  createDeal,
  dealStatusForAgent,
  declareSourceOfFunds,
  engagementForOfficer,
  engagementForStaff,
  eventsForOfficer,
  flagSuspicion,
  giveLinkConsent,
  issueBuyerFile,
  issuePartyLink,
  markReportFiled,
  markReportReady,
  openEngagement,
  openPartyLink,
  openSupplierFile,
  partiesForOfficer,
  policiesForOfficer,
  queueForOfficer,
  recordDecision,
  recordEngagementRedFlag,
  recordEnhancedCheck,
  recordPayment,
  recordSupplierCheck,
  recordSupplierOrigin,
  recordTrainingCompletion,
  reportForOfficer,
  reportsForOfficer,
  runIdentityCheck,
  saveBusinessRiskDraft,
  saveCourse,
  savePolicyVersion,
  signOffBusinessRisk,
  submitLinkFlow,
  supplierFileForOfficer,
  trainingForOfficer,
  UseCaseError,
  verifySourceOfFunds,
  teamForOrg,
  LINK_CONSENT_VERSION,
  type Ctx,
} from '../usecases'
import { storeBoundToPerson } from './bound-store'

vi.mock('../../config/availability', async (original) => {
  const actual = await original<typeof import('../../config/availability')>()
  return { ...actual, workspaceOpenFor: () => true }
})

const ORG = '5a0b1c2d-3e4f-4a5b-8c6d-7e8f9a0b1c2d'
const DEALER_ORG = '6b1c2d3e-4f5a-4b6c-9d7e-8f9a0b1c2d3e'
const CSP_ORG = '7c2d3e4f-5a6b-4c7d-8e8f-9a0b1c2d3e4f'
const OTHER_ORG = '8d3e4f5a-6b7c-4d8e-9f90-a1b2c3d4e5f6'

const person = (n: number) => `9e4f5a6b-7c8d-4e9f-a0b1-${String(n).padStart(12, '0')}`
const P = {
  owner: person(1),
  officer: person(2),
  deputy: person(3),
  agent: person(4),
  viewer: person(5),
  dealerOfficer: person(6),
  dealerOwner: person(7),
  cspOfficer: person(8),
  cspStaff: person(9),
  otherOfficer: person(10),
}

const caller = (userId: string, orgId: string, role: Caller['role']): Caller => ({ userId, orgId, role, orgType: 'brokerage' })
const C = {
  owner: caller(P.owner, ORG, 'owner'),
  officer: caller(P.officer, ORG, 'officer'),
  deputy: caller(P.deputy, ORG, 'deputy_officer'),
  agent: caller(P.agent, ORG, 'agent'),
  viewer: caller(P.viewer, ORG, 'viewer'),
  dealerOfficer: caller(P.dealerOfficer, DEALER_ORG, 'officer'),
  dealerOwner: caller(P.dealerOwner, DEALER_ORG, 'owner'),
  cspOfficer: caller(P.cspOfficer, CSP_ORG, 'officer'),
  cspStaff: caller(P.cspStaff, CSP_ORG, 'agent'),
  otherOfficer: caller(P.otherOfficer, OTHER_ORG, 'officer'),
}

async function code(promise: Promise<unknown>): Promise<string> {
  try {
    await promise
    return 'ok'
  } catch (error) {
    if (error instanceof UseCaseError) return error.code
    return error instanceof Error ? `${error.name}: ${error.message}` : 'error'
  }
}

const organisation = (id: string, slug: string, pack: string) => ({
  id,
  type: 'brokerage' as const,
  name: `Demo ${slug}`,
  slug,
  tradeLicenceNumber: 'DEMO-TL-BOUND',
  licensingAuthority: 'Demo Licensing Authority',
  jurisdictionKind: 'mainland' as const,
  goamlOrgReference: null,
  branding: {},
  sectorPackIds: [pack],
  plan: null,
})

function completeBra(): BraContent {
  const content = emptyBra()
  content.methodology = 'Demo methodology: each factor is rated for likelihood and impact on three levels.'
  content.appetite = 'medium'
  content.nationalAssessment = 'Demo national assessment summary for a test.'
  for (const id of BRA_DIMENSION_IDS) {
    content.dimensions[id] = { likelihood: 'medium', impact: 'high', evidence: '', controls: 'Every party is identified and screened.', controlStrength: 'strong', residual: 'medium', rationale: '' }
  }
  content.overall = 'medium'
  return content
}

function suite(name: string, open: () => Promise<TestDatabase>) {
  describe(name, () => {
    let db: TestDatabase | null = null
    afterEach(async () => {
      await db?.close()
      db = null
    })

    async function setUp() {
      db = await open()
      const opened = db
      const bare: Store = createPostgresStore(opened.client)
      for (const userId of Object.values(P)) await opened.superuser(`insert into auth.users (id) values ($1::uuid)`, [userId])
      await bare.organisations.insert(organisation(ORG, 'bound-realty', 'ae.real_estate'))
      await bare.organisations.insert(organisation(DEALER_ORG, 'bound-dealer', 'ae.dpms'))
      await bare.organisations.insert(organisation(CSP_ORG, 'bound-csp', 'ae.csp'))
      await bare.organisations.insert(organisation(OTHER_ORG, 'bound-other', 'ae.real_estate'))
      for (const c of Object.values(C)) await bare.memberships.insert(c.orgId, { userId: c.userId, role: c.role, mfaRequired: c.role !== 'agent' && c.role !== 'viewer' })
      /* Each organisation's officer approval, uploaded and accepted, so decisions are open. */
      for (const [orgId, officer] of [[ORG, P.officer], [DEALER_ORG, P.dealerOfficer], [CSP_ORG, P.cspOfficer], [OTHER_ORG, P.otherOfficer]] as const) {
        const submission = crypto.randomUUID()
        const approval = { userId: officer, kind: 'officer' as const, outsourced: false, moetApprovalReference: 'DEMO-MOET-BOUND', documentPath: `uploads/${orgId}/officer/demo.pdf` }
        await bare.officerApprovals.append(orgId, { id: submission, ...approval, approvedAt: null })
        await bare.officerApprovals.append(orgId, { id: approvedRowId(submission), ...approval, approvedAt: TEST_CLOCK.toISOString() })
      }
      const memory = createMemoryGateways()
      /*
       * In supabase mode the identity gateway is Sumsub (createProductionGateways), and the database takes
       * only that provider. Here the simulator answers, under Sumsub's name, so the link flow can run without keys.
       */
      const simulator = memory.identity
      const gateways = {
        ...memory,
        identity: {
          ...simulator,
          provider: 'sumsub',
          startCheck: async (input: Parameters<typeof simulator.startCheck>[0]) => ({ ...(await simulator.startCheck(input)), provider: 'sumsub' }),
          fetchResult: async (input: Parameters<typeof simulator.fetchResult>[0]) => ({ ...(await simulator.fetchResult(input)), provider: 'sumsub' }),
        },
      }
      const system = createSystemPort(bare, { invitations: createPostgresInvitations(() => opened.client) })
      const base = { gateways, baseUrl: TEST_BASE_URL, now: TEST_CLOCK, system }
      /** What context.ts builds for a signed-in person in supabase mode. */
      const as = (who: Caller, aal: 'aal1' | 'aal2' = who.role === 'agent' || who.role === 'viewer' ? 'aal1' : 'aal2'): Ctx =>
        buildUserCtx({ ...base, store: storeBoundToPerson(opened.client, { userId: who.userId, aal }) }, who)
      /** A buyer link opened as the app opens it: the service role store, scoped by the app. */
      const viaLink = async (token: string): Promise<Ctx> => {
        const limiter = createSlidingWindowRateLimiter({ limit: 500, windowMs: 60_000, now: () => TEST_CLOCK.getTime() })
        const result = await openPartyLink({ system, now: TEST_CLOCK, rateLimiter: limiter }, { token, clientKey: 'bound' })
        if (!result.ok) throw new Error(result.reason)
        return buildLinkCtx({ ...base, store: bare }, result.actor)
      }
      return { bare, as, viaLink }
    }

    it('runs a deal from the agent through the buyer link to the officer decision', async () => {
      const { bare, as, viaLink } = await setUp()
      const agent = as(C.agent)
      const { deal } = await createDeal(agent, { type: 'sale', emirate: 'Dubai', community: 'Demo Bound Court', unit: '11', tenure: 'freehold', priceAed: 2_000_000, permitOrTitleReference: 'DEMO-PERMIT-9301' })
      const { party } = await addParty(agent, { dealId: deal.id, side: 'buyer', kind: 'individual', displayName: 'Demo Bound Buyer', residenceCountry: 'AE', nationalityCountry: 'AE' })
      const link = await issuePartyLink(agent, { partyId: party.id, dealId: deal.id })

      /* The buyer, through the link. */
      await giveLinkConsent(await viaLink(link.token), { textVersion: LINK_CONSENT_VERSION, agreed: true })
      await runIdentityCheck(await viaLink(link.token), { simulatedOutcome: 'pass' })
      await declareSourceOfFunds(await viaLink(link.token), { sourceType: 'savings', amountAed: 400_000, description: 'Demo savings held at a demo bank.' })
      expect(await code(submitLinkFlow(await viaLink(link.token)))).toBe('ok')

      /* A cash payment over the threshold makes a report draft the agent never hears of. */
      const before = await dealStatusForAgent(agent, { dealId: deal.id })
      await recordPayment(agent, { dealId: deal.id, payerPartyId: party.id, method: 'cash', amountAed: 60_000, paidOn: '2026-12-09' })
      const after = await dealStatusForAgent(agent, { dealId: deal.id })
      expect(JSON.stringify(after)).not.toMatch(/report|REAR|STR|SAR|goaml/i)
      expect(Object.keys(after).sort()).toEqual(Object.keys(before).sort())
      expect((await dealListForAgent(agent)).deals.map((item) => item.dealId)).toContain(deal.id)

      /* The officer, at aal2, on a store bound to them. */
      const officer = as(C.officer)
      expect((await queueForOfficer(officer)).some((item) => item.dealId === deal.id)).toBe(true)
      expect((await partiesForOfficer(officer)).some((item) => item.partyId === party.id)).toBe(true)
      expect(await code(assessPartyRisk(officer, { partyId: party.id, dealId: deal.id }))).toBe('ok')
      expect(await code(recordEnhancedCheck(officer, { subjectType: 'party', subjectId: party.id, measure: 'Demo measure', finding: 'Demo finding' }))).toBe('ok')
      const funds = (await bare.sourceOfFunds.list(ORG)).find((row) => row.partyId === party.id)
      if (funds === undefined) throw new Error('no source of funds')
      expect(await code(verifySourceOfFunds(officer, { sourceOfFundsId: funds.id, note: 'Demo: documents seen.' }))).toBe('ok')

      const reports = await reportsForOfficer(officer)
      const draft = reports.drafts.find((item) => item.deal?.dealId === deal.id)
      expect(draft).toBeDefined()
      expect(await code(markReportReady(officer, { reportId: draft?.id ?? '' }))).toBe('ok')
      expect(await code(markReportFiled(officer, { reportId: draft?.id ?? '', goamlReference: 'DEMO-GOAML-9301', filedOn: '2026-12-09' }))).toBe('ok')
      expect((await reportsForOfficer(officer)).filed.map((item) => item.id)).toContain(draft?.id)
      /* The goAML day goes through the officer's own grant and is kept (goaml_filed_on, parity review). */
      expect((await reportForOfficer(officer, { reportId: draft?.id ?? '' })).filing?.goamlFiledOn).toBe('2026-12-09')

      expect(await code(recordDecision(officer, { subjectType: 'party', subjectId: party.id, decision: 'proceed', reason: 'Demo reason' }))).toBe('ok')
      expect(await code(recordDecision(officer, { subjectType: 'deal', subjectId: deal.id, decision: 'proceed', reason: 'Demo reason' }))).toBe('ok')
      expect((await bare.deals.get(ORG, deal.id))?.status).toBe('cleared')
      expect(await code(issueBuyerFile(officer, { dealId: deal.id, partyId: party.id }))).toBe('ok')
      expect((await eventsForOfficer(officer)).events.length).toBeGreaterThan(0)

      /* The agent still sees nothing of the filing. */
      expect(JSON.stringify(await dealStatusForAgent(agent, { dealId: deal.id }))).not.toMatch(/report|REAR|STR|SAR|goaml/i)
      /* The deputy decides too; the owner reads and cannot decide. */
      expect(await code(flagSuspicion(as(C.deputy), { reportType: 'STR', dealId: deal.id, partyId: party.id, reason: 'Demo grounds for a test.' }))).toBe('ok')
      expect(await code(recordDecision(as(C.owner), { subjectType: 'deal', subjectId: deal.id, decision: 'hold', reason: 'Demo reason' }))).toBe('not_permitted')
      expect(await code(teamForOrg(as(C.owner)))).toBe('ok')
    }, 180_000)

    it('lets the officer keep the compliance programme on a store bound to them, and nobody else', async () => {
      const { bare, as } = await setUp()
      const officer = as(C.officer)
      const draft = await saveBusinessRiskDraft(officer, { content: completeBra(), basedOnRevisionId: null })
      await signOffBusinessRisk(officer, { revisionId: draft.revisionId, reviewDue: '2027-12-09' })
      expect((await businessRiskForOfficer(officer)).current).not.toBeNull()
      const policy = await savePolicyVersion(as(C.deputy), { topicId: 'sanctions', title: 'Demo sanctions policy', ownerUserId: P.officer, reviewDue: '2027-12-01', body: 'Demo policy body.', basedOnVersionId: null })
      await approvePolicy(officer, { topicId: 'sanctions', versionId: policy.versionId })
      expect((await policiesForOfficer(officer)).rows.find((row) => row.topicId === 'sanctions')).toBeDefined()
      const { courseId } = await saveCourse(officer, { courseId: null, title: 'Demo induction', content: ['red_flags'], roles: ['agent'], dueBy: null, repeatMonths: null })
      await recordTrainingCompletion(officer, { courseId, userIds: [P.agent], completedOn: '2026-12-08', evidence: 'Demo attendance sheet DEMO-ATT-9301' })
      expect((await trainingForOfficer(officer)).courses.map((course) => course.courseId)).toContain(courseId)
      const rows = (await bare.riskAssessments.list(ORG)).filter((row) => row.subjectType === 'programme')
      expect(rows.length).toBeGreaterThanOrEqual(5)

      /* Nobody else writes one: refused by the app, and refused by the database when the app is bypassed. */
      for (const who of [C.owner, C.agent, C.viewer, C.otherOfficer]) {
        if (who.orgId === ORG) expect(await code(saveBusinessRiskDraft(as(who), { content: completeBra(), basedOnRevisionId: null })), who.role).not.toBe('ok')
        const raw = storeBoundToPerson((db as TestDatabase).client, { userId: who.userId, aal: 'aal2' })
        expect(await code(raw.riskAssessments.append(ORG, { subjectType: 'programme', subjectId: 'business', score: 0, rating: 'none', factors: [], engineVersion: 'programme/1', packVersion: 'demo' })), who.role).not.toBe('ok')
      }
      /* An officer whose session has not passed the second factor writes nothing either. */
      expect(await code(saveCourse(as(C.officer, 'aal1'), { courseId: null, title: 'Demo course', content: [], roles: ['agent'], dueBy: null, repeatMonths: null }))).not.toBe('ok')
      expect((await bare.riskAssessments.list(ORG)).filter((row) => row.subjectType === 'programme').length).toBe(rows.length)
    }, 180_000)

    it('lets a dealer officer keep a supplier file on a store bound to them, and nobody else', async () => {
      const { bare, as } = await setUp()
      const officer = as(C.dealerOfficer)
      const { supplierId } = await openSupplierFile(officer, { kind: 'company', displayName: 'Demo Bound Supplier', country: 'AE' })
      await recordSupplierOrigin(officer, { supplierId, originCountry: 'AE', goldForm: 'melted_recyclable', description: 'Demo origin note.' })
      await recordSupplierCheck(officer, { supplierId, requirementId: 'supplier_check.each_supply', outcome: 'done', note: 'Demo licence seen.' })
      const file = await supplierFileForOfficer(officer, { supplierId })
      expect(file.supplier.name).toBe('Demo Bound Supplier')
      const written = (await bare.riskAssessments.list(DEALER_ORG)).filter((row) => row.subjectType === 'supplier_file')
      expect(written.length).toBe(3)

      for (const who of [C.dealerOwner, C.officer, C.cspOfficer]) {
        expect(await code(recordSupplierCheck(as(who), { supplierId, requirementId: 'supplier_check.each_supply', outcome: 'done', note: 'x' })), who.userId).not.toBe('ok')
        const raw = storeBoundToPerson((db as TestDatabase).client, { userId: who.userId, aal: 'aal2' })
        expect(await code(raw.riskAssessments.append(DEALER_ORG, { subjectType: 'supplier_file', subjectId: `supplier:${supplierId}`, score: 0, rating: 'none', factors: [], engineVersion: 'supplier-file/1', packVersion: 'demo' }))).not.toBe('ok')
      }
      expect((await bare.riskAssessments.list(DEALER_ORG)).filter((row) => row.subjectType === 'supplier_file').length).toBe(3)
    }, 180_000)

    it('lets an engagement officer record entries on a store bound to them; staff read none of them', async () => {
      const { bare, as } = await setUp()
      const staff = as(C.cspStaff)
      const opened = await openEngagement(staff, {
        serviceId: 'nominee_shareholder',
        title: 'Demo bound engagement',
        reference: 'DEMO-ENG-9301',
        client: { kind: 'company', displayName: 'Demo Bound Holdings Ltd', residenceCountry: 'AE', nationalityCountry: 'AE' },
      })
      await addEngagementOwner(staff, { engagementId: opened.engagementId, parentPartyId: opened.clientPartyId, kind: 'individual', displayName: 'Demo Bound Owner', ownershipPercent: 100 })
      const officer = as(C.cspOfficer)
      expect(await code(assessEngagementRisk(officer, { engagementId: opened.engagementId }))).toBe('ok')
      expect(await code(recordEngagementRedFlag(officer, { engagementId: opened.engagementId, flagId: 'csp.flag.TC-241', note: 'Demo note for a test.' }))).toBe('ok')
      const control = engagementControls(getSectorPack('ae.csp'), 'nominee_shareholder')[0]
      if (control === undefined) throw new Error('no control in the pack')
      expect(await code(confirmEngagementControl(officer, { engagementId: opened.engagementId, controlId: control.id, note: 'Demo control note.' }))).toBe('ok')
      const view = await engagementForOfficer(officer, { engagementId: opened.engagementId })
      expect(JSON.stringify(view)).toContain('csp.flag.TC-241')
      expect((await bare.riskAssessments.list(CSP_ORG)).filter((row) => row.subjectType === 'engagement').length).toBe(2)

      /* Staff read their engagement without a word of the red flag. */
      expect(JSON.stringify(await engagementForStaff(staff, { engagementId: opened.engagementId }))).not.toMatch(/TC-241|red flag|Demo note for a test/i)
      expect(await code(recordEngagementRedFlag(staff, { engagementId: opened.engagementId, flagId: 'csp.flag.TC-241', note: 'x' }))).not.toBe('ok')
      const raw = storeBoundToPerson((db as TestDatabase).client, { userId: P.cspStaff, aal: 'aal2' })
      expect(await code(raw.riskAssessments.append(CSP_ORG, { subjectType: 'engagement', subjectId: `engagement:${opened.engagementId}`, score: 0, rating: 'none', factors: [], engineVersion: 'engagement/1', packVersion: 'demo' }))).not.toBe('ok')
      expect(await raw.riskAssessments.list(CSP_ORG)).toEqual([])
    }, 180_000)
  })
}

suite('main use-cases on a store bound to the person (PGlite)', createTestDatabase)

const serverUrl = process.env['IDENTLAYER_TEST_DATABASE_URL']
if (serverUrl !== undefined && serverUrl.length > 0) {
  suite('main use-cases on a store bound to the person (Postgres server)', () => createServerTestDatabase(serverUrl))
}
