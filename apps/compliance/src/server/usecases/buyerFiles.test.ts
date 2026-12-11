import { createSlidingWindowRateLimiter, fileNumberFor, renderBuyerFilePdf, rootHashNamedInPdf, sha256Hex, type EventRecord } from '@identlayer/core'
import { beforeEach, describe, expect, it } from 'vitest'
import { seededHarness, type Harness } from '../../test/harness'
import { DEMO_ORGS } from '../personas'
import {
  addParty,
  brokersForDeveloper,
  buyerFilePdfForDeveloper,
  buyerFilePdfForOfficer,
  buyerFilesForParty,
  createDeal,
  developerSettings,
  issueBuyerFile,
  issuePartyLink,
  openPartyLink,
  projectsForDeveloper,
  publicFileCheck,
  recordConsent,
  shareBuyerFile,
  sharedFileForDeveloper,
  sharedFilesForDeveloper,
  UseCaseError,
  verifyBuyerFileForDeveloper,
  withdrawBuyerFileShare,
  type Ctx,
} from './index'

const REALTY = DEMO_ORGS.realty.id
const DEVELOPMENTS = DEMO_ORGS.developments.id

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

async function open(token: string): Promise<Ctx> {
  const limiter = createSlidingWindowRateLimiter({ limit: 500, windowMs: 60_000, now: () => h.now.getTime() })
  const opened = await openPartyLink({ system: h.system, now: h.now, rateLimiter: limiter }, { token, clientKey: 'files' })
  if (!opened.ok) throw new Error(opened.reason)
  return h.viaLink(opened.actor)
}

/** The buyer on the seed's cleared deal, Marina Gate 2 unit 1203. They agreed to sharing through their link. */
async function clearedBuyer(): Promise<{ dealId: string; partyId: string }> {
  const dealId = h.seed.deals.cleared
  const rows = await h.host.store.dealParties.list(REALTY, { dealId, side: 'buyer' })
  const partyId = rows[0]?.partyId
  if (partyId === undefined) throw new Error('The seed should have a buyer on the cleared deal')
  return { dealId, partyId }
}

/** A new buyer the officer clears as a person, with or without their consent to sharing. */
async function newClearedBuyer(consent: boolean) {
  const { deal } = await createDeal(h.as('agent'), { type: 'sale', emirate: 'Dubai', community: 'Demo Files Court', unit: '4', tenure: 'freehold', priceAed: 900_000 })
  const { party } = await addParty(h.as('agent'), { dealId: deal.id, side: 'buyer', kind: 'individual', displayName: 'Demo Buyer Files', residenceCountry: 'AE', nationalityCountry: 'AE' })
  const link = await issuePartyLink(h.as('agent'), { partyId: party.id, dealId: deal.id })
  const holder = await open(link.token)
  await recordConsent(holder, { partyId: party.id, kind: 'checks', textVersion: 'en-test', locale: 'en', accepted: true })
  if (consent) await recordConsent(holder, { partyId: party.id, kind: 'share_with_developer', textVersion: 'en-test', locale: 'en', accepted: true })
  /* The engine would want every check done first; this test is about files, so the decision goes straight into the store, as the officer. */
  await h.host.store.decisions.append(h.as('officer').caller as never, REALTY, { subjectType: 'party', subjectId: party.id, decision: 'proceed', reason: 'Demo reason: secret wording that must not travel.' })
  return { dealId: deal.id, partyId: party.id }
}

async function issueAndShare() {
  const buyer = await clearedBuyer()
  const issued = await issueBuyerFile(h.as('officer'), buyer)
  const { share } = await shareBuyerFile(h.as('officer'), { fileId: issued.file.id, toOrgId: DEVELOPMENTS })
  return { ...buyer, issued, share }
}

