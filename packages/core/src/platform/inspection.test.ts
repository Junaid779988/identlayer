import { describe, expect, it } from 'vitest'
import { createLocalStore } from './local-store'
import { sha256Hex } from './hash'
import { looksLikePdf } from './pdf'
import { readZip, writeZip } from './inspection-zip'
import { maskOfficerMaterial } from './officer-mask'
import {
  buildInspectionPack,
  hideInspectionPacks,
  INSPECTION_INDEX_ENTRY,
  INSPECTION_MANIFEST_ENTRY,
  INSPECTION_PACK_KIND,
  INSPECTION_PROGRAMME_RECORDS,
  inspectionJson,
  inspectionPeriodProblems,
  isCalendarDay,
  partyTree,
  programmeRecordsHeld,
  programmeRecordsNotHeld,
  renderInspectionIndexPdf,
  rootOfParty,
  selectInspectionDeals,
  verifyInspectionZip,
  withinPeriod,
  type InspectionIndexModel,
  type InspectionScopeData,
} from './inspection'

const AT = '2026-12-09T06:00:00.000Z'

const MODEL: InspectionIndexModel = {
  createdAt: AT,
  logo: { mark: 'M0 0H10V10H0Z', word: 'M12 0H40V10H12Z', width: 40, height: 10 },
  documentLabel: 'Inspection pack',
  headerNote: '1 November 2026 to 9 December 2026',
  title: 'Demo Realty',
  subtitle: 'Everything held in identlayer for the period.',
  facts: [
    { label: 'Period', value: '1 November 2026 to 9 December 2026' },
    { label: 'Exported by', value: 'Sara Demo' },
    { label: 'Scope', value: 'All deals' },
  ],
  sections: [
    { title: 'Deal files', rows: [{ title: 'Creek Vista, unit 702', lines: ['Demo Buyer Rahman, buyer. Identity passed.'], status: { label: 'With compliance', tone: 'progress' } }] },
    { title: 'Reports', rows: [], empty: 'No reports in this period.' },
  ],
  contentsTitle: 'Contents',
  contentsBody: 'Each entry and its SHA-256.',
  entries: [{ path: 'pack.json', detail: '120 bytes', sha256: sha256Hex('x') }],
  footer: 'Demo data. Exported from identlayer.',
  pageLabel: 'Page {page} of {pages}',
  metaTitle: 'Inspection pack',
  metaSubject: 'Demo Realty',
}

function pack() {
  const evidence = [
    { path: 'pack.json', bytes: inspectionJson({ period: { from: '2026-11-01', to: '2026-12-09' } }) },
    { path: 'deals/demo-1/deal.json', bytes: inspectionJson({ id: 'demo-1' }) },
    { path: 'reports/reports.json', bytes: inspectionJson([{ type: 'REAR', status: 'draft' }]) },
  ]
  return buildInspectionPack(evidence, renderInspectionIndexPdf(MODEL), AT)
}

describe('period', () => {
  it('knows a calendar day', () => {
    expect(isCalendarDay('2026-12-09')).toBe(true)
    expect(isCalendarDay('2026-02-30')).toBe(false)
    expect(isCalendarDay('2026-12-9')).toBe(false)
    expect(isCalendarDay(20261209)).toBe(false)
  })
  it('says what is wrong with a period', () => {
    expect(inspectionPeriodProblems({ from: '2026-11-01', to: '2026-12-09' }, '2026-12-09')).toEqual([])
    expect(inspectionPeriodProblems({ from: '2026-12-09', to: '2026-12-09' }, '2026-12-09')).toEqual([])
    expect(inspectionPeriodProblems({ from: 'x', to: '' }, '2026-12-09')).toEqual(['from_not_a_date', 'to_not_a_date'])
    expect(inspectionPeriodProblems({ from: '2026-12-09', to: '2026-12-01' }, '2026-12-09')).toEqual(['ends_before_it_starts'])
    expect(inspectionPeriodProblems({ from: '2026-12-01', to: '2026-12-10' }, '2026-12-09')).toEqual(['ends_in_the_future'])
  })
  it('includes both ends, as Dubai days (UTC+4; dates and webhooks pass)', () => {
    const period = { from: '2026-12-01', to: '2026-12-09' }
    expect(withinPeriod('2026-11-30T20:00:00.000Z', period)).toBe(true)
    expect(withinPeriod('2026-12-09T19:59:59.000Z', period)).toBe(true)
    expect(withinPeriod('2026-11-30T19:59:59.000Z', period)).toBe(false)
    expect(withinPeriod('2026-12-09T20:00:00.000Z', period)).toBe(false)
  })
})

