/**
 * Desk parity (brief 5 and 7.1, desk pass of 10 December 2026): the client
 * console's home views, and deals and links made by our managed officer for
 * the client in hand, with the workspace's own use-cases, gates, events and
 * one write per piece of work, never across clients.
 */
import type { EventRecord, Store } from '@identlayer/core'
import { beforeEach, describe, expect, it } from 'vitest'
import { seededHarness, type Harness } from '../../test/harness'
import { DEMO_ORGS } from '../personas'
import {
  consoleHomeForOfficer,
  dealListForAgent,
  deskCheckNewDealStep,
  deskConsole,
  deskIssuePartyLink,
  deskStartDeal,
  issuePartyLink,
  startDeal,
  UseCaseError,
  type Ctx,
  type StartDealInput,
} from './index'

const DESK = DEMO_ORGS.desk.id
const ESTATES = DEMO_ORGS.estates.id
const REALTY = DEMO_ORGS.realty.id
const GOLD = DEMO_ORGS.dealer.id
const FATIMA = 'user-demo-managed-officer'

let h: Harness
beforeEach(async () => {
  h = await seededHarness()
})

async function code(promise: Promise<unknown>): Promise<string> {
  try {
    await promise
  } catch (error) {
    if (error instanceof UseCaseError) return error.code
    return (error as Error).name
  }
  return 'no error'
}

async function eventsOf(orgId: string): Promise<EventRecord[]> {
  return (await h.host.store.events.list({ userId: FATIMA, orgId: DESK, role: 'officer', orgType: 'managed_service' }, orgId)) as EventRecord[]
}

/** The managed officer in a client's console, with the desk's own record refusing every event. */
function deskLineFails(ctx: Ctx): Ctx {
  const store: Store = {
    ...ctx.store,
    events: {
      ...ctx.store.events,
      append: async (orgId, event) => (orgId === DESK ? Promise.reject(new Error('Demo fault in the desk record')) : ctx.store.events.append(orgId, event)),
    },
  }
  return { ...ctx, store }
}

const DEAL: StartDealInput = {
  type: 'sale',
  emirate: 'Dubai',
  community: 'Demo Desk Gardens',
  unit: '12',
  tenure: 'freehold',
  priceAed: 1_400_000,
  expectedPaymentMethods: ['bank_transfer'],
  parties: [
    { side: 'buyer', kind: 'individual', displayName: 'Demo Desk Buyer' },
    { side: 'seller', kind: 'individual', displayName: 'Demo Desk Seller' },
  ],
}

const inEstates = () => h.as('managed-officer', ESTATES)

describe('the client console home views', () => {
  it('are the console home views of the client, by the console definitions', async () => {
    const desk = await deskConsole(inEstates())
    const home = await consoleHomeForOfficer(inEstates())
    expect(desk.queue).toEqual(home.queue)
    expect(desk.today).toEqual(home.today)
    expect(desk.thisWeek).toEqual(home.thisWeek)
    expect(desk.waitingOnClient).toEqual(home.waitingOnClient)
    /* A link sent through the desk puts its party under Waiting on client. */
    const { dealId, partyIds } = await deskStartDeal(inEstates(), DEAL)
    const buyer = partyIds[0] ?? ''
    await deskIssuePartyLink(inEstates(), { partyId: buyer, dealId })
    const after = await deskConsole(inEstates())
    expect(after.waitingOnClient.map((item) => item.partyId)).toContain(buyer)
    expect(after.waitingOnClient.every((item) => item.id.startsWith('waiting:'))).toBe(true)
  })

  it('stay closed to an officer who only assists, the desk owner and a desk with no client open', async () => {
    expect(await code(deskConsole(h.as('managed-officer', REALTY)))).toMatch(/not_permitted|not_found/)
    expect(await code(deskConsole(h.asUser('user-demo-desk-owner', ESTATES)))).toBe('not_permitted')
    expect(await code(deskConsole(h.as('managed-officer')))).toBe('not_found')
  })
})