describe('issueBuyerFile', () => {
  it('issues a manifest, a PDF that names its root hash, and an event, for a cleared buyer', async () => {
    const { dealId, partyId } = await clearedBuyer()
    const issued = await issueBuyerFile(h.as('officer'), { dealId, partyId })
    expect(issued.fileNumber).toBe(fileNumberFor(issued.file.rootHash))
    expect(issued.file.manifest.entries.map((entry) => entry.path)).toEqual(['checks.json', 'spine.json', 'summary.json'])
    const pdf = await buyerFilePdfForOfficer(h.as('officer'), { fileId: issued.file.id })
    expect(pdf.fileName).toBe(`${issued.fileNumber}.pdf`)
    expect(rootHashNamedInPdf(pdf.bytes)).toBe(issued.file.rootHash)
    const text = String.fromCharCode(...pdf.bytes)
    for (const expected of [issued.fileNumber, 'Demo Buyer Haddad', 'Demo Realty', 'Sara Demo', `https://demo.identlayer.test/f/${issued.fileNumber}`, 'What was checked']) expect(text).toContain(expected)
    /* No screening result, rating, decision reason or report wording. */
    expect(text).not.toMatch(/Demo reason|rating|risk|match|\bREAR\b|\bSTR\b|report|suspici/i)
    const events = (await h.host.store.events.list(h.as('officer').caller as never, REALTY, { subjectId: partyId, kind: 'file.issued' })) as EventRecord[]
    expect(events.length).toBeGreaterThanOrEqual(2)
  })

  it('needs the named officer, a buyer, and a decision that cleared them', async () => {
    const buyer = await clearedBuyer()
    for (const persona of ['agent', 'owner', 'viewer', 'developer-owner'] as const) expect(await code(() => issueBuyerFile(h.as(persona), buyer)), persona).toBe('not_permitted')
    expect(await code(() => issueBuyerFile(h.as('managed-officer', REALTY), buyer))).toBe('not_permitted')
    const sellers = await h.host.store.dealParties.list(REALTY, { dealId: buyer.dealId, side: 'seller' })
    expect(await code(() => issueBuyerFile(h.as('officer'), { dealId: buyer.dealId, partyId: sellers[0]?.partyId ?? '' }))).toBe('invalid_input')
    expect(await code(() => issueBuyerFile(h.as('officer'), { dealId: h.seed.deals.palmCourt, partyId: h.seed.parties.palmCourtBuyer }))).toBe('blocked')
    expect(await code(() => issueBuyerFile(h.as('officer'), { dealId: h.seed.deals.highRisk, partyId: h.seed.parties.highRiskBuyer }))).toBe('blocked')
    expect(await code(() => issueBuyerFile(h.as('officer'), { dealId: buyer.dealId, partyId: 'no-such-party' }))).toBe('not_found')
  })
})

describe('sharing', () => {
  it('is refused until the buyer agrees through their own link', async () => {
    const buyer = await newClearedBuyer(false)
    const issued = await issueBuyerFile(h.as('officer'), buyer)
    expect(await code(() => shareBuyerFile(h.as('officer'), { fileId: issued.file.id, toOrgId: DEVELOPMENTS }))).toBe('blocked')
    expect((await sharedFilesForDeveloper(h.as('developer-owner'))).map((file) => file.fileId)).not.toContain(issued.file.id)
  })

  it('is the named officer\'s act, once per file and developer, and can be withdrawn; a new version can be shared', async () => {
    const buyer = await newClearedBuyer(true)
    const issued = await issueBuyerFile(h.as('officer'), buyer)
    expect(await code(() => shareBuyerFile(h.as('owner'), { fileId: issued.file.id, toOrgId: DEVELOPMENTS }))).toBe('not_permitted')
    expect(await code(() => shareBuyerFile(h.as('agent'), { fileId: issued.file.id, toOrgId: DEVELOPMENTS }))).toBe('not_permitted')
    const { share } = await shareBuyerFile(h.as('officer'), { fileId: issued.file.id, toOrgId: DEVELOPMENTS })
    expect(await code(() => shareBuyerFile(h.as('officer'), { fileId: issued.file.id, toOrgId: DEVELOPMENTS }))).toBe('conflict')
    expect(await code(() => withdrawBuyerFileShare(h.as('agent'), { shareId: share.id }))).toBe('not_permitted')
    expect(await code(() => withdrawBuyerFileShare(h.as('owner'), { shareId: share.id }))).toBe('not_permitted')
    await withdrawBuyerFileShare(h.as('officer'), { shareId: share.id })
    expect(await code(() => withdrawBuyerFileShare(h.as('officer'), { shareId: share.id }))).toBe('conflict')
    expect(await code(() => withdrawBuyerFileShare(h.as('officer'), { shareId: 'no-such-share' }))).toBe('not_found')
    /* The share row stays: shares are append-only. */
    expect(await h.host.store.shares.get(REALTY, share.id)).not.toBeNull()
    /*
     * The same file is not shared with the same developer again, as the
     * database keeps one share per file and developer (unique (file_id,
     * to_org_id); question 352). Before the shares pass local mode allowed it.
     */
    expect(await code(() => shareBuyerFile(h.as('officer'), { fileId: issued.file.id, toOrgId: DEVELOPMENTS }))).toBe('conflict')
    expect(await h.host.store.shares.list(REALTY, { fileId: issued.file.id })).toHaveLength(1)
    /* A file issued again is a new version, and it can be shared. */
    const reissued = await issueBuyerFile(h.as('officer'), buyer)
    const again = await shareBuyerFile(h.as('officer'), { fileId: reissued.file.id, toOrgId: DEVELOPMENTS })
    expect(again.share.id).not.toBe(share.id)
  })
})

