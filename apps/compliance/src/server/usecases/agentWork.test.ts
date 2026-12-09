import { beforeEach, describe, expect, it } from 'vitest'
import { seededHarness, type Harness } from '../../test/harness'
import { DEMO_ORGS } from '../personas'
import {
  addParty,
  changeRole,
  createDeal,
  dealFileForAgent,
  dealListForAgent,
  flagSuspicion,
  inviteMember,
  issuePartyLink,
  organisationSettings,
  partiesForAgent,
  partyForAgent,
  recordDecision,
  recordPayment,
  teamForOrg,
  updateBranding,
  UseCaseError,
  type AgentDealFile,
  type Ctx,
} from './index'

const REALTY = DEMO_ORGS.realty.id
const LEAKS = /report|\b(REAR|STR|SAR|PNMR|CNMR)\b|go\s?aml|suspici|draft|filing|filed|deadline|match|risk|rating|\bhold\b|on_hold|enhanced|reason/i

let h: Harness
beforeEach(async () => {
  h = await seededHarness()
})

async function code(run: () => Promise<unknown>): Promise<string> {
  try {
    await run()
    return 'ok'
  } catch (error) {
    return error instanceof UseCaseError ? error.code : `unexpected: ${String(error)}`
  }
}

/** The words a page could print for a deal file: every enum-like value, never names, ids or dates. */
function vocabulary(file: AgentDealFile): string[] {
  const words = new Set<string>([file.deal.status, file.deal.next, file.deal.waitingOn])
  for (const party of file.deal.parties) {
    words.add(party.stage)
    words.add(party.waitingOn)
    for (const value of Object.values(party.steps)) words.add(value)
  }
  for (const entry of file.timeline) words.add(entry.kind)
  return [...words].sort()
}

async function freshDeal(ctx: Ctx) {
  const { deal } = await createDeal(ctx, { type: 'sale', emirate: 'Dubai', community: 'Demo Heights', unit: '101', priceAed: 900_000, tenure: 'freehold' })
  return deal
}

describe('dealListForAgent', () => {
  it('gives an agent their own deals only, with who each waits on and counts per filter', async () => {
    const list = await dealListForAgent(h.as('agent'))
    const ids = list.deals.map((deal) => deal.dealId)
    expect(ids).toContain(h.seed.deals.creekVista)
    expect(ids).not.toContain(h.seed.deals.palmCourt)
    expect(ids).not.toContain(h.seed.deals.estates)
    expect(list.total).toBe(ids.length)
    expect(list.counts.all).toBe(list.total)
    expect(list.counts.you + list.counts.party + list.counts.compliance + list.counts.finished).toBe(list.total)
    const cleared = list.deals.find((deal) => deal.status === 'cleared')
    expect(cleared?.waitingOn).toBe('nobody')
    expect(list.canWrite).toBe(true)
  })

  it('searches by community and party name, and filters by who the deal waits on', async () => {
    const byPlace = await dealListForAgent(h.as('agent'), { query: 'creek' })
    expect(byPlace.deals.map((deal) => deal.dealId)).toEqual([h.seed.deals.creekVista])
    const byName = await dealListForAgent(h.as('agent'), { query: 'Demo Buyer Novak' })
    expect(byName.deals.map((deal) => deal.dealId)).toEqual([h.seed.deals.highRisk])
    const finished = await dealListForAgent(h.as('agent'), { filter: 'finished' })
    expect(finished.deals.every((deal) => deal.waitingOn === 'nobody')).toBe(true)
    expect(await code(() => dealListForAgent(h.as('agent'), { filter: 'everything' as never }))).toBe('invalid_input')
  })

  it('shows a viewer every deal, read only', async () => {
    const list = await dealListForAgent(h.as('viewer'))
    expect(list.deals.map((deal) => deal.dealId)).toContain(h.seed.deals.palmCourt)
    expect(list.canWrite).toBe(false)
  })
})

