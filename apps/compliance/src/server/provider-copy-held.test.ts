/**
 * The console's own copy of a party's documents from the identity provider
 * (hardening pass, 10 December 2026). Before, copyProviderDocuments put each
 * copy and its manifest in storage and only then wrote the events, so a
 * failure in between left personal documents in storage with no event and no
 * record of why they were there. Now the files are held (holdStorageWrites,
 * as the desk's held writes) and put in storage inside the events' write,
 * after them: a failure in between stores nothing, and asking again stores
 * each file once with its event.
 */
import { sha256Hex, type EventRecord, type Store } from '@identlayer/core'
import { beforeEach, describe, expect, it } from 'vitest'
import { seededHarness, type Harness } from '../test/harness'
import type { IdentityGateway, ProviderDocument } from './gateways/types'
import { DEMO_ORGS } from './personas'
import { addParty, copyProviderDocuments, createDeal, providerViewForOfficer, recordPayment, startVerification, type Ctx } from './usecases'
import { providerCopyManifestPath } from './usecases/providerScreening'

const REALTY = DEMO_ORGS.realty.id
const FRONT = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x44, 0x45, 0x4d, 0x4f])

let h: Harness
let partyId = ''
let reportId = ''

beforeEach(async () => {
  h = await seededHarness()
  const agent = h.as('agent')
  const { deal } = await createDeal(agent, { type: 'sale', emirate: 'Dubai', community: 'Demo Copy Court', unit: '7', tenure: 'freehold', priceAed: 900_000 })
  const { party } = await addParty(agent, { dealId: deal.id, side: 'buyer', kind: 'individual', displayName: 'Demo Copy Buyer' })
  partyId = party.id
  await startVerification(agent, { partyId })
  await recordPayment(agent, { dealId: deal.id, payerPartyId: partyId, method: 'cash', amountAed: 60_000, paidOn: '2026-12-09' })
  const officer = h.as('officer')
  reportId = (await officer.store.reports.list(officer.caller as never, REALTY, { dealId: deal.id })).find((report) => report.type === 'REAR')?.id ?? ''
  /* The simulator holds no documents; this one holds one identity document, as Sumsub would give it (fetchDocuments in identity-sumsub.ts). */
  const document: ProviderDocument = { providerImageId: 'DEMO-IMAGE-1', packDocumentIds: ['individual.id_document'], idDocType: 'ID_CARD', idDocSubType: 'FRONT_SIDE', country: 'ARE', contentType: 'image/jpeg', bytes: FRONT }
  const identity: IdentityGateway = { ...h.gateways.identity, fetchDocuments: async () => [document] }
  ;(h.gateways as unknown as { identity: IdentityGateway }).identity = identity
})

const paths = () => (h.gateways.storage as unknown as { paths(): string[] }).paths().sort()

/** The officer, with every copy event refused: the store fails after the provider answered and the files were made. */
function copyEventRefused(ctx: Ctx): Ctx {
  const store: Store = {
    ...ctx.store,
    events: {
      ...ctx.store.events,
      append: async (orgId, event) => (event.kind === 'document.copied_from_provider' ? Promise.reject(new Error('Demo fault on the copy event')) : ctx.store.events.append(orgId, event)),
    },
  }
  return { ...ctx, store }
}

async function copyEvents(): Promise<EventRecord[]> {
  const officer = h.as('officer')
  return (await officer.store.events.list(officer.caller as never, REALTY, { subjectId: partyId })).filter((event) => event.kind === 'document.copied_from_provider') as EventRecord[]
}

describe("the console's copy of provider documents", () => {
  it('stores nothing when the copy event cannot be written, and each file once with its event when asked again', async () => {
    expect(reportId).not.toBe('')
    const before = paths()
    await expect(copyProviderDocuments(copyEventRefused(h.as('officer')), { partyId, reportId })).rejects.toThrow('Demo fault on the copy event')
    expect(paths()).toEqual(before)
    expect(await copyEvents()).toEqual([])

    expect(await copyProviderDocuments(h.as('officer'), { partyId, reportId })).toEqual({ copied: 1, missing: [] })
    const added = paths().filter((path) => !before.includes(path))
    const events = await copyEvents()
    expect(events).toHaveLength(1)
    /* The copy and its manifest, the manifest named by the event's payload hash: no stored file without its record. */
    expect(added.sort()).toEqual([`provider-documents/${REALTY}/${partyId}/${sha256Hex(FRONT)}.jpg`, providerCopyManifestPath(REALTY, partyId, events[0]?.payloadHash ?? '')].sort())
    const view = await providerViewForOfficer(h.as('officer'), { partyId })
    expect(view.documents).toEqual([expect.objectContaining({ idDocType: 'ID_CARD', reportId, intact: true })])
  })

  it('stores nothing when the write itself fails after the events, and the record keeps no event', async () => {
    const before = paths()
    const failing: Ctx = { ...h.as('officer'), gateways: { ...h.gateways, storage: { ...h.gateways.storage, put: async () => Promise.reject(new Error('Demo storage fault')) } } }
    await expect(copyProviderDocuments(failing, { partyId, reportId })).rejects.toThrow('Demo storage fault')
    expect(paths()).toEqual(before)
    expect(await copyEvents()).toEqual([])
  })
})