describe('what the file says about the deal', () => {
  it('says the buyer is cleared and nothing about where the rest of the deal stands', async () => {
    /* The buyer is cleared as a person; the deal itself has no decision yet (the seller may still be with compliance). */
    const buyer = await newClearedBuyer(true)
    const issued = await issueBuyerFile(h.as('officer'), buyer)
    await shareBuyerFile(h.as('officer'), { fileId: issued.file.id, toOrgId: DEVELOPMENTS })
    const view = await sharedFileForDeveloper(h.as('developer-owner'), { fileId: issued.file.id })
    expect(view.summary?.status).toBe('cleared')
    const pdf = String.fromCharCode(...(await buyerFilePdfForDeveloper(h.as('developer-owner'), { fileId: issued.file.id })).bytes)
    expect(pdf).not.toMatch(/with compliance|deal status/i)
  })
})

describe('sharing after the buyer is no longer cleared', () => {
  for (const decision of ['hold', 'decline', 'exit_relationship'] as const) {
    it(`is refused once a later decision (${decision}) replaced the one that cleared the buyer`, async () => {
      const buyer = await newClearedBuyer(true)
      const issued = await issueBuyerFile(h.as('officer'), buyer)
      /* Later the officer stops clearing the buyer. The file issued earlier still says "Cleared"; it must not go out. */
      h.now = new Date(h.now.getTime() + 60_000)
      await h.host.store.decisions.append(h.as('officer').caller as never, REALTY, { subjectType: 'party', subjectId: buyer.partyId, decision, reason: 'Demo reason: later decision.' })
      expect(await code(() => shareBuyerFile(h.as('officer'), { fileId: issued.file.id, toOrgId: DEVELOPMENTS }))).toBe('blocked')
      /* The panel no longer offers to issue or share. */
      expect((await buyerFilesForParty(h.as('officer'), { partyId: buyer.partyId })).cleared).toBe(false)
      expect((await sharedFilesForDeveloper(h.as('developer-owner'))).map((file) => file.fileId)).not.toContain(issued.file.id)
    })
  }

  it('is refused when the deal the file was issued on is no longer cleared', async () => {
    const buyer = await newClearedBuyer(true)
    const issued = await issueBuyerFile(h.as('officer'), buyer)
    h.now = new Date(h.now.getTime() + 60_000)
    await h.host.store.decisions.append(h.as('officer').caller as never, REALTY, { subjectType: 'deal', subjectId: buyer.dealId, decision: 'hold', reason: 'Demo reason: on hold.' })
    expect(await code(() => shareBuyerFile(h.as('officer'), { fileId: issued.file.id, toOrgId: DEVELOPMENTS }))).toBe('blocked')
  })
})

