import { BRA_DIMENSION_IDS, emptyBra, INSPECTION_INDEX_ENTRY, INSPECTION_MANIFEST_ENTRY, looksLikePdf, readZip, sha256Hex, verifyInspectionZip, type EventRecord } from '@identlayer/core'
import { beforeEach, describe, expect, it } from 'vitest'
import { seededHarness, type Harness } from '../../test/harness'
import { DEMO_ORGS } from '../personas'
import {
  approvePolicy,
  downloadInspectionPack,
  exportInspectionPack,
  inspectionPackForOfficer,
  inspectionPageForOfficer,
  markReportFiled,
  markReportReady,
  recordTrainingCompletion,
  reportsForOfficer,
  saveBusinessRiskDraft,
  saveCourse,
  savePolicyVersion,
  signOffBusinessRisk,
  storeCaller,
  UseCaseError,
  type Ctx,
} from './index'

const REALTY = DEMO_ORGS.realty.id
/** The seed runs over the thirty days before 9 December 2026. */
const PERIOD = { from: '2026-11-01', to: '2026-12-09' }

let h: Harness
beforeEach(async () => {
  h = await seededHarness()
})

async function code(call: () => Promise<unknown>): Promise<string> {
  try {
    await call()
    return 'no error'
  } catch (error) {
    if (error instanceof UseCaseError) return error.code
    return (error as Error).name
  }
}

/** File the seed's STR on the declined deal, so the period holds a draft (the Creek Vista REAR) and a filed report. */
async function fileTheStr(): Promise<string> {
  const officer = h.as('officer')
  const { drafts } = await reportsForOfficer(officer)
  const str = drafts.find((report) => report.type === 'STR')
  if (str === undefined) throw new Error('The seed should have an STR draft')
  await markReportReady(officer, { reportId: str.id })
  await markReportFiled(officer, { reportId: str.id, goamlReference: 'DEMO-GOAML-STR-0007', filedOn: '2026-12-08' })
  return str.id
}

