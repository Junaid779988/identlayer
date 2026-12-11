/**
 * The use-cases bound-usecases.postgres.test.ts does not reach, on stores
 * bound to each signed-in person, as in supabase mode (./bound-store.ts,
 * personBase() in ../context.ts): the managed desk, the developer workspace,
 * the platform admin screens, team invitations, settings and billing, the
 * inspection pack, onboarding and the sample deal, and screening. Each with
 * the people who must be refused.
 *
 * On PGlite with every migration and, when IDENTLAYER_TEST_DATABASE_URL names
 * a throwaway Postgres server (docs/SUPABASE.md), on that server too. Link
 * holders and the system port use the service role store, as the app does.
 * The accounts gateway is the fake sign-in provider's (createFakeAccounts),
 * as in a supabase-mode end to end run.
 */
import { approvedRowId, createSlidingWindowRateLimiter, DEMO_LIST_ENTRIES, dubaiDate, type Caller, type OrgType, type Store } from '@identlayer/core'
import { createAuthPeople, createPostgresInvitations, createPostgresStore, organisationIdsOfPerson } from '@identlayer/db'
import { createServerTestDatabase, createTestDatabase, type TestDatabase } from '@identlayer/db/testing'
import { afterEach, describe, expect, it } from 'vitest'
import { TEST_BASE_URL, TEST_CLOCK } from '../../test/harness'
import { buildLinkCtx, buildUserCtx } from '../ctx-factory'
import { createMemoryGateways } from '../gateways'
import { createSystemPort } from '../system'
import {
  addHandoffNote,
  addParty,
  addSampleDeal,
  assessPartyRisk,
  approvalsForPlatform,
  billingOverview,
  brokersForDeveloper,
  buyerFilePdfForDeveloper,
  changeRole,
  choosePlan,
  chooseSector,
  clientsForDesk,
  completeOnboarding,
  createDeal,
  declareSourceOfFunds,
  deskAssessPartyRisk,
  deskClient,
  deskConsole,
  deskDownloadInspectionPack,
  deskExportInspectionPack,
  deskFlagSuspicion,
  deskIssueBuyerFile,
  deskMarkReportFiled,
  deskMarkReportReady,
  deskQueue,
  deskRecordDecision,
  deskRecordEnhancedCheck,
  deskRecordMatchDecision,
  deskRescreenParties,
  deskRunScreening,
  deskSaveCourse,
  deskShareBuyerFile,
  deskVerifySourceOfFunds,
  deskWithdrawBuyerFileShare,
  developerSettings,
  downloadInspectionPack,
  emergencyAccessForOfficer,
  emergencyForPlatform,
  emergencyRecordForPlatform,
  exportInspectionPack,
  finishTeamStep,
  giveLinkConsent,
  inspectionPackForOfficer,
  inspectionPageForOfficer,
  inviteMember,
  issueBuyerFile,
  issuePartyLink,
  LINK_CONSENT_VERSION,
  listsForPlatform,
  matchesForOfficer,
  monitoringForOfficer,
  onboardingForOwner,
  openBillingPortal,
  openDeskClient,
  openPartyLink,
  organisationSettings,
  organisationsForPlatform,
  packsForPlatform,
  plansForBilling,
  plansForPlatform,
  platformOrganisation,
  projectsForDeveloper,
  recordDecision,
  recordMatchDecision,
  reportsForOfficer,
  requestEmergencyAccess,
  rescreenParties,
  reviewOfficerApproval,
  runIdentityCheck,
  runScreening,
  saveOrganisationDetails,
  setOrganisationEmergencyState,
  shareBuyerFile,
  sharedFileForDeveloper,
  sharedFilesForDeveloper,
  startCheckout,
  submitLinkFlow,
  submitOfficerApproval,
  teamForOrg,
  updateBranding,
  usageForPlatform,
  verifyBuyerFileForDeveloper,
  verifySourceOfFunds,
  withdrawBuyerFileShare,
  UseCaseError,
  type Ctx,
} from '../usecases'
import { createFakeAccounts } from './accounts'
import { storeBoundToPerson } from './bound-store'
import { createMemoryFakeAuthBackend } from './fake-provider'
import { readEntry } from '../../test/entry-read'

const ORG = '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d'
const CLIENT = '2b3c4d5e-6f7a-4b8c-9d0e-1f2a3b4c5d6e'
const DESK = '3c4d5e6f-7a8b-4c9d-8e0f-2a3b4c5d6e7f'
const DEV = '4d5e6f7a-8b9c-4dae-9f10-3b4c5d6e7f80'
const PLATFORM = '5e6f7a8b-9cad-4ebf-a021-4c5d6e7f8091'
const NEW_ORG = '6f7a8b9c-adbe-4fc0-b132-5d6e7f8091a2'

const person = (n: number) => `7a8b9cad-becf-4d01-a243-${String(n).padStart(12, '0')}`
const P = {
  owner: person(1),
  admin: person(2),
  officer: person(3),
  agent: person(4),
  viewer: person(5),
  clientOwner: person(6),
  clientAgent: person(7),
  deskOwner: person(8),
  deskOfficer: person(9),
  deskAssistant: person(10),
  developer: person(11),
  platformAdmin: person(12),
  newOwner: person(13),
}

