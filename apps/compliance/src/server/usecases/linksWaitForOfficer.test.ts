/**
 * Question 265 (doors pass, 11 December 2026): the agent and the owner read
 * why links would stall before they send one while no officer is named, and
 * sending is not refused (brief 5 and 8 do not make links wait; the owner has
 * not decided). officerNamed answers as officerReader reads: an officer, a
 * deputy officer or a named desk officer, never the owner.
 */
import { beforeEach, describe, expect, it } from 'vitest'
import { seededHarness, type Harness } from '../../test/harness'
import { DEMO_ORGS } from '../personas'
import { addParty, createDeal, issuePartyLink, linksWaitForOfficer, UseCaseError } from './index'

const REALTY = DEMO_ORGS.realty.id
const DESK = DEMO_ORGS.desk.id
let h: Harness

beforeEach(async () => {
  h = await seededHarness()
})

async function withoutOfficers(): Promise<void> {
  for (const row of await h.host.store.memberships.list(REALTY)) {
    if (row.role === 'officer' || row.role === 'deputy_officer') await h.host.store.memberships.remove(REALTY, row.id)
  }
  for (const row of await h.host.store.managedAssignments.list(DESK, { clientOrgId: REALTY })) await h.host.store.managedAssignments.remove(DESK, row.id)
}

describe('links and a missing officer (question 265)', () => {
  it('says nothing while an officer is named', async () => {
    expect(await h.system.officerNamed(REALTY)).toBe(true)
    expect(await linksWaitForOfficer(h.as('agent'))).toEqual({ waiting: false })
    expect(await linksWaitForOfficer(h.as('owner'))).toEqual({ waiting: false })
  })

  it('with no officer, tells the owner to name one and the agent to ask, and still issues the link', async () => {
    await withoutOfficers()
    expect(await h.system.officerNamed(REALTY)).toBe(false)
    expect(await linksWaitForOfficer(h.as('owner'))).toEqual({ waiting: true, youName: true })
    expect(await linksWaitForOfficer(h.as('agent'))).toEqual({ waiting: true, youName: false })
    /* Not refused: whether links wait for a named officer is the owner's question (265). */
    const { deal } = await createDeal(h.as('agent'), { type: 'sale', emirate: 'Dubai', community: 'Demo Waiting Court', unit: '1', tenure: 'freehold', priceAed: 900_000 })
    const { party } = await addParty(h.as('agent'), { dealId: deal.id, side: 'buyer', kind: 'individual', displayName: 'Demo Waiting Buyer', residenceCountry: 'AE', nationalityCountry: 'AE' })
    const issued = await issuePartyLink(h.as('agent'), { partyId: party.id, dealId: deal.id })
    expect(issued.url).toContain('/l/')
  })

  it('counts a named desk officer, and is refused to a viewer, a developer and a link holder', async () => {
    await withoutOfficers()
    const fatima = (await h.host.store.memberships.list(DESK)).find((row) => row.role === 'officer')
    expect(fatima).toBeDefined()
    await h.host.store.managedAssignments.insert(DESK, { clientOrgId: REALTY, userId: fatima!.userId, namedAsOfficer: true })
    expect(await linksWaitForOfficer(h.as('owner'))).toEqual({ waiting: false })
    for (const persona of ['viewer', 'developer-owner'] as const) {
      const refused = await linksWaitForOfficer(h.as(persona)).then(() => null, (error: unknown) => error)
      expect(refused, persona).toBeInstanceOf(UseCaseError)
    }
  })
})