describe('exportInspectionPack', () => {
  it('assembles the period: deal files, the REAR draft, the filed report with its goAML reference, and verifies', async () => {
    const strId = await fileTheStr()
    const officer = h.as('officer')
    const exported = await exportInspectionPack(officer, { ...PERIOD, scope: 'all' })
    expect(exported.rootHash).toMatch(/^[0-9a-f]{64}$/)

    const view = await inspectionPackForOfficer(officer, { packId: exported.packId })
    expect(view.intact).toBe(true)
    const index = view.index
    if (index === null) throw new Error('The index should be readable')
    expect(index.organisation.name).toBe('Demo Realty')
    expect(index.exportedBy).toEqual({ name: 'Sara Demo', role: 'officer' })
    expect(index.officerApproval).toMatchObject({ status: 'approved', officer: 'Sara Demo', supervisorReference: 'DEMO-MOET-0001', requirementIds: ['ER-087', 'ER-093'] })
    /* Every Demo Realty deal was opened in the period; Demo Estates is another organisation and never appears. */
    expect(index.deals.map((deal) => deal.community)).toEqual(expect.arrayContaining(['Creek Vista', 'Demo Gardens', 'Marina Gate 2']))
    expect(index.deals.some((deal) => deal.community === 'Demo Bay')).toBe(false)

    const rear = index.reports.find((report) => report.type === 'REAR')
    expect(rear).toMatchObject({ status: 'draft', deal: { community: 'Creek Vista', unit: '702' }, deadline: { kind: 'not_confirmed' } })
    const str = index.reports.find((report) => report.reportId === strId)
    expect(str).toMatchObject({ type: 'STR', status: 'filed', goamlReference: 'DEMO-GOAML-STR-0007', filedBy: 'Sara Demo' })

    /* Each customer carries the identity result, the rating with its reasons and what each cites. */
    const creek = index.deals.find((deal) => deal.community === 'Creek Vista')
    const buyer = creek?.parties.find((party) => party.side === 'buyer')
    expect(buyer).toMatchObject({ name: 'Demo Buyer Rahman', identity: 'passed', rating: expect.any(String) })
    expect(buyer?.funds.documents).toBeGreaterThan(0)
    expect(creek?.decisions.some((decision) => decision.officer === 'Sara Demo' && decision.reason.startsWith('Demo reason'))).toBe(true)
    expect(index.chain).toMatchObject({ ok: true })
    expect(index.notHeld.map((record) => record.id)).toEqual(['business_risk_assessment', 'policies', 'training', 'independent_audit'])

    /* The ZIP verifies against the root hash recorded at export, and holds the index, the manifest and the documents. */
    const zip = await downloadInspectionPack(officer, { packId: exported.packId, format: 'zip' })
    expect(zip.contentType).toBe('application/zip')
    expect(sha256Hex(zip.bytes)).toBe(exported.zipSha256)
    expect(await verifyInspectionZip(zip.bytes, { expectedRootHash: exported.rootHash })).toEqual({ ok: true, rootHash: exported.rootHash })
    const paths = readZip(zip.bytes).map((entry) => entry.path)
    expect(paths).toEqual(expect.arrayContaining([INSPECTION_INDEX_ENTRY, INSPECTION_MANIFEST_ENTRY, 'reports/reports.json', 'record/events.json', 'record/access-log.json', 'organisation/officer-approval.json', 'index.json']))
    expect(paths.some((path) => /^deals\/[^/]+\/documents\/[0-9a-f]{64}\.pdf$/.test(path))).toBe(true)
    const reports = JSON.parse(new TextDecoder().decode(readZip(zip.bytes).find((entry) => entry.path === 'reports/reports.json')?.bytes)) as Array<{ type: string; goamlReference: string | null }>
    expect(reports.find((report) => report.type === 'STR')?.goamlReference).toBe('DEMO-GOAML-STR-0007')

    /* The index PDF is the one inside the ZIP. */
    const pdf = await downloadInspectionPack(officer, { packId: exported.packId, format: 'pdf' })
    expect(looksLikePdf(pdf.bytes)).toBe(true)
    expect(sha256Hex(pdf.bytes)).toBe(sha256Hex(readZip(zip.bytes).find((entry) => entry.path === INSPECTION_INDEX_ENTRY)?.bytes ?? new Uint8Array()))
  })

  it('downloads again later with the same hashes, and records every export and download', async () => {
    const officer = h.as('officer')
    const exported = await exportInspectionPack(officer, { ...PERIOD, scope: 'all' })
    const first = await downloadInspectionPack(officer, { packId: exported.packId, format: 'zip' })
    h.now = new Date('2027-03-01T08:00:00.000Z')
    const later = await downloadInspectionPack(h.as('deputy'), { packId: exported.packId, format: 'zip' })
    expect(sha256Hex(later.bytes)).toBe(sha256Hex(first.bytes))

    const events = (await h.host.store.events.list(storeCaller(officer), REALTY, { subjectType: 'inspection_pack' })) as EventRecord[]
    expect(events.map((event) => event.kind)).toEqual(['inspection.exported', 'inspection.downloaded', 'inspection.downloaded'])
    expect(events.every((event) => event.officerOnly)).toBe(true)
    const access = await h.host.store.accessLog.list(REALTY, { fileId: exported.packId })
    expect(access.map((row) => row.viewerUserId)).toEqual(['user-demo-officer', 'user-demo-officer', 'user-demo-deputy'])
    expect((await inspectionPackForOfficer(officer, { packId: exported.packId })).access).toHaveLength(3)
    expect((await h.host.store.events.verify(REALTY)).ok).toBe(true)
  })

  it('covers only what was chosen with a selected scope', async () => {
    const officer = h.as('officer')
    const exported = await exportInspectionPack(officer, { ...PERIOD, scope: 'selected', dealIds: [h.seed.deals.creekVista], partyIds: [] })
    const index = (await inspectionPackForOfficer(officer, { packId: exported.packId })).index
    expect(index?.deals.map((deal) => deal.community)).toEqual(['Creek Vista'])
    expect(index?.reports.map((report) => report.type)).toEqual(['REAR'])
    expect(index?.scope).toEqual({ kind: 'selected', deals: 1, parties: 0 })

    const byParty = await exportInspectionPack(officer, { ...PERIOD, scope: 'selected', dealIds: [], partyIds: [h.seed.parties.demoHoldings] })
    const partyIndex = (await inspectionPackForOfficer(officer, { packId: byParty.packId })).index
    expect(partyIndex?.deals).toHaveLength(1)
    expect(partyIndex?.deals[0]?.parties.map((party) => party.name)).toEqual(['Demo Holdings Ltd'])
    expect(partyIndex?.deals[0]?.parties[0]?.owners).toBe(2)
  })

  it('holds no deal file for a period before anything happened', async () => {
    const exported = await exportInspectionPack(h.as('officer'), { from: '2026-01-01', to: '2026-01-31', scope: 'all' })
    const index = (await inspectionPackForOfficer(h.as('officer'), { packId: exported.packId })).index
    expect(index?.deals).toEqual([])
    expect(index?.reports).toEqual([])
  })

  it('refuses a period that is not one, and a selected scope with nothing chosen', async () => {
    const officer = h.as('officer')
    expect(await code(() => exportInspectionPack(officer, { from: '2026-12-09', to: '2026-12-01', scope: 'all' }))).toBe('invalid_input')
    expect(await code(() => exportInspectionPack(officer, { from: '2026-12-01', to: '2026-12-31', scope: 'all' }))).toBe('invalid_input')
    expect(await code(() => exportInspectionPack(officer, { from: 'yesterday', to: '2026-12-01', scope: 'all' }))).toBe('invalid_input')
    expect(await code(() => exportInspectionPack(officer, { ...PERIOD, scope: 'selected' }))).toBe('invalid_input')
    expect(await code(() => exportInspectionPack(officer, { ...PERIOD, scope: 'selected', dealIds: ['no-such-deal'] }))).toBe('not_found')
    /* Another brokerage's deal is not there for this officer. */
    expect(await code(() => exportInspectionPack(officer, { ...PERIOD, scope: 'selected', dealIds: [h.seed.deals.estates] }))).toBe('not_found')
  })

  it('refuses a stored pack that was changed, and says so in the preview', async () => {
    const officer = h.as('officer')
    const exported = await exportInspectionPack(officer, { ...PERIOD, scope: 'all' })
    const path = `inspection/${REALTY}/${exported.rootHash}/reports/reports.json`
    await h.gateways.storage.put({ path, bytes: new TextEncoder().encode('[]\n'), contentType: 'application/json' })
    expect(await code(() => downloadInspectionPack(officer, { packId: exported.packId, format: 'zip' }))).toBe('blocked')
    expect(await code(() => downloadInspectionPack(officer, { packId: exported.packId, format: 'pdf' }))).toBe('blocked')
    const view = await inspectionPackForOfficer(officer, { packId: exported.packId })
    expect(view.intact).toBe(false)
    expect(view.index).toBeNull()
    expect((await inspectionPageForOfficer(officer)).packs[0]?.intact).toBe(false)
  })
})