describe('dealFileForAgent', () => {
  it('says the same things about a deal with a draft as about one without', async () => {
    const withDraft = await dealFileForAgent(h.as('agent'), { dealId: h.seed.deals.creekVista })
    const without = await dealFileForAgent(h.as('agent'), { dealId: h.seed.deals.highRisk })
    expect(JSON.stringify(withDraft)).not.toMatch(LEAKS)
    expect(JSON.stringify(without)).not.toMatch(LEAKS)
    expect(Object.keys(withDraft).sort()).toEqual(Object.keys(without).sort())
    expect(Object.keys(withDraft.deal).sort()).toEqual(Object.keys(without.deal).sort())
    /* Both buyers handed in and wait on compliance. The only difference is the payments, which the agent recorded. */
    expect(withDraft.deal.waitingOn).toBe('compliance')
    expect(without.deal.waitingOn).toBe('compliance')
    expect(vocabulary(withDraft).filter((word) => word !== 'payment.recorded')).toEqual(vocabulary(without))
    expect(withDraft.payments.map((payment) => payment.method).sort()).toEqual(['bank_transfer', 'cash'])
  })

  it('reads the same after an officer flags a suspicion and holds the deal', async () => {
    const before = await dealFileForAgent(h.as('agent'), { dealId: h.seed.deals.highRisk })
    const buyer = before.deal.parties[0]?.partyId ?? ''
    await flagSuspicion(h.as('officer'), { reportType: 'STR', dealId: h.seed.deals.highRisk, partyId: buyer, reason: 'Demo grounds for a test.' })
    await recordDecision(h.as('officer'), { subjectType: 'deal', subjectId: h.seed.deals.highRisk, decision: 'hold', reason: 'Demo reason: waiting for documents.' })
    await recordDecision(h.as('officer'), { subjectType: 'party', subjectId: buyer, decision: 'hold', reason: 'Demo reason: waiting for documents.' })
    const after = await dealFileForAgent(h.as('agent'), { dealId: h.seed.deals.highRisk })
    expect(after).toEqual(before)
  })

  it('lists documents the parties handed in, and the timeline without officer events', async () => {
    const file = await dealFileForAgent(h.as('agent'), { dealId: h.seed.deals.creekVista })
    expect(file.documents.length).toBeGreaterThan(0)
    const kinds = new Set(file.timeline.map((entry) => entry.kind))
    for (const kind of ['deal.created', 'party.added', 'link.issued', 'payment.recorded', 'party.submitted']) expect(kinds.has(kind as never), kind).toBe(true)
    /* The agent did it themselves, and compliance is never named. */
    expect(file.timeline.find((entry) => entry.kind === 'deal.created')?.actor).toEqual({ kind: 'you' })
    expect(JSON.stringify(file.timeline)).not.toContain('Sara Demo')
  })

  it('shows a decision only as the outcome the agent already sees', async () => {
    const file = await dealFileForAgent(h.as('agent'), { dealId: h.seed.deals.cleared })
    expect(file.deal.status).toBe('cleared')
    const decision = file.timeline.find((entry) => entry.kind === 'decision.recorded')
    expect(decision).toMatchObject({ outcome: 'cleared', actor: { kind: 'compliance' } })
  })

  it('answers not found for another agent, another brokerage, or a made-up id', async () => {
    expect(await code(() => dealFileForAgent(h.as('agent-2'), { dealId: h.seed.deals.creekVista }))).toBe('not_found')
    expect(await code(() => dealFileForAgent(h.as('agent'), { dealId: h.seed.deals.estates }))).toBe('not_found')
    expect(await code(() => dealFileForAgent(h.as('agent'), { dealId: 'DEMO-nope' }))).toBe('not_found')
  })

  it('follows a new deal from "add the buyer" to "send a link" to "waiting on the parties"', async () => {
    const agent = h.as('agent')
    const deal = await freshDeal(agent)
    expect((await dealFileForAgent(agent, { dealId: deal.id })).deal).toMatchObject({ next: 'add_buyer', waitingOn: 'you' })
    const { party } = await addParty(agent, { dealId: deal.id, side: 'buyer', kind: 'individual', displayName: 'Demo Buyer Test' })
    const waiting = await dealFileForAgent(agent, { dealId: deal.id })
    expect(waiting.deal).toMatchObject({ next: 'send_links', waitingOn: 'you' })
    expect(waiting.deal.parties[0]).toMatchObject({ stage: 'needs_link', link: null })
    await issuePartyLink(agent, { partyId: party.id, dealId: deal.id })
    const sent = await dealFileForAgent(agent, { dealId: deal.id })
    expect(sent.deal).toMatchObject({ next: 'wait_for_parties', waitingOn: 'party' })
    expect(sent.deal.parties[0]?.link?.open).toBe(true)
    /* Three days later the link has run out and the deal waits on the agent again. */
    h.now = new Date(h.now.getTime() + 73 * 3_600_000)
    expect((await dealFileForAgent(h.as('agent'), { dealId: deal.id })).deal.parties[0]?.stage).toBe('link_expired')
  })

  it('shows a cash payment the agent records with no other change, and a viewer cannot record one', async () => {
    const agent = h.as('agent')
    const deal = await freshDeal(agent)
    await recordPayment(agent, { dealId: deal.id, method: 'cash', amountAed: 60_000 })
    const file = await dealFileForAgent(agent, { dealId: deal.id })
    expect(file.payments).toMatchObject([{ method: 'cash', amountAed: 60_000 }])
    expect(JSON.stringify(file)).not.toMatch(LEAKS)
    expect(await code(() => recordPayment(h.as('viewer'), { dealId: deal.id, method: 'cash', amountAed: 1 }))).toBe('not_permitted')
    expect((await dealFileForAgent(h.as('viewer'), { dealId: deal.id })).canWrite).toBe(false)
  })
})