describe('scope', () => {
  const data: InspectionScopeData = {
    deals: [
      { id: 'deal-new', createdAt: '2026-12-05T10:00:00.000Z' },
      { id: 'deal-old', createdAt: '2026-06-01T10:00:00.000Z' },
      { id: 'deal-quiet', createdAt: '2026-05-01T10:00:00.000Z' },
    ],
    dealParties: [
      { dealId: 'deal-new', partyId: 'buyer-a' },
      { dealId: 'deal-new', partyId: 'seller-b' },
      { dealId: 'deal-old', partyId: 'company-c' },
      { dealId: 'deal-quiet', partyId: 'buyer-d' },
    ],
    partyLinks: [
      { parentPartyId: 'company-c', childPartyId: 'owner-e' },
      { parentPartyId: 'owner-e', childPartyId: 'owner-f' },
    ],
    activity: [
      { subjectId: 'owner-f', at: '2026-12-02T09:00:00.000Z' },
      { subjectId: 'buyer-d', at: '2026-04-01T09:00:00.000Z' },
    ],
  }
  const period = { from: '2026-12-01', to: '2026-12-09' }

  it('walks the ownership records both ways', () => {
    expect(rootOfParty(data.partyLinks, 'owner-f')).toBe('company-c')
    expect(rootOfParty(data.partyLinks, 'buyer-a')).toBe('buyer-a')
    expect(partyTree(data.partyLinks, 'company-c')).toEqual(['company-c', 'owner-e', 'owner-f'])
  })

  it('holds every deal opened or touched in the period, oldest first', () => {
    expect(selectInspectionDeals(data, { kind: 'all' }, period)).toEqual([
      { dealId: 'deal-old', partyIds: ['company-c'] },
      { dealId: 'deal-new', partyIds: ['buyer-a', 'seller-b'] },
    ])
  })

  it('takes a chosen deal whole and a chosen party alone', () => {
    expect(selectInspectionDeals(data, { kind: 'selected', dealIds: ['deal-new'], partyIds: [] }, period)).toEqual([{ dealId: 'deal-new', partyIds: ['buyer-a', 'seller-b'] }])
    expect(selectInspectionDeals(data, { kind: 'selected', dealIds: [], partyIds: ['seller-b'] }, period)).toEqual([{ dealId: 'deal-new', partyIds: ['seller-b'] }])
    /* An owner chosen brings the customer it sits under. */
    expect(selectInspectionDeals(data, { kind: 'selected', dealIds: [], partyIds: ['owner-f'] }, period)).toEqual([{ dealId: 'deal-old', partyIds: ['company-c'] }])
  })

  it('leaves out what was not touched in the period, even when chosen', () => {
    expect(selectInspectionDeals(data, { kind: 'selected', dealIds: ['deal-quiet'], partyIds: [] }, period)).toEqual([])
    expect(selectInspectionDeals(data, { kind: 'selected', dealIds: ['no-such-deal'], partyIds: ['no-such-party'] }, period)).toEqual([])
  })
})