describe('who may export, open and download a pack', () => {
  it('is the named officer, the deputy or the owner (brief 5), and nobody else', async () => {
    const exported = await exportInspectionPack(h.as('officer'), { ...PERIOD, scope: 'all' })
    expect(await code(() => exportInspectionPack(h.as('deputy'), { ...PERIOD, scope: 'all' }))).toBe('no error')
    expect(await code(() => exportInspectionPack(h.as('owner'), { ...PERIOD, scope: 'all' }))).toBe('no error')

    const outsiders: Array<[string, Ctx]> = [
      ['agent', h.as('agent')],
      ['agent-2', h.as('agent-2')],
      ['viewer', h.as('viewer')],
      ['developer-owner', h.as('developer-owner')],
      ['developer-member', h.as('developer-member')],
      ['platform-admin', h.as('platform-admin')],
      ['managed officer, not assigned here', h.as('managed-officer', REALTY)],
      ['system', h.asSystem(REALTY)],
    ]
    for (const [who, ctx] of outsiders) {
      expect(await code(() => exportInspectionPack(ctx, { ...PERIOD, scope: 'all' })), who).toMatch(/not_permitted|not_found/)
      expect(await code(() => inspectionPackForOfficer(ctx, { packId: exported.packId })), who).toMatch(/not_permitted|not_found/)
      expect(await code(() => downloadInspectionPack(ctx, { packId: exported.packId, format: 'zip' })), who).toMatch(/not_permitted|not_found/)
      expect(await code(() => downloadInspectionPack(ctx, { packId: exported.packId, format: 'pdf' })), who).toMatch(/not_permitted|not_found/)
    }
  })

  it('shows the owner the packs and the choices, and an officer who only assists the reason, with none', async () => {
    const exported = await exportInspectionPack(h.as('officer'), { ...PERIOD, scope: 'all' })
    const view = await inspectionPageForOfficer(h.as('owner'))
    expect(view).toMatchObject({ canExport: true, refusal: null })
    expect(view.packs.map((pack) => pack.packId)).toEqual([exported.packId])
    expect(view.deals.length).toBeGreaterThan(0)
    const assisting = await inspectionPageForOfficer(h.as('managed-officer', REALTY)).catch(() => null)
    if (assisting !== null) expect(assisting).toMatchObject({ canExport: false, refusal: 'not_named_officer', packs: [], deals: [], parties: [] })
    expect(await code(() => inspectionPageForOfficer(h.as('agent')))).toBe('not_permitted')
    expect(await code(() => inspectionPageForOfficer(h.as('developer-owner')))).toBe('not_permitted')
  })

  it('lists the packs and the choices for the officer, newest first', async () => {
    const one = await exportInspectionPack(h.as('officer'), { ...PERIOD, scope: 'all' })
    h.now = new Date('2026-12-09T09:00:00.000Z')
    const two = await exportInspectionPack(h.as('officer'), { from: '2026-12-01', to: '2026-12-09', scope: 'all' })
    const view = await inspectionPageForOfficer(h.as('officer'))
    expect(view.canExport).toBe(true)
    expect(view.packs.map((pack) => pack.packId)).toEqual([two.packId, one.packId])
    expect(view.packs.every((pack) => pack.intact)).toBe(true)
    expect(view.deals.length).toBeGreaterThan(5)
    expect(view.parties.some((party) => party.name === 'Demo Holdings Ltd')).toBe(true)
  })

  it('leaves no trace of a pack for anyone outside compliance: no file row, no access log row, no event', async () => {
    const exported = await exportInspectionPack(h.as('officer'), { ...PERIOD, scope: 'all' })
    for (const persona of ['agent', 'agent-2', 'viewer'] as const) {
      const ctx = h.as(persona)
      const files = await ctx.store.files.list(REALTY)
      expect(files.some((file) => file.kind.startsWith('inspection')), persona).toBe(false)
      expect(await ctx.store.files.get(REALTY, exported.packId), persona).toBeNull()
      expect((await ctx.store.accessLog.list(REALTY)).some((row) => row.fileId === exported.packId), persona).toBe(false)
      const events = await ctx.store.events.list(storeCaller(ctx), REALTY)
      expect(events.some((event) => event.kind.startsWith('inspection') || event.subjectType === 'inspection_pack'), persona).toBe(false)
    }
    const developer = h.as('developer-owner')
    expect(await developer.store.files.get(REALTY, exported.packId)).toBeNull()
  })
})