describe('the developer', () => {
  it('lists, opens and downloads a shared file, and every read is in the brokerage\'s access log', async () => {
    const { issued } = await issueAndShare()
    const developer = h.as('developer-member')
    const before = (await h.host.store.accessLog.list(REALTY, { fileId: issued.file.id })).length
    const list = await sharedFilesForDeveloper(developer)
    expect(list.find((file) => file.fileId === issued.file.id)).toMatchObject({ intact: true, fileNumber: issued.fileNumber, brokerage: 'Demo Realty' })
    const view = await sharedFileForDeveloper(developer, { fileId: issued.file.id })
    expect(view).toMatchObject({ intact: true, rootHash: issued.file.rootHash, hasPdf: true, summary: { buyer: 'Demo Buyer Haddad', status: 'cleared' } })
    const pdf = await buyerFilePdfForDeveloper(developer, { fileId: issued.file.id })
    expect(rootHashNamedInPdf(pdf.bytes)).toBe(issued.file.rootHash)
    const log = await h.host.store.accessLog.list(REALTY, { fileId: issued.file.id })
    expect(log.length).toBe(before + 3)
    expect(log.at(-1)).toMatchObject({ viewerUserId: 'user-demo-developer-member', viewerOrgId: DEVELOPMENTS })
    const panel = await buyerFilesForParty(h.as('officer'), { partyId: issued.file.subjectId })
    expect(panel.versions[0]?.access[0]).toMatchObject({ viewer: 'Mariam Demo', organisation: 'Demo Developments' })
  })

  it('cannot see a file that was not shared with them, nor one whose sharing was withdrawn', async () => {
    const buyer = await clearedBuyer()
    const unshared = await issueBuyerFile(h.as('officer'), buyer)
    const developer = h.as('developer-owner')
    expect(await code(() => sharedFileForDeveloper(developer, { fileId: unshared.file.id }))).toBe('not_found')
    expect(await code(() => buyerFilePdfForDeveloper(developer, { fileId: unshared.file.id }))).toBe('not_found')
    const { share } = await shareBuyerFile(h.as('officer'), { fileId: unshared.file.id, toOrgId: DEVELOPMENTS })
    expect((await sharedFileForDeveloper(developer, { fileId: unshared.file.id })).intact).toBe(true)
    await withdrawBuyerFileShare(h.as('officer'), { shareId: share.id })
    const logged = (await h.host.store.accessLog.list(REALTY, { fileId: unshared.file.id })).length
    expect(await code(() => sharedFileForDeveloper(developer, { fileId: unshared.file.id }))).toBe('not_found')
    expect(await code(() => buyerFilePdfForDeveloper(developer, { fileId: unshared.file.id }))).toBe('not_found')
    expect((await sharedFilesForDeveloper(developer)).map((file) => file.fileId)).not.toContain(unshared.file.id)
    expect((await h.host.store.accessLog.list(REALTY, { fileId: unshared.file.id })).length).toBe(logged)
  })

  it('is refused a file whose stored content or PDF has changed, and nothing is logged', async () => {
    const { issued } = await issueAndShare()
    const developer = h.as('developer-owner')
    const renditions = await h.host.store.files.list(REALTY, { kind: 'buyer_file_pdf', subjectId: issued.file.id })
    const pdfPath = `${renditions[0]?.storagePath}/buyer-file.pdf`
    const original = (await h.gateways.storage.get(pdfPath)) ?? new Uint8Array()
    const changed = original.slice()
    changed[100] = (changed[100] ?? 0) ^ 1
    await h.gateways.storage.put({ path: pdfPath, bytes: changed })
    const logged = (await h.host.store.accessLog.list(REALTY, { fileId: issued.file.id })).length
    expect(await code(() => buyerFilePdfForDeveloper(developer, { fileId: issued.file.id }))).toBe('blocked')
    expect(await code(() => buyerFilePdfForOfficer(h.as('officer'), { fileId: issued.file.id }))).toBe('blocked')
    await h.gateways.storage.put({ path: pdfPath, bytes: original })
    await h.gateways.storage.put({ path: `${issued.file.storagePath}/summary.json`, bytes: new TextEncoder().encode('{"buyer":"Someone else"}') })
    expect(await sharedFileForDeveloper(developer, { fileId: issued.file.id })).toMatchObject({ intact: false, summary: null, checks: null, entries: [] })
    expect(await code(() => buyerFilePdfForDeveloper(developer, { fileId: issued.file.id }))).toBe('blocked')
    expect((await h.host.store.accessLog.list(REALTY, { fileId: issued.file.id })).length).toBe(logged)
  })

  it('searches its files by buyer, place, broker or file number', async () => {
    const { issued } = await issueAndShare()
    const developer = h.as('developer-owner')
    expect((await sharedFilesForDeveloper(developer, { query: 'haddad' })).map((file) => file.fileId)).toContain(issued.file.id)
    expect((await sharedFilesForDeveloper(developer, { query: issued.fileNumber.toLowerCase() })).map((file) => file.fileId)).toEqual([issued.file.id])
    expect(await sharedFilesForDeveloper(developer, { query: 'nothing like this' })).toEqual([])
    expect(await code(() => sharedFilesForDeveloper(h.as('agent')))).toBe('not_permitted')
  })

  it('learns nothing about reports, matches or risk from anything it can call', async () => {
    const { issued } = await issueAndShare()
    const developer = h.as('developer-owner')
    const everything = {
      list: await sharedFilesForDeveloper(developer),
      view: await sharedFileForDeveloper(developer, { fileId: issued.file.id }),
      projects: await projectsForDeveloper(developer),
      brokers: await brokersForDeveloper(developer),
      settings: await developerSettings(developer),
      verify: await verifyBuyerFileForDeveloper(developer, { rootHash: issued.file.rootHash }),
    }
    expect(JSON.stringify(everything)).not.toMatch(/\bREAR\b|\bSTR\b|\bSAR\b|report|suspici|match_|possible match|rating|Demo reason/i)
    expect(String.fromCharCode(...(await buyerFilePdfForDeveloper(developer, { fileId: issued.file.id })).bytes)).not.toMatch(/report|suspici|rating|Demo reason/i)
  })
})