describe('parties for the agent', () => {
  it('lists the parties on the agent own deals only, and searches by name', async () => {
    const { parties, total } = await partiesForAgent(h.as('agent'))
    const names = parties.map((party) => party.displayName)
    expect(names).toContain('Demo Buyer Rahman')
    expect(names).not.toContain('Demo Buyer Lin')
    expect(total).toBe(parties.length)
    expect(JSON.stringify(parties)).not.toMatch(LEAKS)
    const found = await partiesForAgent(h.as('agent'), { query: 'rahman' })
    expect(found.parties.map((party) => party.displayName)).toEqual(['Demo Buyer Rahman'])
  })

  it('shows one party with identity status and what is outstanding, nothing a check found', async () => {
    const palm = await partyForAgent(h.as('agent-2'), { partyId: h.seed.parties.palmCourtBuyer })
    expect(palm.party.steps.identity).toBe('done')
    expect(palm.outstanding).toContain('sourceOfFunds')
    expect(palm.party.stage).toBe('with_party')
    expect(JSON.stringify(palm)).not.toMatch(LEAKS)
    const harbour = await partyForAgent(h.as('agent-2'), { partyId: h.seed.parties.harbourRowBuyer })
    expect(harbour.party.stage).toBe('try_again')
    expect(harbour.outstanding).toContain('identity')
    const novak = await partyForAgent(h.as('agent'), { partyId: h.seed.parties.highRiskBuyer })
    expect(JSON.stringify(novak)).not.toMatch(LEAKS)
    expect(novak.party.stage).toBe('with_compliance')
  })

  it('reads the same after an officer holds or declines a party who has not handed in yet', async () => {
    /* Palm Court's buyer has an open link and steps left. An officer acting before they hand in must not move them to "with compliance". */
    const party = h.seed.parties.palmCourtBuyer
    const before = await partyForAgent(h.as('agent-2'), { partyId: party })
    const list = (await partiesForAgent(h.as('agent-2'))).parties.find((row) => row.partyId === party)
    expect(before.party.stage).toBe('with_party')
    await recordDecision(h.as('officer'), { subjectType: 'party', subjectId: party, decision: 'hold', reason: 'Demo reason: a possible match to look at.' })
    expect(await partyForAgent(h.as('agent-2'), { partyId: party })).toEqual(before)
    expect((await partiesForAgent(h.as('agent-2'))).parties.find((row) => row.partyId === party)).toEqual(list)
    await recordDecision(h.as('officer'), { subjectType: 'party', subjectId: party, decision: 'decline', reason: 'Demo reason: declined for a test.' })
    expect((await partyForAgent(h.as('agent-2'), { partyId: party })).party).toEqual(before.party)
  })

  it('answers not found for a party on someone else deal', async () => {
    expect(await code(() => partyForAgent(h.as('agent'), { partyId: h.seed.parties.palmCourtBuyer }))).toBe('not_found')
    expect(await code(() => partyForAgent(h.as('agent'), { partyId: 'DEMO-none' }))).toBe('not_found')
  })
})