describe('programme records', () => {
  it('lists every record not held, each with requirement ids', () => {
    expect(programmeRecordsNotHeld([]).map((record) => record.id)).toEqual(['business_risk_assessment', 'policies', 'training', 'independent_audit'])
    expect(programmeRecordsNotHeld(['policies']).map((record) => record.id)).not.toContain('policies')
    for (const record of INSPECTION_PROGRAMME_RECORDS) expect(record.requirementIds.length).toBeGreaterThan(0)
  })

  it('holds a programme record once identlayer has one on record, and never the independent audit', () => {
    const row = (type: 'bra.revision' | 'bra.signoff' | 'policy.version' | 'policy.approval' | 'training.course' | 'training.completion') => ({ record: { type } })
    expect(programmeRecordsHeld([])).toEqual([])
    expect(programmeRecordsHeld([row('bra.revision')])).toEqual(['business_risk_assessment'])
    /* An approval alone, with no version, is not a policy. */
    expect(programmeRecordsHeld([row('policy.approval')])).toEqual([])
    expect(programmeRecordsHeld([row('training.completion')])).toEqual(['training'])
    const all = programmeRecordsHeld([row('training.course'), row('policy.version'), row('bra.signoff'), row('bra.revision')])
    expect(all).toEqual(['business_risk_assessment', 'policies', 'training'])
    expect(programmeRecordsNotHeld(all).map((record) => record.id)).toEqual(['independent_audit'])
  })
})

describe('the index PDF', () => {
  it('is a PDF, the same bytes for the same model', () => {
    const one = renderInspectionIndexPdf(MODEL)
    expect(looksLikePdf(one)).toBe(true)
    expect(sha256Hex(renderInspectionIndexPdf(MODEL))).toBe(sha256Hex(one))
  })
  it('runs onto more pages when the record is long', () => {
    const rows = Array.from({ length: 120 }, (_, index) => ({ title: `Demo deal ${index}`, lines: ['Demo Buyer, buyer. Identity passed.', 'Rating low.'] }))
    const long = renderInspectionIndexPdf({ ...MODEL, sections: [{ title: 'Deal files', rows }] })
    const count = Number(/\/Count (\d+)/.exec(new TextDecoder('latin1').decode(long))?.[1])
    expect(count).toBeGreaterThan(2)
  })
})

describe('a pack', () => {
  it('holds the evidence, the index and a manifest, and verifies', async () => {
    const built = pack()
    const paths = readZip(built.zip).map((entry) => entry.path)
    expect(paths).toEqual(['deals/demo-1/deal.json', INSPECTION_INDEX_ENTRY, INSPECTION_MANIFEST_ENTRY, 'pack.json', 'reports/reports.json'])
    expect(built.manifest.entries.map((entry) => entry.path)).not.toContain(INSPECTION_MANIFEST_ENTRY)
    const check = await verifyInspectionZip(built.zip, { expectedRootHash: built.manifest.rootHash })
    expect(check).toEqual({ ok: true, rootHash: built.manifest.rootHash })
  })

  it('is the same bytes when built again', () => {
    expect(sha256Hex(pack().zip)).toBe(sha256Hex(pack().zip))
  })

  it('refuses the reserved names as evidence', () => {
    expect(() => buildInspectionPack([{ path: INSPECTION_MANIFEST_ENTRY, bytes: new Uint8Array([1]) }], new Uint8Array([1]), AT)).toThrow()
  })

  it('fails when an entry was changed and the archive rebuilt around it', async () => {
    const built = pack()
    const tampered = readZip(built.zip).map((entry) =>
      entry.path === 'reports/reports.json' ? { path: entry.path, bytes: inspectionJson([{ type: 'REAR', status: 'filed' }]) } : entry,
    )
    const check = await verifyInspectionZip(writeZip(tampered, AT))
    expect(check.ok).toBe(false)
    expect(check.ok ? null : check.entry).toBe('reports/reports.json')
  })

  it('fails when a byte of the archive was changed', async () => {
    const built = pack()
    const changed = new Uint8Array(built.zip)
    changed[40] = (changed[40] ?? 0) ^ 0xff
    expect((await verifyInspectionZip(changed)).ok).toBe(false)
  })

  it('fails when an entry was removed, added, or the manifest rewritten to match', async () => {
    const built = pack()
    const entries = readZip(built.zip)
    expect((await verifyInspectionZip(writeZip(entries.filter((entry) => entry.path !== 'pack.json'), AT))).ok).toBe(false)
    const added = await verifyInspectionZip(writeZip([...entries, { path: 'extra.json', bytes: inspectionJson({}) }], AT))
    expect(added.ok ? null : added.entry).toBe('extra.json')
    /* A forger who rebuilds the manifest too is caught by the root hash recorded at export. */
    const forged = buildInspectionPack(
      [{ path: 'pack.json', bytes: inspectionJson({ forged: true }) }],
      renderInspectionIndexPdf(MODEL),
      AT,
    )
    expect((await verifyInspectionZip(forged.zip)).ok).toBe(true)
    expect((await verifyInspectionZip(forged.zip, { expectedRootHash: built.manifest.rootHash })).ok).toBe(false)
    expect((await verifyInspectionZip(writeZip(entries.filter((entry) => entry.path !== INSPECTION_MANIFEST_ENTRY), AT))).ok).toBe(false)
  })

  it('fails on something that is not a pack', async () => {
    expect(await verifyInspectionZip(new TextEncoder().encode('hello'))).toMatchObject({ ok: false, rootHash: null })
  })
})