const caller = (userId: string, orgId: string, role: Caller['role'], orgType: OrgType = 'brokerage'): Caller => ({ userId, orgId, role, orgType })
const C = {
  owner: caller(P.owner, ORG, 'owner'),
  admin: caller(P.admin, ORG, 'admin'),
  officer: caller(P.officer, ORG, 'officer'),
  agent: caller(P.agent, ORG, 'agent'),
  viewer: caller(P.viewer, ORG, 'viewer'),
  clientOwner: caller(P.clientOwner, CLIENT, 'owner'),
  clientAgent: caller(P.clientAgent, CLIENT, 'agent'),
  deskOwner: caller(P.deskOwner, DESK, 'owner', 'managed_service'),
  deskOfficer: caller(P.deskOfficer, DESK, 'officer', 'managed_service'),
  deskAssistant: caller(P.deskAssistant, DESK, 'officer', 'managed_service'),
  developer: caller(P.developer, DEV, 'owner', 'developer'),
  platformAdmin: caller(P.platformAdmin, PLATFORM, 'admin', 'platform'),
  newOwner: caller(P.newOwner, NEW_ORG, 'owner'),
}

const PDF = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34, 0x0a, 0x25, 0x25, 0x45, 0x4f, 0x46])
const PERIOD = { from: '2026-12-01', to: '2026-12-09' }
const LISTED = DEMO_LIST_ENTRIES[0]?.names[0] ?? 'Khalid bin Demo Al Rashid'
const TIP_OFF = /report|REAR|STR\b|SAR\b|goaml|suspic/i

async function code(promise: Promise<unknown>): Promise<string> {
  try {
    await promise
    return 'ok'
  } catch (error) {
    if (error instanceof UseCaseError) return error.code
    return error instanceof Error ? `${error.name}: ${error.message}` : 'error'
  }
}