describe('review: people who are close to compliance but not the named officer', () => {
  const ESTATES = DEMO_ORGS.estates.id

  it('refuses a managed officer who is assigned to assist here but not named as the officer', async () => {
    const exported = await exportInspectionPack(h.as('officer'), { ...PERIOD, scope: 'all' })
    await h.host.store.managedAssignments.insert(DEMO_ORGS.desk.id, { clientOrgId: REALTY, userId: 'user-demo-managed-officer', namedAsOfficer: false })
    const assisting = h.as('managed-officer', REALTY)
    /* The assignment opens the officer's view of the client, so the page answers, but with nothing in it. */
    expect(await inspectionPageForOfficer(assisting)).toMatchObject({ canExport: false, refusal: 'not_named_officer', packs: [], deals: [], parties: [] })
    expect(await code(() => exportInspectionPack(assisting, { ...PERIOD, scope: 'all' }))).toBe('not_permitted')
    expect(await code(() => inspectionPackForOfficer(assisting, { packId: exported.packId }))).toBe('not_permitted')
    expect(await code(() => downloadInspectionPack(assisting, { packId: exported.packId, format: 'zip' }))).toBe('not_permitted')
    expect(await code(() => downloadInspectionPack(assisting, { packId: exported.packId, format: 'pdf' }))).toBe('not_permitted')
  })

  it('refuses an officer the current approval no longer names', async () => {
    const exported = await exportInspectionPack(h.as('officer'), { ...PERIOD, scope: 'all' })
    await h.host.store.officerApprovals.append(REALTY, {
      userId: 'user-demo-deputy',
      kind: 'officer',
      outsourced: false,
      moetApprovalReference: 'DEMO-MOET-0099',
      documentPath: null,
      approvedAt: h.now.toISOString(),
    })
    const replaced = h.as('officer')
    expect((await inspectionPageForOfficer(replaced)).packs).toEqual([])
    expect(await code(() => exportInspectionPack(replaced, { ...PERIOD, scope: 'all' }))).toBe('not_permitted')
    expect(await code(() => downloadInspectionPack(replaced, { packId: exported.packId, format: 'zip' }))).toBe('not_permitted')
  })

  it('lets the managed officer named for a client export that client, and keeps each organisation to its own packs', async () => {
    const named = h.as('managed-officer', ESTATES)
    const estatesPack = await exportInspectionPack(named, { ...PERIOD, scope: 'all' })
    const index = (await inspectionPackForOfficer(named, { packId: estatesPack.packId })).index
    expect(index?.organisation.name).toBe('Demo Estates')
    expect(index?.deals.every((deal) => deal.community !== 'Creek Vista')).toBe(true)

    const realtyPack = await exportInspectionPack(h.as('officer'), { ...PERIOD, scope: 'all' })
    /* Another organisation's pack is not there, whoever asks. */
    expect(await code(() => inspectionPackForOfficer(h.as('officer'), { packId: estatesPack.packId }))).toBe('not_found')
    expect(await code(() => downloadInspectionPack(h.as('officer'), { packId: estatesPack.packId, format: 'zip' }))).toBe('not_found')
    expect(await code(() => downloadInspectionPack(named, { packId: realtyPack.packId, format: 'zip' }))).toBe('not_found')
    /* The managed officer cannot reach Demo Realty's packs from the desk either: not named there. */
    expect(await code(() => inspectionPackForOfficer(h.as('managed-officer', REALTY), { packId: realtyPack.packId }))).toMatch(/not_permitted|not_found/)
  })

  it('refuses a buyer file id, a ZIP row id and nonsense as a pack id', async () => {
    const officer = h.as('officer')
    const exported = await exportInspectionPack(officer, { ...PERIOD, scope: 'all' })
    const others = (await h.host.store.files.list(REALTY)).filter((file) => file.id !== exported.packId)
    expect(others.some((file) => file.kind === 'inspection_pack_zip')).toBe(true)
    for (const file of others) {
      expect(await code(() => inspectionPackForOfficer(officer, { packId: file.id })), file.kind).toBe('not_found')
      expect(await code(() => downloadInspectionPack(officer, { packId: file.id, format: 'zip' })), file.kind).toBe('not_found')
    }
    expect(await code(() => downloadInspectionPack(officer, { packId: '', format: 'zip' }))).toBe('invalid_input')
    expect(await code(() => downloadInspectionPack(officer, { packId: exported.packId, format: 'json' as 'zip' }))).toBe('invalid_input')
  })

  it('writes nothing for a refused download: no access log row and no event', async () => {
    const exported = await exportInspectionPack(h.as('officer'), { ...PERIOD, scope: 'all' })
    const before = (await h.host.store.accessLog.list(REALTY, { fileId: exported.packId })).length
    for (const persona of ['agent', 'viewer'] as const) {
      await code(() => downloadInspectionPack(h.as(persona), { packId: exported.packId, format: 'zip' }))
    }
    expect((await h.host.store.accessLog.list(REALTY, { fileId: exported.packId })).length).toBe(before)
    const events = (await h.host.store.events.list(storeCaller(h.as('officer')), REALTY, { subjectType: 'inspection_pack' })) as EventRecord[]
    expect(events.map((event) => event.kind)).toEqual(['inspection.exported'])
  })
})

