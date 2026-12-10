import type { EventRecord } from '@identlayer/core'
import { beforeEach, describe, expect, it } from 'vitest'
import { seededHarness, type Harness } from '../../test/harness'
import { DEMO_ORGS } from '../personas'
import { addParty, applyVerificationResult, createDeal, startVerification } from './index'

/*
 * Review of the coverage pass: identity check rows and a party's provider
 * reference are now written through the system port, which does not pass the
 * scoped store's role checks. The use-cases must refuse everyone the store
 * used to refuse, before anything is written.
 */

const REALTY = DEMO_ORGS.realty.id
let h: Harness
let partyId: string
let otherPartyId: string
let verificationId: string

const rows = () => h.host.store.verifications.list(REALTY, { partyId })
const verificationEvents = async () =>
  ((await h.host.store.events.list(h.as('officer').caller as never, REALTY, { subjectId: partyId })) as EventRecord[]).filter((event) => event.kind.startsWith('verification.'))

beforeEach(async () => {
  h = await seededHarness()
  const { deal } = await createDeal(h.as('agent'), { type: 'sale', emirate: 'Dubai', community: 'Demo Review Court', unit: '3' })
  const { party } = await addParty(h.as('agent'), { dealId: deal.id, side: 'buyer', kind: 'individual', displayName: 'Demo Buyer Review' })
  const { party: other } = await addParty(h.as('agent'), { dealId: deal.id, side: 'seller', kind: 'individual', displayName: 'Demo Seller Review' })
  partyId = party.id
  otherPartyId = other.id
  verificationId = (await startVerification(h.as('agent'), { partyId })).verificationId
})

describe('identity checks written through the system port', () => {
  it('a viewer cannot store a check result, and nothing is written', async () => {
    const before = await rows()
    const eventsBefore = await verificationEvents()
    await expect(applyVerificationResult(h.as('viewer'), { verificationId })).rejects.toMatchObject({ code: 'not_permitted' })
    expect(await rows()).toEqual(before)
    expect(await verificationEvents()).toEqual(eventsBefore)
  })

  it('a viewer cannot start a check, and nothing is written', async () => {
    const before = await h.host.store.verifications.list(REALTY, { partyId: otherPartyId })
    await expect(startVerification(h.as('viewer'), { partyId: otherPartyId })).rejects.toMatchObject({ code: 'not_permitted' })
    expect(await h.host.store.verifications.list(REALTY, { partyId: otherPartyId })).toEqual(before)
    expect((await h.host.store.parties.get(REALTY, otherPartyId))?.sumsubApplicantId ?? null).toBeNull()
  })

  it('people of another organisation, the developer and platform staff get not_found or not_permitted, and nothing is written', async () => {
    const before = await rows()
    for (const persona of ['agent-2', 'developer-owner', 'managed-officer', 'platform-admin', 'dealer-sales', 'csp-staff'] as const) {
      await expect(applyVerificationResult(h.as(persona), { verificationId }), persona).rejects.toMatchObject({ code: expect.stringMatching(/^(not_found|not_permitted)$/) })
      await expect(startVerification(h.as(persona), { partyId: otherPartyId }), persona).rejects.toMatchObject({ code: expect.stringMatching(/^(not_found|not_permitted)$/) })
    }
    expect(await rows()).toEqual(before)
    expect(await h.host.store.verifications.list(REALTY, { partyId: otherPartyId })).toEqual([])
  })
})