describe('hiding packs from people outside compliance', () => {
  it('leaves no file row or access log row of a pack, and refuses to write one', async () => {
    const store = await createLocalStore()
    /* Files are issued by someone who may decide now (store pass): the officer an accepted approval names. */
    const officer = { userId: 'u-officer', orgId: 'org-1', role: 'officer', orgType: 'brokerage' } as const
    await store.memberships.insert('org-1', { userId: officer.userId, role: officer.role, mfaRequired: true })
    await store.officerApprovals.append('org-1', { userId: officer.userId, kind: 'officer', outsourced: false, moetApprovalReference: 'DEMO-APPROVAL', documentPath: null, approvedAt: '2026-12-01T00:00:00.000Z' })
    const built = pack()
    const packFile = await store.files.append(officer, 'org-1', { kind: INSPECTION_PACK_KIND, subjectId: 'org-1', manifest: built.manifest, rootHash: built.manifest.rootHash, storagePath: 'x', retainUntil: null })
    const other = await store.files.append(officer, 'org-1', { kind: 'buyer_file', subjectId: 'party-1', manifest: built.manifest, rootHash: built.manifest.rootHash, storagePath: 'y', retainUntil: null })
    const logged = await store.accessLog.append('org-1', { fileId: packFile.id, viewerUserId: 'u', viewerOrgId: 'org-1', at: AT })
    await store.accessLog.append('org-1', { fileId: other.id, viewerUserId: 'u', viewerOrgId: 'org-1', at: AT })

    for (const view of [hideInspectionPacks(store), maskOfficerMaterial(store)]) {
      expect((await view.files.list('org-1')).map((row) => row.kind)).toEqual(['buyer_file'])
      expect(await view.files.get('org-1', packFile.id)).toBeNull()
      expect((await view.accessLog.list('org-1')).map((row) => row.fileId)).toEqual([other.id])
      expect(await view.accessLog.get('org-1', logged.id)).toBeNull()
      await expect(view.files.append(officer, 'org-1', { kind: INSPECTION_PACK_KIND, subjectId: 'org-1', manifest: built.manifest, rootHash: built.manifest.rootHash, storagePath: 'z', retainUntil: null })).rejects.toThrow()
      await expect(view.accessLog.append('org-1', { fileId: packFile.id, viewerUserId: 'u', viewerOrgId: 'org-1', at: AT })).rejects.toThrow()
    }
    /* The bare store, which officers read through, still has it. */
    expect(await store.files.get('org-1', packFile.id)).not.toBeNull()
  })
})