describe('review: the compliance programme (M8) goes into the pack once identlayer holds it', () => {
  it('lists every programme record as not held while none is on record', async () => {
    const exported = await exportInspectionPack(h.as('officer'), { ...PERIOD, scope: 'all' })
    const index = (await inspectionPackForOfficer(h.as('officer'), { packId: exported.packId })).index
    expect(index?.notHeld.map((record) => record.id)).toEqual(['business_risk_assessment', 'policies', 'training', 'independent_audit'])
    expect(index?.programme).toEqual({ businessRiskAssessment: null, policies: null, training: null })
    expect((await inspectionPageForOfficer(h.as('officer'))).notHeld.map((record) => record.id)).toHaveLength(4)
  })

  it('holds the business risk assessment, the policies with their documents, and the training records', async () => {
    const officer = h.as('officer')
    const content = emptyBra()
    content.methodology = 'Demo methodology.'
    content.appetite = 'medium'
    content.nationalAssessment = 'Demo reading of the national assessment.'
    for (const id of BRA_DIMENSION_IDS) {
      content.dimensions[id] = { likelihood: 'medium', impact: 'high', evidence: '', controls: 'Demo controls.', controlStrength: 'strong', residual: 'medium', rationale: '' }
    }
    content.overall = 'medium'
    const draft = await saveBusinessRiskDraft(officer, { content, basedOnRevisionId: null })
    await signOffBusinessRisk(officer, { revisionId: draft.revisionId, reviewDue: '2027-12-09', seniorManagement: { name: 'Omar Demo', role: 'Owner', approvedOn: '2026-12-09' } })
    const sanctions = await savePolicyVersion(officer, { topicId: 'sanctions', title: 'Demo sanctions policy', ownerUserId: 'user-demo-deputy', reviewDue: '2027-12-01', body: 'Screen every party.', basedOnVersionId: null })
    await approvePolicy(officer, { topicId: 'sanctions', versionId: sanctions.versionId })
    const pdf = new TextEncoder().encode('%PDF-1.4\n% Demo policy\n%%EOF\n')
    await savePolicyVersion(officer, { topicId: 'record_keeping', title: 'Demo record keeping', ownerUserId: 'user-demo-officer', reviewDue: '2027-12-01', document: { contentType: 'application/pdf', bytes: pdf }, basedOnVersionId: null })
    const { courseId } = await saveCourse(officer, { courseId: null, title: 'Demo induction', content: ['red_flags'], roles: ['agent'], dueBy: '2027-01-31', repeatMonths: 12 })
    await recordTrainingCompletion(officer, { courseId, userIds: ['user-demo-agent'], completedOn: '2026-12-08', evidence: 'Attendance sheet DEMO-ATT-1' })

    const exported = await exportInspectionPack(officer, { ...PERIOD, scope: 'all' })
    const index = (await inspectionPackForOfficer(officer, { packId: exported.packId })).index
    expect(index?.notHeld.map((record) => record.id)).toEqual(['independent_audit'])
    expect(index?.programme.businessRiskAssessment).toMatchObject({ current: { version: 1, signedBy: 'Sara Demo', overall: 'medium', reviewDue: '2027-12-09' }, draftVersion: null, requirementIds: ['FL-049', 'FL-050'] })
    const topics = index?.programme.policies?.topics ?? []
    expect(topics.find((topic) => topic.topicId === 'sanctions')).toMatchObject({ status: 'approved', approvedVersion: 1, approvedBy: 'Sara Demo' })
    expect(topics.find((topic) => topic.topicId === 'record_keeping')).toMatchObject({ status: 'awaiting_approval', approvedVersion: null })
    expect(topics.find((topic) => topic.topicId === 'confidentiality')).toMatchObject({ status: 'missing' })
    expect(index?.programme.training).toMatchObject({ courses: 1, completions: 1, requirementIds: ['ER-085', 'ER-091'] })
    expect((await inspectionPageForOfficer(officer)).notHeld.map((record) => record.id)).toEqual(['independent_audit'])

    const zip = await downloadInspectionPack(officer, { packId: exported.packId, format: 'zip' })
    expect((await verifyInspectionZip(zip.bytes, { expectedRootHash: exported.rootHash })).ok).toBe(true)
    const entries = readZip(zip.bytes)
    const read = (path: string) => JSON.parse(new TextDecoder().decode(entries.find((entry) => entry.path === path)?.bytes)) as Record<string, unknown>
    expect(read('programme/business-risk-assessment.json')).toMatchObject({ versions: [{ version: 1, content: { methodology: 'Demo methodology.' }, signOff: { signedBy: 'Sara Demo', seniorManagement: { name: 'Omar Demo' } } }] })
    expect(entries.some((entry) => entry.path === `programme/policies/documents/${sha256Hex(pdf)}.pdf` && sha256Hex(entry.bytes) === sha256Hex(pdf))).toBe(true)
    expect(read('programme/training.json')).toMatchObject({ completions: [{ person: 'Demo Agent', completedOn: '2026-12-08', evidence: 'Attendance sheet DEMO-ATT-1' }] })
    expect(read('record/not-held.json')).toEqual([{ record: 'independent_audit', heldInIdentlayer: false, requirementIds: ['ER-086'] }])
  })
})