describe('verifying a file', () => {
  it('verifies a root hash or an unchanged PDF, and refuses one changed byte or an unknown file with a reason', async () => {
    const { issued } = await issueAndShare()
    const developer = h.as('developer-owner')
    expect(await verifyBuyerFileForDeveloper(developer, { rootHash: issued.file.rootHash.toUpperCase() })).toMatchObject({ state: 'verified', fileNumber: issued.fileNumber, brokerage: 'Demo Realty', sharedFileId: issued.file.id })
    const { bytes } = await buyerFilePdfForDeveloper(developer, { fileId: issued.file.id })
    expect(await verifyBuyerFileForDeveloper(developer, { pdf: bytes })).toMatchObject({ state: 'verified', fileNumber: issued.fileNumber })
    const changed = bytes.slice()
    const at = String.fromCharCode(...bytes).indexOf('Demo Buyer Haddad')
    changed[at] = 'X'.charCodeAt(0)
    expect(await verifyBuyerFileForDeveloper(developer, { pdf: changed })).toEqual({ state: 'changed', fileNumber: issued.fileNumber })
    expect(await verifyBuyerFileForDeveloper(developer, { rootHash: sha256Hex('nothing we issued') })).toEqual({ state: 'unknown' })
    expect(await verifyBuyerFileForDeveloper(developer, { pdf: new TextEncoder().encode('not a pdf at all') })).toEqual({ state: 'unknown' })
    expect(await code(() => verifyBuyerFileForDeveloper(developer, { rootHash: 'abc' }))).toBe('invalid_input')
    expect(await code(() => verifyBuyerFileForDeveloper(h.as('agent'), { rootHash: issued.file.rootHash }))).toBe('not_permitted')
  })

  it('does not point a developer to a file that is not shared with them', async () => {
    const buyer = await clearedBuyer()
    const unshared = await issueBuyerFile(h.as('officer'), buyer)
    expect(await verifyBuyerFileForDeveloper(h.as('developer-owner'), { rootHash: unshared.file.rootHash })).toMatchObject({ state: 'verified', sharedFileId: null })
  })

  it('refuses a PDF in our layout that we never issued', async () => {
    const { issued } = await issueAndShare()
    const forged = renderBuyerFilePdf({
      fileNumber: issued.fileNumber,
      rootHash: issued.file.rootHash,
      createdAt: '2026-12-09T06:00:00.000Z',
      logo: { mark: 'M0 0H1V1Z', word: 'M0 0H1V1Z', width: 1, height: 1 },
      documentLabel: 'Buyer file', fileNumberLabel: 'File number', title: 'Demo Buyer Forged', subtitle: 'x', status: { label: 'Cleared', tone: 'cleared' },
      facts: [], checksTitle: 'x', checks: [], officerTitle: 'x', officerLine: 'x', integrityTitle: 'x', integrityBody: 'x', rootHashLabel: 'x', contentsLabel: 'x', entries: [],
      verifyLabel: 'x', verifyUrl: 'https://example.test', footer: 'x', pageLabel: 'Page {page} of {pages}', metaTitle: 'x', metaSubject: 'x',
    })
    expect(await verifyBuyerFileForDeveloper(h.as('developer-owner'), { pdf: forged })).toEqual({ state: 'changed', fileNumber: issued.fileNumber })
  })
})