describe('deals started through the desk', () => {
  it('runs the workspace use-case in the client, with its events and the desk line', async () => {
    const deskBefore = (await eventsOf(DESK)).length
    const { dealId, partyIds } = await deskStartDeal(inEstates(), DEAL)
    expect(partyIds).toHaveLength(2)

    const deal = await h.host.store.deals.get(ESTATES, dealId)
    expect(deal).toMatchObject({ community: 'Demo Desk Gardens', status: 'open', agentUserId: FATIMA, expectedPaymentMethods: ['bank_transfer'] })
    /* Nothing lands in the desk's own organisation. */
    expect(await h.host.store.deals.get(DESK, dealId)).toBeNull()

    const client = await eventsOf(ESTATES)
    expect(client.filter((event) => event.subjectId === dealId).map((event) => [event.kind, event.actor])).toContainEqual(['deal.created', FATIMA])
    for (const partyId of partyIds) expect(client.some((event) => event.subjectId === partyId && event.actor === FATIMA)).toBe(true)

    const desk = await eventsOf(DESK)
    expect(desk).toHaveLength(deskBefore + 1)
    const line = desk.at(-1)
    expect(line).toMatchObject({ kind: 'desk.deal_started', subjectType: 'client', subjectId: ESTATES, actor: FATIMA, officerOnly: true })
    /* The desk line names no one: the summary is fixed words. */
    expect(line?.summary).toBe('Deal started through the desk')
  })

  it('is the same deal the workspace makes: an officer of the client reads it, its agents do not', async () => {
    const { dealId } = await deskStartDeal(inEstates(), DEAL)
    const agent = h.asUser('user-demo-estates-agent')
    expect((await dealListForAgent(agent)).deals.map((row) => row.dealId)).not.toContain(dealId)
    const owner = h.asUser('user-demo-estates-owner')
    expect((await owner.store.deals.list(ESTATES)).map((row) => row.id)).toContain(dealId)
  })

  it('writes nothing on either record when the desk line cannot be written', async () => {
    const deals = (await h.host.store.deals.list(ESTATES)).length
    const parties = (await h.host.store.parties.list(ESTATES)).length
    const clientEvents = (await eventsOf(ESTATES)).length
    const deskEvents = (await eventsOf(DESK)).length
    await expect(deskStartDeal(deskLineFails(inEstates()), DEAL)).rejects.toThrow('Demo fault in the desk record')
    expect((await h.host.store.deals.list(ESTATES)).length).toBe(deals)
    expect((await h.host.store.parties.list(ESTATES)).length).toBe(parties)
    expect((await eventsOf(ESTATES)).length).toBe(clientEvents)
    expect((await eventsOf(DESK)).length).toBe(deskEvents)
    expect((await h.host.store.events.verify(ESTATES)).ok).toBe(true)
  })

  it('checks a step of the wizard like the workspace, writing nothing', async () => {
    const before = (await eventsOf(DESK)).length
    expect(await deskCheckNewDealStep(inEstates(), { step: 'property', deal: { type: 'sale', emirate: 'Dubai', community: '', unit: '1' } })).toEqual({ ok: false, fields: ['community'] })
    expect(await deskCheckNewDealStep(inEstates(), { step: 'review', deal: { ...DEAL } })).toEqual({ ok: true, fields: [] })
    expect((await eventsOf(DESK)).length).toBe(before)
    expect(await code(deskCheckNewDealStep(h.as('managed-officer', REALTY), { step: 'property', deal: {} }))).toMatch(/not_permitted|not_found/)
  })

  it('refuses invalid input with the workspace answer, and leaves no desk line', async () => {
    const before = (await eventsOf(DESK)).length
    expect(await code(deskStartDeal(inEstates(), { ...DEAL, community: '' }))).toBe('invalid_input')
    expect((await eventsOf(DESK)).length).toBe(before)
  })
})

describe('links sent through the desk', () => {
  it('creates the link with its event, emails it in the client name, and writes the desk line, all as the managed officer', async () => {
    const { dealId, partyIds } = await deskStartDeal(inEstates(), DEAL)
    const buyer = partyIds[0] ?? ''
    const sentBefore = (await h.gateways.email.list()).length
    const issued = await deskIssuePartyLink(inEstates(), { partyId: buyer, dealId, email: 'demo.buyer@example.com' })
    expect(issued.url).toMatch(/\/l\/[A-Za-z0-9_-]+$/)
    expect(Object.keys(issued).sort()).toEqual(['expiresAt', 'url'])

    const links = await h.host.store.links.list(ESTATES, { partyId: buyer })
    expect(links).toHaveLength(1)
    expect(links[0]).toMatchObject({ dealId, partyId: buyer })
    const client = await eventsOf(ESTATES)
    expect(client.filter((event) => event.kind === 'link.issued' && event.subjectId === buyer).map((event) => event.actor)).toEqual([FATIMA])

    const desk = await eventsOf(DESK)
    expect(desk.at(-1)).toMatchObject({ kind: 'desk.link_issued', subjectId: ESTATES, actor: FATIMA, officerOnly: true, summary: 'Party link created through the desk' })

    const sent = (await h.gateways.email.list()).slice(sentBefore)
    expect(sent).toHaveLength(1)
    expect(sent[0]).toMatchObject({ to: 'demo.buyer@example.com', tag: 'party_link' })
    expect(sent[0]?.subject).toContain('Demo Estates')
    expect(sent[0]?.subject).not.toContain('Compliance Desk')
  })

  it('takes the link back, and sends no email, when the desk line cannot be written', async () => {
    const { dealId, partyIds } = await deskStartDeal(inEstates(), DEAL)
    const buyer = partyIds[0] ?? ''
    const sentBefore = (await h.gateways.email.list()).length
    const clientEvents = (await eventsOf(ESTATES)).length
    await expect(deskIssuePartyLink(deskLineFails(inEstates()), { partyId: buyer, dealId, email: 'demo.buyer@example.com' })).rejects.toThrow('Demo fault in the desk record')
    expect(await h.host.store.links.list(ESTATES, { partyId: buyer })).toEqual([])
    expect((await eventsOf(ESTATES)).length).toBe(clientEvents)
    expect((await h.gateways.email.list()).length).toBe(sentBefore)
  })

  it('refuses a party that is not on the deal, as the workspace does', async () => {
    const { dealId } = await deskStartDeal(inEstates(), DEAL)
    const other = await deskStartDeal(inEstates(), { ...DEAL, unit: '13' })
    expect(await code(deskIssuePartyLink(inEstates(), { partyId: other.partyIds[0] ?? '', dealId }))).toBe('invalid_input')
  })
})