const organisation = (id: string, slug: string, type: OrgType, packs: string[]) => ({
  id,
  type,
  name: `Demo ${slug}`,
  slug,
  tradeLicenceNumber: type === 'brokerage' && packs.length > 0 ? 'DEMO-TL-COVER' : null,
  licensingAuthority: type === 'brokerage' && packs.length > 0 ? 'Demo Licensing Authority' : null,
  jurisdictionKind: type === 'brokerage' && packs.length > 0 ? ('mainland' as const) : null,
  goamlOrgReference: null,
  branding: {},
  sectorPackIds: packs,
  plan: null,
})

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
      await bare.organisations.insert(organisation(ORG, 'cover-realty', 'brokerage', ['ae.real_estate']))
      await bare.organisations.insert(organisation(CLIENT, 'cover-client', 'brokerage', ['ae.real_estate']))
      await bare.organisations.insert(organisation(DESK, 'cover-desk', 'managed_service', []))
      await bare.organisations.insert(organisation(DEV, 'cover-developments', 'developer', []))
      await bare.organisations.insert(organisation(PLATFORM, 'cover-platform', 'platform', []))
      await bare.organisations.insert(organisation(NEW_ORG, 'cover-new', 'brokerage', []))
      for (const c of Object.values(C)) await bare.memberships.insert(c.orgId, { userId: c.userId, role: c.role, mfaRequired: c.role !== 'agent' && c.role !== 'viewer' })
      /* The desk officer is the client's named officer; the assistant only assists there. */
      await bare.managedAssignments.insert(DESK, { clientOrgId: CLIENT, userId: P.deskOfficer, namedAsOfficer: true })
      await bare.managedAssignments.insert(DESK, { clientOrgId: CLIENT, userId: P.deskAssistant, namedAsOfficer: false })
      for (const [orgId, officer, outsourced] of [[ORG, P.officer, false], [CLIENT, P.deskOfficer, true]] as const) {
        const submission = crypto.randomUUID()
        const approval = { userId: officer, kind: 'officer' as const, outsourced, moetApprovalReference: 'DEMO-MOET-COVER', documentPath: `uploads/${orgId}/officer/demo.pdf` }
        await bare.officerApprovals.append(orgId, { id: submission, ...approval, approvedAt: null })
        await bare.officerApprovals.append(orgId, { id: approvedRowId(submission), ...approval, approvedAt: TEST_CLOCK.toISOString() })
      }
      const memory = createMemoryGateways()
      const simulator = memory.identity
      const backend = createMemoryFakeAuthBackend()
      const accounts = createFakeAccounts({ backend, createAuthUser: async (userId, email) => void (await opened.superuser(`insert into auth.users (id, email) values ($1::uuid, $2)`, [userId, email])), now: () => TEST_CLOCK })
      const gateways = {
        ...memory,
        accounts,
        identity: {
          ...simulator,
          provider: 'sumsub',
          startCheck: async (input: Parameters<typeof simulator.startCheck>[0]) => ({ ...(await simulator.startCheck(input)), provider: 'sumsub' }),
          fetchResult: async (input: Parameters<typeof simulator.fetchResult>[0]) => ({ ...(await simulator.fetchResult(input)), provider: 'sumsub' }),
        },
      }
      const system = createSystemPort(bare, { invitations: createPostgresInvitations(() => opened.client) })
      const base = { gateways, baseUrl: TEST_BASE_URL, now: TEST_CLOCK, system }
      const as = (who: Caller, orgId?: string, aal: 'aal1' | 'aal2' = who.role === 'agent' || who.role === 'viewer' ? 'aal1' : 'aal2'): Ctx =>
        buildUserCtx({ ...base, store: storeBoundToPerson(opened.client, { userId: who.userId, aal }) }, who, orgId)
      /** The same, at another time. */
      const asAt = (who: Caller, now: Date): Ctx => buildUserCtx({ ...base, now, store: storeBoundToPerson(opened.client, { userId: who.userId, aal: 'aal2' }) }, who)
      const viaLink = async (token: string): Promise<Ctx> => {
        const limiter = createSlidingWindowRateLimiter({ limit: 500, windowMs: 60_000, now: () => TEST_CLOCK.getTime() })
        const result = await openPartyLink({ system, now: TEST_CLOCK, rateLimiter: limiter }, { token, clientKey: 'cover' })
        if (!result.ok) throw new Error(result.reason)
        return buildLinkCtx({ ...base, store: bare }, result.actor)
      }
      /** An agent's deal with one buyer who finished their link, optionally agreeing to share with a developer. */
      const dealWithBuyer = async (agent: Caller, buyerName: string, shareWithDeveloper = false) => {
        const ctx = as(agent)
        const { deal } = await createDeal(ctx, { type: 'sale', emirate: 'Dubai', community: 'Demo Cover Court', unit: '7', tenure: 'freehold', priceAed: 2_000_000, permitOrTitleReference: 'DEMO-PERMIT-7301' })
        const { party } = await addParty(ctx, { dealId: deal.id, side: 'buyer', kind: 'individual', displayName: buyerName, residenceCountry: 'AE', nationalityCountry: 'AE' })
        const link = await issuePartyLink(ctx, { partyId: party.id, dealId: deal.id })
        await giveLinkConsent(await viaLink(link.token), { textVersion: LINK_CONSENT_VERSION, agreed: true, shareWithDeveloper })
        await runIdentityCheck(await viaLink(link.token), { simulatedOutcome: 'pass' })
        await declareSourceOfFunds(await viaLink(link.token), { sourceType: 'savings', amountAed: 400_000, description: 'Demo savings held at a demo bank.' })
        expect(await code(submitLinkFlow(await viaLink(link.token)))).toBe('ok')
        return { dealId: deal.id, partyId: party.id }
      }
      return { bare, as, asAt, viaLink, dealWithBuyer, backend, accounts }
    }

    it('runs the managed desk on a client, through the desk officer’s own store, and refuses the rest of the desk', async () => {
      const { bare, as, dealWithBuyer } = await setUp()
      const { dealId, partyId } = await dealWithBuyer(C.clientAgent, LISTED, true)

      const desk = as(C.deskOfficer)
      expect((await clientsForDesk(desk)).map((client) => client.orgId)).toContain(CLIENT)
      expect(await code(deskQueue(desk))).toBe('ok')
      expect(await code(deskClient(desk, { orgId: CLIENT }))).toBe('ok')
      expect(await code(addHandoffNote(desk, { orgId: CLIENT, note: 'Demo handoff note for a test.' }))).toBe('ok')
      expect(await openDeskClient(desk, { orgId: CLIENT })).toEqual({ orgId: CLIENT, name: 'Demo cover-client' })

      const client = as(C.deskOfficer, CLIENT)
      expect((await deskConsole(client)).client.name).toBe('Demo cover-client')
      expect(await code(deskRunScreening(client, { partyId }))).toBe('ok')
      const match = (await matchesForOfficer(client)).waiting.find((item) => item.partyId === partyId)
      expect(match).toBeDefined()
      expect(await code(deskRecordMatchDecision(client, await readEntry(client, { partyId, listEntryReference: match?.listEntryReference ?? '', decision: 'false_positive' as const, reason: 'Demo: different date of birth.' })))).toBe('ok')
      expect(await code(deskAssessPartyRisk(client, { partyId, dealId }))).toBe('ok')
      expect(await code(deskRecordEnhancedCheck(client, { subjectType: 'party', subjectId: partyId, measure: 'Demo measure', finding: 'Demo finding' }))).toBe('ok')
      const funds = (await bare.sourceOfFunds.list(CLIENT)).find((row) => row.partyId === partyId)
      expect(await code(deskVerifySourceOfFunds(client, { sourceOfFundsId: funds?.id ?? '', note: 'Demo: documents seen.' }))).toBe('ok')
      expect(await code(deskFlagSuspicion(client, { reportType: 'STR', dealId, partyId, reason: 'Demo grounds for a test.' }))).toBe('ok')
      const draft = (await reportsForOfficer(client)).drafts.find((item) => item.deal?.dealId === dealId)
      expect(draft).toBeDefined()
      expect(await code(deskMarkReportReady(client, { reportId: draft?.id ?? '' }))).toBe('ok')
      expect(await code(deskMarkReportFiled(client, { reportId: draft?.id ?? '', goamlReference: 'DEMO-GOAML-7301', filedOn: '2026-12-09' }))).toBe('ok')
      expect(await code(deskRecordDecision(client, { subjectType: 'party', subjectId: partyId, decision: 'proceed', reason: 'Demo reason' }))).toBe('ok')
      expect(await code(deskRecordDecision(client, { subjectType: 'deal', subjectId: dealId, decision: 'proceed', reason: 'Demo reason' }))).toBe('ok')
      const issued = await deskIssueBuyerFile(client, { dealId, partyId })
      expect(await code(deskShareBuyerFile(client, { fileId: issued.file.id, toOrgId: DEV }))).toBe('ok')
      const pack = await deskExportInspectionPack(client, { ...PERIOD, scope: 'all' })
      expect(await code(deskDownloadInspectionPack(client, { packId: pack.packId, format: 'zip' }))).toBe('ok')
      expect(await code(deskDownloadInspectionPack(client, { packId: pack.packId, format: 'pdf' }))).toBe('ok')
      expect(await code(deskRescreenParties(client))).toBe('ok')
      expect(await code(deskSaveCourse(client, { courseId: null, title: 'Demo desk course', content: ['red_flags'], roles: ['agent'], dueBy: null, repeatMonths: null }))).toBe('ok')

      /* The desk's own record shows the work done through it (officer-only lines on the desk's chain, read by the desk's named officer). */
      const activity = (await deskConsole(client)).activity.map((line) => line.action)
      expect(activity).toEqual(expect.arrayContaining(['party_screened', 'match_decision_recorded', 'report_raised', 'report_marked_ready', 'course_saved']))

      /* The assistant, the desk's owner and an officer before the second factor cannot work in the client's console. */
      expect(await code(deskConsole(as(C.deskAssistant, CLIENT)))).toBe('not_permitted')
      expect(await code(deskRecordDecision(as(C.deskAssistant, CLIENT), { subjectType: 'deal', subjectId: dealId, decision: 'hold', reason: 'Demo reason' }))).toBe('not_permitted')
      expect(await code(deskConsole(as(C.deskOwner, CLIENT)))).toBe('not_permitted')
      expect(await code(deskRecordDecision(as(C.deskOfficer, CLIENT, 'aal1'), { subjectType: 'deal', subjectId: dealId, decision: 'hold', reason: 'Demo reason' }))).not.toBe('ok')
      /* A desk officer cannot work on a brokerage that is not their client. */
      expect(await code(deskConsole(as(C.deskOfficer, ORG)))).not.toBe('ok')
      /* The client's agent learns nothing of the report. */
      const events = await as(C.clientAgent).store.events.list(C.clientAgent, CLIENT)
      expect(JSON.stringify(events)).not.toMatch(/report\.|desk\.report/)
    }, 240_000)

    it('lets a developer read a shared file and its access is logged; a withdrawn share and other people read nothing', async () => {
      const { bare, as, dealWithBuyer } = await setUp()
      const { dealId, partyId } = await dealWithBuyer(C.agent, 'Demo Cover Buyer', true)
      const officer = as(C.officer)
      await assessPartyRisk(officer, { partyId, dealId })
      const funds = (await bare.sourceOfFunds.list(ORG)).find((row) => row.partyId === partyId)
      await verifySourceOfFunds(officer, { sourceOfFundsId: funds?.id ?? '', note: 'Demo: documents seen.' })
      await recordDecision(officer, { subjectType: 'party', subjectId: partyId, decision: 'proceed', reason: 'Demo reason' })
      await recordDecision(officer, { subjectType: 'deal', subjectId: dealId, decision: 'proceed', reason: 'Demo reason' })
      const { file } = await issueBuyerFile(officer, { dealId, partyId })
      const { share } = await shareBuyerFile(officer, { fileId: file.id, toOrgId: DEV })

      const developer = as(C.developer)
      const files = await sharedFilesForDeveloper(developer)
      expect(files.map((item) => item.fileId)).toContain(file.id)
      expect(JSON.stringify(files)).not.toMatch(TIP_OFF)
      expect(await code(sharedFileForDeveloper(developer, { fileId: file.id }))).toBe('ok')
      expect(await code(buyerFilePdfForDeveloper(developer, { fileId: file.id }))).toBe('ok')
      expect((await verifyBuyerFileForDeveloper(developer, { rootHash: file.rootHash })).state).not.toBe('unknown')
      expect(await code(projectsForDeveloper(developer))).toBe('ok')
      expect(await code(brokersForDeveloper(developer))).toBe('ok')
      expect(await code(developerSettings(developer))).toBe('ok')
      const log = await bare.accessLog.list(ORG)
      expect(log.some((row) => row.viewerUserId === P.developer)).toBe(true)

      /* Nobody else in the brokerage opens the developer's view, and the developer reads no deal or party of the brokerage. */
      for (const who of [C.agent, C.owner, C.officer]) expect(await code(sharedFilesForDeveloper(as(who))), who.role).toBe('not_permitted')
      expect(await developer.store.deals.list(ORG)).toEqual([])
      expect(await developer.store.parties.list(ORG)).toEqual([])

      /* Straight to the database, as the Data API would: the developer reads the shared file and its PDF while the share stands. */
      const rawDeveloper = storeBoundToPerson((db as TestDatabase).client, { userId: P.developer, aal: 'aal2' })
      const pdfIds = (await bare.files.list(ORG)).filter((row) => row.kind === 'buyer_file_pdf' && row.subjectId === file.id).map((row) => row.id)
      expect(await rawDeveloper.files.get(ORG, file.id)).not.toBeNull()

      /*
       * Three withdrawals of the share at once (shares pass, 11 December 2026):
       * one is written and the others are a conflict, under the decider lock
       * and the database's events_one_share_withdrawal. On the server each
       * runs on its own connection at once. Before, each wrote an event.
       */
      const withdrawals = await Promise.all([1, 2, 3].map(() => code(withdrawBuyerFileShare(as(C.officer), { shareId: share.id }))))
      expect(withdrawals.sort()).toEqual(['conflict', 'conflict', 'ok'])
      expect(await bare.events.list(C.officer, ORG, { kind: 'file.share_withdrawn', subjectId: share.id })).toHaveLength(1)
      /* A file shared and withdrawn is not shared with that developer again: the database's one share per file and developer (question 352). */
      expect(await code(shareBuyerFile(officer, { fileId: file.id, toOrgId: DEV }))).toBe('conflict')
      expect((await sharedFilesForDeveloper(developer)).map((item) => item.fileId)).not.toContain(file.id)
      expect(await code(sharedFileForDeveloper(developer, { fileId: file.id }))).toBe('not_found')
      /* A withdrawn share opens nothing in the database either: not the file, not its PDF, and no read can be logged against it. */
      expect(await rawDeveloper.files.get(ORG, file.id)).toBeNull()
      expect((await rawDeveloper.files.list(ORG)).map((row) => row.id)).toEqual([])
      for (const id of pdfIds) expect(await rawDeveloper.files.get(ORG, id)).toBeNull()
      expect(await code(rawDeveloper.accessLog.append(ORG, { fileId: file.id, viewerUserId: P.developer, viewerOrgId: DEV } as never))).not.toBe('ok')
      expect(await rawDeveloper.shares.list(ORG)).toEqual([])
      expect((await bare.shares.list(ORG)).map((row) => row.id)).toEqual([share.id])
    }, 240_000)

    it('runs the platform admin screens on the admin’s own store, through the system port only', async () => {
      const { as, asAt } = await setUp()
      /* A new brokerage goes through onboarding on its owner's store and uploads an approval. */
      const owner = as(C.newOwner)
      expect(await code(saveOrganisationDetails(owner, { name: 'Demo Cover New', tradeLicenceNumber: 'DEMO-TL-7302', licensingAuthority: 'Demo Licensing Authority', jurisdictionKind: 'mainland' }))).toBe('ok')
      expect(await code(chooseSector(owner, { sectorPackId: 'ae.real_estate' }))).toBe('ok')
      const { submissionId } = await submitOfficerApproval(owner, { officer: { kind: 'new', name: 'Demo Cover Officer', email: 'demo.cover.officer@example.test' }, bytes: PDF, contentType: 'application/pdf', supervisorReference: 'DEMO-MOET-7302' })

      const admin = as(C.platformAdmin)
      expect((await organisationsForPlatform(admin)).length).toBeGreaterThanOrEqual(6)
      expect(await code(platformOrganisation(admin, { orgId: NEW_ORG }))).toBe('ok')
      const approvals = await approvalsForPlatform(admin)
      const waiting = approvals.find((item) => item.orgId === NEW_ORG)
      expect(waiting?.waiting).toBe(true)
      /* The officer's name comes from the accounts gateway in supabase mode too. */
      expect(waiting?.officerName).toBe('Demo Cover Officer')
      expect(await code(reviewOfficerApproval(admin, { orgId: NEW_ORG, submissionId, outcome: 'approved' }))).toBe('ok')
      expect(await code(plansForPlatform(admin))).toBe('ok')
      expect(await code(usageForPlatform(admin))).toBe('ok')
      expect(await code(packsForPlatform(admin))).toBe('ok')
      expect(await code(listsForPlatform(admin))).toBe('ok')
      expect(await code(emergencyForPlatform(admin))).toBe('ok')
      expect(await code(setOrganisationEmergencyState(admin, { orgId: ORG, state: 'read_only', reason: 'Demo reason for a test of the switch.' }))).toBe('ok')
      expect(await code(updateBranding(as(C.owner), { accentColour: '#0A6B5E' }))).toBe('blocked')
      expect(await code(setOrganisationEmergencyState(admin, { orgId: ORG, state: 'active', reason: 'Demo reason for a test of the switch.' }))).toBe('ok')

      /* Emergency access: written by the system port, read under the grant through the admin's own store. */
      /* The database stamps the start with its own clock, so the grant is asked for at the real time. */
      const live = asAt(C.platformAdmin, new Date())
      const grant = await requestEmergencyAccess(live, { orgId: ORG, reason: 'Demo reason: a customer asked for help.', hours: 1 })
      expect(await code(emergencyRecordForPlatform(asAt(C.platformAdmin, new Date()), { grantId: grant.grantId }))).toBe('ok')
      expect(JSON.stringify(await emergencyAccessForOfficer(as(C.officer))).length).toBeGreaterThan(0)

      /* Nobody outside the platform team reaches any of it. */
      for (const who of [C.owner, C.officer, C.agent, C.deskOfficer, C.developer]) {
        expect(await code(organisationsForPlatform(as(who))), who.role).toBe('not_permitted')
        expect(await code(approvalsForPlatform(as(who))), who.role).toBe('not_permitted')
        expect(await code(reviewOfficerApproval(as(who), { orgId: NEW_ORG, submissionId, outcome: 'approved' })), who.role).toBe('not_permitted')
      }
      /* The admin's own store reads no deal, party or report of a customer. */
      expect(await admin.store.deals.list(ORG)).toEqual([])
      expect(await admin.store.parties.list(ORG)).toEqual([])
    }, 240_000)

    it('runs the team page, invitations, settings and billing on the owner’s store, and refuses everyone else', async () => {
      const { bare, as } = await setUp()
      const owner = as(C.owner)
      const team = await teamForOrg(owner)
      expect(team.canManage).toBe(true)
      expect(team.members.map((member) => member.userId).sort()).toEqual([P.owner, P.admin, P.officer, P.agent, P.viewer].sort())
      expect(await code(inviteMember(owner, { email: 'demo.cover.new@example.test', role: 'agent' }))).toBe('ok')
      expect((await teamForOrg(owner)).invitations).toHaveLength(1)
      const viewerRow = (await bare.memberships.list(ORG, { userId: P.viewer }))[0]
      expect(await code(changeRole(owner, { membershipId: viewerRow?.id ?? '', role: 'agent' }))).toBe('ok')
      expect((await bare.memberships.get(ORG, viewerRow?.id ?? ''))?.role).toBe('agent')
      expect(await code(changeRole(as(C.admin), { membershipId: viewerRow?.id ?? '', role: 'viewer' }))).toBe('ok')
      expect(await code(organisationSettings(owner))).toBe('ok')
      expect(await code(updateBranding(owner, { accentColour: '#0A6B5E' }))).toBe('ok')
      expect((await bare.organisations.get(ORG))?.branding.accentColour).toBe('#0A6B5E')
      expect(await code(billingOverview(owner))).toBe('ok')
      expect(await code(plansForBilling(owner))).toBe('ok')
      expect(await code(startCheckout(owner, { planId: 'brokerage' }))).not.toBe('ok')
      expect(await code(openBillingPortal(owner))).not.toBe('ok')

      /* An agent, a viewer, the officer and an owner before the second factor change nothing. */
      const officerRow = (await bare.memberships.list(ORG, { userId: P.officer }))[0]
      for (const who of [C.agent, C.officer]) {
        expect(await code(inviteMember(as(who), { email: 'demo.cover.other@example.test', role: 'agent' })), who.role).toBe('not_permitted')
        expect(await code(changeRole(as(who), { membershipId: viewerRow?.id ?? '', role: 'admin' })), who.role).toBe('not_permitted')
        expect(await code(updateBranding(as(who), { accentColour: '#000000' })), who.role).toBe('not_permitted')
      }
      expect(await code(changeRole(owner, { membershipId: officerRow?.id ?? '', role: 'agent' }))).not.toBe('ok')
      expect(await code(billingOverview(as(C.agent)))).toBe('not_permitted')
      expect(await code(updateBranding(as(C.owner, undefined, 'aal1'), { accentColour: '#111111' }))).not.toBe('ok')
      /* Straight to the database, around the app: an agent cannot make themselves an admin. */
      const raw = storeBoundToPerson((db as TestDatabase).client, { userId: P.agent, aal: 'aal1' })
      const agentRow = (await bare.memberships.list(ORG, { userId: P.agent }))[0]
      expect(await code(raw.memberships.update(ORG, agentRow?.id ?? '', { role: 'admin' }))).not.toBe('ok')
      expect((await bare.memberships.get(ORG, agentRow?.id ?? ''))?.role).toBe('agent')
      expect((await bare.organisations.get(ORG))?.branding.accentColour).toBe('#0A6B5E')
    }, 240_000)

    it('exports the inspection pack on the officer’s store; nobody else exports or reads it', async () => {
      const { as, asAt, dealWithBuyer } = await setUp()
      await dealWithBuyer(C.agent, 'Demo Cover Buyer')
      const officer = as(C.officer)
      expect((await inspectionPageForOfficer(officer)).canExport).toBe(true)
      /*
       * The database stamps each row's created_at with its own clock, not the
       * test clock, so the period that must hold the new deal ends on the
       * database's day, and the export runs at that time (a period may not end
       * after the day of the request). At the test clock alone this failed on
       * any day after 9 December 2026. The deal is dated on its Dubai day, so
       * the period ends on that day too: the UTC date ended it a day early from
       * 20:00 UTC (00:00 in Dubai) and the pack held no deal.
       */
      const stamped = new Date()
      const dubaiDay = dubaiDate(stamped)
      const pack = await exportInspectionPack(asAt(C.officer, stamped), { from: PERIOD.from, to: dubaiDay, scope: 'all' })
      expect(pack.deals).toBeGreaterThan(0)
      expect(await code(inspectionPackForOfficer(officer, { packId: pack.packId }))).toBe('ok')
      expect(await code(downloadInspectionPack(officer, { packId: pack.packId, format: 'zip' }))).toBe('ok')
      expect(await code(downloadInspectionPack(officer, { packId: pack.packId, format: 'pdf' }))).toBe('ok')
      for (const who of [C.agent, C.viewer, C.admin, C.developer, C.deskOfficer]) {
        expect(await code(exportInspectionPack(as(who), { ...PERIOD, scope: 'all' })), who.role).not.toBe('ok')
        expect(await code(downloadInspectionPack(as(who), { packId: pack.packId, format: 'zip' })), who.role).not.toBe('ok')
      }
      expect(await code(exportInspectionPack(as(C.officer, undefined, 'aal1'), { ...PERIOD, scope: 'all' }))).not.toBe('ok')
      /* The owner exports too (brief 5): the pack and its ZIP on the owner's own store (20261210270000_owner_inspection_pack.sql). */
      const byOwner = await exportInspectionPack(asAt(C.owner, stamped), { from: PERIOD.from, to: dubaiDay, scope: 'all' })
      expect(await code(downloadInspectionPack(as(C.owner), { packId: byOwner.packId, format: 'zip' }))).toBe('ok')
      expect(await code(exportInspectionPack(as(C.owner, undefined, 'aal1'), { ...PERIOD, scope: 'all' }))).not.toBe('ok')

      /* In the database: the pack and its ZIP are read only by those who read reports, and a ZIP cannot pose as a buyer file's PDF. */
      const client = (db as TestDatabase).client
      const kinds = async (userId: string, aal: 'aal1' | 'aal2') => (await storeBoundToPerson(client, { userId, aal }).files.list(ORG)).map((row) => row.kind)
      expect(await kinds(P.officer, 'aal2')).toEqual(expect.arrayContaining(['inspection_pack', 'inspection_pack_zip']))
      for (const [userId, aal] of [[P.agent, 'aal1'], [P.admin, 'aal2'], [P.officer, 'aal1']] as const) expect((await kinds(userId, aal)).filter((kind) => kind.startsWith('inspection')), userId).toEqual([])
      const raw = storeBoundToPerson(client, { userId: P.officer, aal: 'aal2' })
      const manifest = { version: 1, entries: [] }
      const hash = 'a'.repeat(64)
      expect(await code(raw.files.append({ userId: P.officer, orgId: ORG, role: 'officer', orgType: 'brokerage' }, ORG, { kind: 'buyer_file_pdf', subjectId: pack.packId, manifest, rootHash: hash, storagePath: 'demo/none', retainUntil: null } as never))).not.toBe('ok')
      expect(await code(raw.files.append({ userId: P.officer, orgId: ORG, role: 'officer', orgType: 'brokerage' }, ORG, { kind: 'inspection_pack_zip', subjectId: crypto.randomUUID(), manifest, rootHash: hash, storagePath: 'demo/none', retainUntil: null } as never))).not.toBe('ok')
    }, 240_000)

    it('runs onboarding to the end on the owner’s store; the sample deal stays a local mode feature', async () => {
      const { bare, as } = await setUp()
      const owner = as(C.newOwner)
      await saveOrganisationDetails(owner, { name: 'Demo Cover New', tradeLicenceNumber: 'DEMO-TL-7303', licensingAuthority: 'Demo Licensing Authority', jurisdictionKind: 'mainland' })
      await chooseSector(owner, { sectorPackId: 'ae.real_estate' })
      const { submissionId } = await submitOfficerApproval(owner, { officer: { kind: 'new', name: 'Demo Cover Officer', email: 'demo.cover.officer2@example.test' }, bytes: PDF, contentType: 'application/pdf', supervisorReference: 'DEMO-MOET-7303' })
      await reviewOfficerApproval(as(C.platformAdmin), { orgId: NEW_ORG, submissionId, outcome: 'approved' })
      expect(await code(finishTeamStep(owner))).toBe('ok')
      expect(await code(choosePlan(owner, { planId: 'brokerage' }))).toBe('ok')
      expect(await code(completeOnboarding(owner))).toBe('ok')
      expect((await onboardingForOwner(owner)).progress.completed).toBe(true)
      /* In supabase mode no sample deal is written into a real organisation's append-only record. */
      expect(await code(addSampleDeal(owner))).toBe('not_configured')
      expect(await bare.deals.list(NEW_ORG)).toEqual([])
      /* The plan is written by the server only: the owner cannot change it straight in the database. */
      expect((await bare.organisations.get(NEW_ORG))?.plan).toBe('brokerage')
      const raw = storeBoundToPerson((db as TestDatabase).client, { userId: P.newOwner, aal: 'aal2' })
      expect(await code(raw.organisations.update(NEW_ORG, { plan: 'brokerage_managed' }))).not.toBe('ok')
      expect((await bare.organisations.get(NEW_ORG))?.plan).toBe('brokerage')
    }, 240_000)

    it('screens a party on the officer’s store, records the call and rescreens; agents get the same answers as always', async () => {
      const { bare, as, dealWithBuyer } = await setUp()
      const { dealId, partyId } = await dealWithBuyer(C.agent, LISTED)
      const officer = as(C.officer)
      expect(await code(runScreening(officer, { partyId }))).toBe('ok')
      const match = (await matchesForOfficer(officer)).waiting.find((item) => item.partyId === partyId)
      expect(match).toBeDefined()
      expect(await code(recordMatchDecision(officer, await readEntry(officer, { partyId, listEntryReference: match?.listEntryReference ?? '', decision: 'false_positive' as const, reason: 'Demo: a different person.', dealId })))).toBe('ok')
      expect(await code(rescreenParties(officer))).toBe('ok')
      expect(await code(monitoringForOfficer(officer))).toBe('ok')
      expect((await bare.matchDecisions.list(ORG)).length).toBe(1)

      /* An agent or admin may start a screening (every party is screened) and gets the same answer whatever it finds; a viewer may not. */
      for (const who of [C.agent, C.admin]) expect(await runScreening(as(who), { partyId }), who.role).toEqual({ screened: true })
      expect(await code(runScreening(as(C.viewer), { partyId }))).toBe('not_permitted')
      for (const who of [C.agent, C.viewer, C.admin]) expect(await code(matchesForOfficer(as(who))), who.role).not.toBe('ok')
      const agent = as(C.agent)
      expect(await agent.store.screenings.list(ORG)).toEqual([])
      expect(await agent.store.matchDecisions.list(ORG)).toEqual([])
      expect(await code(runScreening(as(C.officer, undefined, 'aal1'), { partyId }))).not.toBe('ok')
      /* Screening rows are the server's: nobody writes one straight to the database, the officer included. */
      const before = (await bare.screenings.list(ORG)).length
      for (const userId of [P.officer, P.agent]) {
        const raw = storeBoundToPerson((db as TestDatabase).client, { userId, aal: 'aal2' })
        expect(await code(raw.screenings.insert(ORG, { partyId, listId: 'demo', listVersionHash: 'b'.repeat(64), result: 'clear', matches: [] })), userId).not.toBe('ok')
      }
      expect((await bare.screenings.list(ORG)).length).toBe(before)
    }, 240_000)

    it('finds people and their organisations in the database, and takes an invitation back when the membership fails', async () => {
      const { as, bare, backend } = await setUp()
      const client = (db as TestDatabase).client
      await (db as TestDatabase).superuser(`update auth.users set email = $2, raw_user_meta_data = jsonb_build_object('display_name', 'Demo Cover Officer') where id = $1::uuid`, [P.officer, 'officer@demo-cover.test'])
      const people = createAuthPeople(client)
      expect(await people.findByEmail(' Officer@Demo-Cover.TEST ')).toMatchObject({ userId: P.officer, displayName: 'Demo Cover Officer' })
      expect(await people.findByEmail('nobody@demo-cover.test')).toBeNull()
      expect((await people.list()).map((row) => row.userId)).toContain(P.officer)
      expect(await organisationIdsOfPerson(client, P.deskOfficer)).toEqual([DESK])
      expect(await organisationIdsOfPerson(client, 'not-a-uuid')).toEqual([])
      /* The system port's direct query answers the same as reading every organisation. */
      const direct = createSystemPort(bare, { organisationsOfPerson: (userId) => organisationIdsOfPerson(client, userId) })
      for (const userId of Object.values(P)) expect(await direct.organisationsOfPerson(userId)).toEqual((await createSystemPort(bare).organisationsOfPerson(userId)).sort())

      /* An address Supabase Auth already holds is refused before any invitation goes out. */
      const memory = createMemoryGateways()
      const invited: string[] = []
      const withPeople = createFakeAccounts({ backend, people, createAuthUser: async (userId, email) => void invited.push(email), now: () => TEST_CLOCK })
      const base = { gateways: { ...memory, accounts: withPeople }, baseUrl: TEST_BASE_URL, now: TEST_CLOCK, system: createSystemPort(bare) }
      const owner = buildUserCtx({ ...base, store: storeBoundToPerson(client, { userId: P.newOwner, aal: 'aal2' }) }, C.newOwner)
      await saveOrganisationDetails(owner, { name: 'Demo Cover New', tradeLicenceNumber: 'DEMO-TL-7304', licensingAuthority: 'Demo Licensing Authority', jurisdictionKind: 'mainland' })
      await chooseSector(owner, { sectorPackId: 'ae.real_estate' })
      const submit = (email: string) => submitOfficerApproval(owner, { officer: { kind: 'new', name: 'Demo Cover Officer', email }, bytes: PDF, contentType: 'application/pdf', supervisorReference: 'DEMO-MOET-7304' })
      expect(await code(submit('officer@demo-cover.test'))).toBe('conflict')
      expect(invited).toEqual([])

      /* Here the invited person never reaches auth.users, so the membership cannot be written: the invitation is taken back. */
      expect(await code(submit('demo.cover.lost@example.test'))).not.toBe('ok')
      expect(invited).toEqual(['demo.cover.lost@example.test'])
      expect(backend.read().users.some((user) => user.email === 'demo.cover.lost@example.test')).toBe(false)
      expect((await bare.memberships.list(NEW_ORG)).map((row) => row.userId)).toEqual([P.newOwner])
      expect(await bare.officerApprovals.list(NEW_ORG)).toEqual([])
    }, 240_000)
  })
}

suite('more use-cases on a store bound to the person (PGlite)', createTestDatabase)

const serverUrl = process.env['IDENTLAYER_TEST_DATABASE_URL']
if (serverUrl !== undefined && serverUrl.length > 0) {
  suite('more use-cases on a store bound to the person (Postgres server)', () => createServerTestDatabase(serverUrl))
}