describe('the public check', () => {
  it('confirms a file number and a root hash without personal data', async () => {
    const { issued } = await issueAndShare()
    const deps = { system: h.system, storage: h.gateways.storage }
    const result = await publicFileCheck(deps, { fileNumber: issued.fileNumber.toLowerCase() })
    expect(result).toEqual({ state: 'verified', fileNumber: issued.fileNumber, brokerage: 'Demo Realty', issuedAt: issued.file.createdAt, rootHashMatches: null, rootHashInvalid: false })
    expect(JSON.stringify(result)).not.toMatch(/Haddad|Marina|1203|cleared/i)
    expect(await publicFileCheck(deps, { fileNumber: issued.fileNumber, rootHash: issued.file.rootHash })).toMatchObject({ rootHashMatches: true })
    expect(await publicFileCheck(deps, { fileNumber: issued.fileNumber, rootHash: sha256Hex('other') })).toMatchObject({ rootHashMatches: false })
    expect(await publicFileCheck(deps, { fileNumber: issued.fileNumber, rootHash: 'abc' })).toMatchObject({ rootHashMatches: null, rootHashInvalid: true })
    expect(await publicFileCheck(deps, { fileNumber: 'IL-0000-0000-0000' })).toEqual({ state: 'unknown' })
    expect(await publicFileCheck(deps, { fileNumber: 'nonsense' })).toEqual({ state: 'unknown' })
    await h.gateways.storage.put({ path: `${issued.file.storagePath}/checks.json`, bytes: new TextEncoder().encode('{}') })
    expect(await publicFileCheck(deps, { fileNumber: issued.fileNumber })).toEqual({ state: 'record_broken', fileNumber: issued.fileNumber })
  })
})

describe('the officer\'s panel', () => {
  it('shows versions, consent, developers, shares with their withdrawal, and is closed to agents and developers', async () => {
    const { issued, share, partyId } = await issueAndShare()
    await withdrawBuyerFileShare(h.as('officer'), { shareId: share.id })
    const panel = await buyerFilesForParty(h.as('officer'), { partyId })
    expect(panel).toMatchObject({ isBuyer: true, cleared: true, canAct: true, developers: [{ id: DEVELOPMENTS, name: 'Demo Developments' }] })
    expect(panel.consentAt).not.toBeNull()
    expect(panel.versions[0]).toMatchObject({ fileId: issued.file.id, intact: true, hasPdf: true })
    expect(panel.versions[0]?.shares[0]).toMatchObject({ shareId: share.id, developer: 'Demo Developments' })
    expect(panel.versions[0]?.shares[0]?.withdrawnAt).not.toBeNull()
    expect((await buyerFilesForParty(h.as('owner'), { partyId })).canAct).toBe(false)
    expect(await code(() => buyerFilesForParty(h.as('agent'), { partyId }))).toBe('not_permitted')
    expect(await code(() => buyerFilesForParty(h.as('developer-owner'), { partyId }))).toBe('not_permitted')
    expect(await code(() => buyerFilePdfForOfficer(h.as('agent'), { fileId: issued.file.id }))).toBe('not_permitted')
  })

  it('tells a party that is not cleared or not a buyer apart', async () => {
    expect(await buyerFilesForParty(h.as('officer'), { partyId: h.seed.parties.palmCourtBuyer })).toMatchObject({ isBuyer: true, cleared: false, versions: [] })
    const sellers = await h.host.store.dealParties.list(REALTY, { dealId: h.seed.deals.cleared, side: 'seller' })
    expect(await buyerFilesForParty(h.as('officer'), { partyId: sellers[0]?.partyId ?? '' })).toMatchObject({ isBuyer: false, dealId: null })
  })
})