describe('never across clients', () => {
  it('cannot reach a deal or party of another client from the client in hand', async () => {
    /* Demo Realty's own deal and party, made by its agent. */
    const realty = await startDeal(h.as('agent'), { ...DEAL, community: 'Demo Realty Court' })
    const realtyParty = realty.partyIds[0] ?? ''
    const deskBefore = (await eventsOf(DESK)).length
    const realtyLinks = (await h.host.store.links.list(REALTY)).length

    /* Working in Demo Estates, naming Demo Realty's records: the same not_found as a record that is not there. */
    expect(await code(deskIssuePartyLink(inEstates(), { partyId: realtyParty, dealId: realty.dealId }))).toBe('not_found')
    expect(await code(deskIssuePartyLink(inEstates(), { partyId: realtyParty, dealId: null }))).toBe('not_found')
    const estates = await deskStartDeal(inEstates(), DEAL)
    expect(await code(deskIssuePartyLink(inEstates(), { partyId: realtyParty, dealId: estates.dealId }))).toBe('not_found')
    expect(await code(deskIssuePartyLink(inEstates(), { partyId: estates.partyIds[0] ?? '', dealId: realty.dealId }))).toBe('not_found')

    expect((await h.host.store.links.list(REALTY)).length).toBe(realtyLinks)
    /* Only the Demo Estates deal left a desk line. */
    expect((await eventsOf(DESK)).slice(deskBefore).map((event) => event.kind)).toEqual(['desk.deal_started'])
  })

  it('refuses a client the officer is not assigned to, one they only assist at, the desk owner, and no client open', async () => {
    const realty = await startDeal(h.as('agent'), { ...DEAL, community: 'Demo Realty Court' })
    const cases: Array<[string, () => Ctx, RegExp]> = [
      ['a client not assigned', () => h.as('managed-officer', GOLD), /^not_found$/],
      ['a client they only assist at, or are not assigned to', () => h.as('managed-officer', REALTY), /^(not_permitted|not_found)$/],
      ['the desk owner', () => h.asUser('user-demo-desk-owner', ESTATES), /^not_permitted$/],
      ['no client open', () => h.as('managed-officer'), /^not_found$/],
    ]
    const deals = { estates: (await h.host.store.deals.list(ESTATES)).length, realty: (await h.host.store.deals.list(REALTY)).length, gold: (await h.host.store.deals.list(GOLD)).length }
    const deskBefore = (await eventsOf(DESK)).length
    for (const [who, ctx, expected] of cases) {
      expect(await code(deskStartDeal(ctx(), DEAL)), who).toMatch(expected)
      expect(await code(deskIssuePartyLink(ctx(), { partyId: realty.partyIds[0] ?? '', dealId: realty.dealId })), who).toMatch(expected)
      expect(await code(deskCheckNewDealStep(ctx(), { step: 'property', deal: {} })), who).toMatch(expected)
    }
    expect((await h.host.store.deals.list(ESTATES)).length).toBe(deals.estates)
    expect((await h.host.store.deals.list(REALTY)).length).toBe(deals.realty)
    expect((await h.host.store.deals.list(GOLD)).length).toBe(deals.gold)
    expect((await eventsOf(DESK)).length).toBe(deskBefore)
  })

  it('leaves the brokerage own way in unchanged: its officer still sends links from the workspace', async () => {
    const realty = await startDeal(h.as('officer'), { ...DEAL, community: 'Demo Realty Court' })
    const issued = await issuePartyLink(h.as('officer'), { partyId: realty.partyIds[0] ?? '', dealId: realty.dealId })
    expect(issued.url).toContain('/l/')
  })
})