describe('team and settings', () => {
  it('shows everyone the members and the named officer, and only an owner or admin can manage', async () => {
    const team = await teamForOrg(h.as('agent'))
    expect(team.canManage).toBe(false)
    expect(team.members.map((member) => member.role)).toEqual(expect.arrayContaining(['owner', 'officer', 'agent', 'viewer']))
    expect(team.members.every((member) => !member.roleChangeable)).toBe(true)
    expect(team.officers[0]).toMatchObject({ name: 'Sara Demo', kind: 'officer', outsourced: false })
    expect(team.invitations).toEqual([])
    expect((await teamForOrg(h.as('owner'))).canManage).toBe(true)
  })

  it('lets the owner invite by email, keeps the address out of the record, and refuses an agent', async () => {
    expect(await code(() => inviteMember(h.as('agent'), { email: 'demo.new@example.test', role: 'agent' }))).toBe('not_permitted')
    expect(await code(() => inviteMember(h.as('owner'), { email: 'not-an-email', role: 'agent' }))).toBe('invalid_input')
    expect(await code(() => inviteMember(h.as('owner'), { email: 'demo.new@example.test', role: 'officer' as never }))).toBe('invalid_input')
    await inviteMember(h.as('owner'), { email: 'demo.new@example.test', role: 'agent' })
    const sent = (await h.gateways.email.list()).at(-1)
    expect(sent).toMatchObject({ to: 'demo.new@example.test', tag: 'member_invite' })
    expect(sent?.text).toContain('Demo Realty')
    const team = await teamForOrg(h.as('owner'))
    expect(team.invitations).toHaveLength(1)
    expect(JSON.stringify(await h.host.store.events.list(h.as('owner').caller as never, REALTY))).not.toContain('demo.new@example.test')
  })

  it('lets the owner change a viewer to an agent, but not an officer, the owner, or their own role', async () => {
    const owner = h.as('owner')
    const team = await teamForOrg(owner)
    const id = (role: string) => team.members.find((member) => member.role === role)?.membershipId ?? ''
    expect(await changeRole(owner, { membershipId: id('viewer'), role: 'agent' })).toEqual({ role: 'agent' })
    expect(await code(() => changeRole(owner, { membershipId: id('officer'), role: 'agent' }))).toBe('not_permitted')
    expect(await code(() => changeRole(owner, { membershipId: id('owner'), role: 'agent' }))).toBe('not_permitted')
    expect(await code(() => changeRole(h.as('agent'), { membershipId: id('viewer'), role: 'admin' }))).toBe('not_permitted')
    expect(await code(() => changeRole(owner, { membershipId: 'DEMO-none', role: 'agent' }))).toBe('not_found')
  })

  it('shows organisation details and the sector pack, never the filing reference', async () => {
    const settings = await organisationSettings(h.as('agent'))
    expect(settings.name).toBe('Demo Realty')
    expect(settings.packs[0]).toMatchObject({ id: 'ae.real_estate', built: true })
    expect(settings.canManage).toBe(false)
    expect(JSON.stringify(settings)).not.toMatch(/go\s?aml|DEMO-GOAML/i)
  })

  it('lets the owner set the link page colour and refuses an agent or a non-colour', async () => {
    expect(await updateBranding(h.as('owner'), { accentColour: '#0a6b5e' })).toEqual({ accentColour: '#0A6B5E' })
    expect((await organisationSettings(h.as('agent'))).accentColour).toBe('#0A6B5E')
    expect(await code(() => updateBranding(h.as('agent'), { accentColour: '#000000' }))).toBe('not_permitted')
    expect(await code(() => updateBranding(h.as('owner'), { accentColour: 'red' }))).toBe('invalid_input')
    expect(await updateBranding(h.as('owner'), { accentColour: null })).toEqual({ accentColour: null })
  })
})