describe('the developer portal pages', () => {
  it('lists projects and brokers from the files shared with the developer, and the developer\'s own settings', async () => {
    const projects = await projectsForDeveloper(h.as('developer-owner'))
    expect(projects.map((row) => row.community).sort()).toEqual(['Creek Vista', 'Marina Gate 2'])
    expect(projects.every((row) => row.brokerages.includes('Demo Realty'))).toBe(true)
    expect(await brokersForDeveloper(h.as('developer-owner'))).toEqual([expect.objectContaining({ orgId: REALTY, name: 'Demo Realty', files: 2 })])
    const settings = await developerSettings(h.as('developer-member'))
    expect(settings).toMatchObject({ organisation: 'Demo Developments', you: { name: 'Mariam Demo', role: 'viewer' } })
    expect(settings.members.map((member) => member.name)).toEqual(['Mariam Demo', 'Yousef Demo'])
    for (const call of [projectsForDeveloper, brokersForDeveloper, developerSettings]) expect(await code(() => call(h.as('officer')))).toBe('not_permitted')
  })
})

describe('the file spine on a shared buyer file', () => {
  it('shows the developer the checks done and the clearing decision, and nothing officer-only', async () => {
    const { partyId, issued } = await issueAndShare()
    const view = await sharedFileForDeveloper(h.as('developer-owner'), { fileId: issued.file.id })
    expect(view.spine).not.toBeNull()
    const kinds = (view.spine ?? []).map((entry) => entry.kind)
    expect(kinds).toContain('buyer_cleared')
    for (const kind of kinds) expect(['identity_checked', 'screened', 'funds_verified', 'buyer_cleared']).toContain(kind)
    /* Every hash is one of the brokerage's events about the buyer or the deal that nobody outside compliance is kept from. */
    const events = (await h.host.store.events.list(h.as('officer').caller as never, REALTY)) as EventRecord[]
    for (const entry of view.spine ?? []) {
      const event = events.find((item) => item.hash === entry.hash)
      expect(event?.officerOnly).toBe(false)
      expect(Object.keys(entry).sort()).toEqual(['at', 'hash', 'kind', 'officer'])
    }
    const officerOnly = events.filter((event) => event.officerOnly && event.subjectId === partyId).map((event) => event.hash)
    const text = JSON.stringify(view)
    for (const hash of officerOnly) expect(text).not.toContain(hash)
    expect(text).not.toMatch(/"seq"|"prevHash"|report|suspici|on_hold|match|risk/i)
  })

  it('is fixed at issue: a hold or a decline recorded later does not reach the file', async () => {
    const { partyId, issued } = await issueAndShare()
    const before = (await sharedFileForDeveloper(h.as('developer-owner'), { fileId: issued.file.id })).spine
    const { recordDecision } = await import('./index')
    await recordDecision(h.as('officer'), { subjectType: 'party', subjectId: partyId, decision: 'hold', reason: 'Demo reason for a later hold' })
    expect((await sharedFileForDeveloper(h.as('developer-owner'), { fileId: issued.file.id })).spine).toEqual(before)
  })

  it('a file whose stored spine was changed is refused, like any other entry', async () => {
    const { issued } = await issueAndShare()
    await h.gateways.storage.put({ path: `${issued.file.storagePath}/spine.json`, bytes: new TextEncoder().encode('[]') })
    const view = await sharedFileForDeveloper(h.as('developer-owner'), { fileId: issued.file.id })
    expect(view.intact).toBe(false)
    expect(view.spine).toBeNull()
  })
})