describe('the owner exports the inspection pack (brief 5)', () => {
  it('exports, opens and downloads a pack, each written to the access log and the event chain in the owner\'s name', async () => {
    const owner = h.as('owner')
    const exported = await exportInspectionPack(owner, { ...PERIOD, scope: 'all' })
    expect(exported.reports).toBeGreaterThan(0)
    const view = await inspectionPackForOfficer(owner, { packId: exported.packId })
    expect(view.intact).toBe(true)
    expect(view.index?.exportedBy.name).toBe('Omar Demo')
    const zip = await downloadInspectionPack(owner, { packId: exported.packId, format: 'zip' })
    expect((await verifyInspectionZip(zip.bytes, { expectedRootHash: exported.rootHash })).ok).toBe(true)

    const log = await h.host.store.accessLog.list(REALTY, { fileId: exported.packId })
    expect(log.map((row) => row.viewerUserId)).toEqual(['user-demo-owner', 'user-demo-owner'])
    const events = (await h.host.store.events.list(storeCaller(h.as('officer')), REALTY, { subjectType: 'inspection_pack', subjectId: exported.packId })) as EventRecord[]
    expect(events.map((event) => [event.kind, event.actor, event.officerOnly])).toEqual([
      ['inspection.exported', 'user-demo-owner', true],
      ['inspection.downloaded', 'user-demo-owner', true],
    ])
    /* The officer sees the owner's export among the packs. */
    expect((await inspectionPageForOfficer(h.as('officer'))).packs.map((pack) => pack.packId)).toEqual([exported.packId])
  })

  it('needs no officer approval on record: exporting records no judgement', async () => {
    const officerApprovals = h.host.store.officerApprovals
    const original = officerApprovals.list.bind(officerApprovals)
    officerApprovals.list = async () => []
    try {
      expect(await code(() => exportInspectionPack(h.as('officer'), { ...PERIOD, scope: 'all' }))).toBe('blocked')
      expect(await code(() => exportInspectionPack(h.as('owner'), { ...PERIOD, scope: 'all' }))).toBe('no error')
    } finally {
      officerApprovals.list = original
    }
  })

  it('is refused to the owner of another brokerage, who learns nothing', async () => {
    const exported = await exportInspectionPack(h.as('owner'), { ...PERIOD, scope: 'all' })
    const otherOwner = h.asUser('user-demo-estates-owner')
    expect(await code(() => inspectionPackForOfficer(otherOwner, { packId: exported.packId }))).toBe('not_found')
    expect(await code(() => downloadInspectionPack(otherOwner, { packId: exported.packId, format: 'zip' }))).toBe('not_found')
    /* Their own export holds their own brokerage only. */
    const own = await exportInspectionPack(otherOwner, { ...PERIOD, scope: 'all' })
    expect((await h.host.store.files.get(REALTY, own.packId))).toBeNull()
  })
})
