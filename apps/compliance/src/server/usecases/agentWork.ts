/**
 * The brokerage workspace: what an agent (or anyone else in the brokerage
 * outside compliance) sees of deals and parties, and who each one waits on.
 *
 * No tipping off. Everything here is built from agentDealView and from facts
 * the agent may already know: links sent, the party's own steps, payments the
 * brokerage recorded, documents the party handed in, and a short list of
 * event kinds. Screening results, matches, risk ratings, holds, decisions'
 * reasons and anything about reports are never read for these views, so the
 * answer for a deal with a report draft is shaped and worded exactly like the
 * answer for one without (src/server/review.test.ts and agentWork.test.ts).
 */
import {
  agentDealNext,
  agentPartyStage,
  normalisePaymentMethods,
  waitingOnForStage,
  type AgentDealNext,
  type AgentPartyStage,
  type AgentWaitingOn,
  type DealRow,
  type LinkRow,
  type PartyRow,
  type PaymentMethod,
} from '@identlayer/core'
import { z } from 'zod'
import { savedName } from './_names'
import { demoDisplayName } from '../personas'
import { dealFor, notFound, parse, partyFor, requireUser, requireWriter, type Ctx } from './_ctx'
import { addParty } from './addParty'
import { createDeal, expectedPaymentMethodsSchema } from './createDeal'
import { agentDealView, type AgentDealView, type AgentPartyProgress } from './dealStatusForAgent'

export type { AgentDealNext, AgentPartyStage, AgentWaitingOn } from '@identlayer/core'

/* Shapes ------------------------------------------------------------------ */

export interface AgentLinkState {
  sentAt: string
  expiresAt: string
  open: boolean
}

export interface AgentPartyCard extends AgentPartyProgress {
  stage: AgentPartyStage
  waitingOn: Exclude<AgentWaitingOn, 'nobody'>
  link: AgentLinkState | null
}

export interface AgentDealSummary extends Omit<AgentDealView, 'parties'> {
  emirate: string | null
  reference: string | null
  tenure: DealRow['tenure']
  /** The methods the agent expected when the deal was started, in core's order (PAYMENT_METHODS). Agent words, written once. */
  expectedPaymentMethods: PaymentMethod[]
  parties: AgentPartyCard[]
  next: AgentDealNext
  waitingOn: AgentWaitingOn
}

/** Who did something, as the agent may be told. Never an officer's name: compliance acts as "compliance". */
export type AgentActor = { kind: 'you' } | { kind: 'person'; name: string } | { kind: 'colleague' } | { kind: 'party' } | { kind: 'compliance' } | { kind: 'system' }

/** The event kinds an agent's timeline shows. Anything else, officer-only or not, is left out. */
export const AGENT_TIMELINE_KINDS = [
  'deal.created',
  'party.added',
  'link.issued',
  'verification.started',
  'owner.added',
  'document.uploaded',
  'party.submitted',
  'payment.recorded',
  'decision.recorded',
] as const
export type AgentTimelineKind = (typeof AGENT_TIMELINE_KINDS)[number]

export interface AgentTimelineEntry {
  id: string
  kind: AgentTimelineKind
  /** For decisions, the outcome the agent already sees on the deal. Null otherwise. */
  outcome: 'cleared' | 'declined' | null
  at: string
  actor: AgentActor
  /** The hash of what was recorded, for the file spine. */
  hash: string
}

export interface AgentPayment {
  id: string
  method: 'bank_transfer' | 'cheque' | 'cash' | 'virtual_asset' | 'mortgage' | 'other'
  amountAed: number
  paidOn: string | null
  recordedAt: string
}

export interface AgentDocument {
  id: string
  partyId: string
  partyName: string
  receivedAt: string
}

export interface AgentDealFile {
  deal: AgentDealSummary
  payments: AgentPayment[]
  /**
   * The payment methods named when the deal was started, in the screens'
   * order (brief section 8). The agent's own words, written once. The
   * officer's comparison with the payments (RE-076) is never part of this.
   */
  expectedPaymentMethods: PaymentMethod[]
  documents: AgentDocument[]
  timeline: AgentTimelineEntry[]
  /** False for a viewer: the page shows no form. The use-cases refuse a viewer anyway. */
  canWrite: boolean
}

/* Building blocks --------------------------------------------------------- */

const OFFICER_ROLES = new Set(['officer', 'deputy_officer'])

async function partyLinks(ctx: Ctx, partyId: string): Promise<LinkRow[]> {
  const links = await ctx.store.links.list(ctx.orgId, { partyId })
  return [...links].sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
}

/**
 * Handed in: the party submitted through one of their links (the link is then
 * marked used). This reads the party's own act only, never the party's status,
 * because an officer can set that status (a hold, a decline) before the party
 * hands in, and the agent must not see the party move when that happens.
 */
function handedIn(links: readonly LinkRow[]): boolean {
  return links.some((link) => link.usedAt !== null)
}

async function partyCard(ctx: Ctx, progress: AgentPartyProgress): Promise<AgentPartyCard> {
  const links = await partyLinks(ctx, progress.partyId)
  const link = links[0] ?? null
  const now = ctx.now.toISOString()
  const stage = agentPartyStage({
    steps: progress.steps,
    handedIn: handedIn(links),
    latestLink: link === null ? null : { expiresAt: link.expiresAt, usedAt: link.usedAt },
    now,
  })
  return {
    ...progress,
    stage,
    waitingOn: waitingOnForStage(stage),
    link: link === null ? null : { sentAt: link.createdAt, expiresAt: link.expiresAt, open: Date.parse(link.expiresAt) > ctx.now.getTime() },
  }
}

async function summary(ctx: Ctx, deal: DealRow): Promise<AgentDealSummary> {
  const view = await agentDealView(ctx, deal)
  const parties: AgentPartyCard[] = []
  for (const progress of view.parties) parties.push(await partyCard(ctx, progress))
  const { next, waitingOn } = agentDealNext({ outcome: view.status, parties: parties.map((party) => ({ side: party.side, stage: party.stage })) })
  return { ...view, emirate: deal.emirate, reference: deal.permitOrTitleReference, tenure: deal.tenure, expectedPaymentMethods: normalisePaymentMethods(deal.expectedPaymentMethods), parties, next, waitingOn }
}

async function visibleDeals(ctx: Ctx): Promise<DealRow[]> {
  const user = requireUser(ctx)
  const deals = await ctx.store.deals.list(ctx.orgId, user.role === 'agent' ? { agentUserId: user.userId } : undefined)
  return [...deals].sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
}

function actorFor(ctx: Ctx, actor: string): AgentActor {
  if (actor.startsWith('link:')) return { kind: 'party' }
  if (actor.startsWith('system:')) return { kind: 'system' }
  if (ctx.caller.kind === 'user' && actor === ctx.caller.userId) return { kind: 'you' }
  return { kind: 'colleague' }
}

/** Names colleagues in the brokerage. An officer or deputy is shown as compliance, never by name. Also names the actors on an engagement's staff spine (engagements.ts). */
export async function actorNamer(ctx: Ctx): Promise<(actor: string) => AgentActor> {
  const members = await ctx.store.memberships.list(ctx.orgId)
  const officers = new Set(members.filter((row) => OFFICER_ROLES.has(row.role)).map((row) => row.userId))
  const colleagues = new Set(members.map((row) => row.userId))
  return (actor) => {
    const base = actorFor(ctx, actor)
    if (base.kind !== 'colleague') return base
    if (officers.has(actor) || !colleagues.has(actor)) return { kind: 'compliance' }
    const name = demoDisplayName(actor)
    return name === null ? base : { kind: 'person', name }
  }
}

async function timelineFor(ctx: Ctx, subjects: { dealId: string | null; partyIds: readonly string[]; paymentIds: readonly string[] }): Promise<AgentTimelineEntry[]> {
  const user = requireUser(ctx)
  const name = await actorNamer(ctx)
  const allowed = new Set<string>(AGENT_TIMELINE_KINDS)
  const parties = new Set(subjects.partyIds)
  const payments = new Set(subjects.paymentIds)
  const events = await ctx.store.events.list(user, ctx.orgId)
  const entries: AgentTimelineEntry[] = []
  for (const event of events) {
    if (event.officerOnly || !allowed.has(event.kind)) continue
    const onDeal = event.subjectType === 'deal' && subjects.dealId !== null && event.subjectId === subjects.dealId
    const onParty = event.subjectType === 'party' && parties.has(event.subjectId)
    const onPayment = event.subjectType === 'payment' && payments.has(event.subjectId)
    if (!onDeal && !onParty && !onPayment) continue
    /* A decision is shown only on the deal, and only as the outcome the agent already sees there. */
    let outcome: AgentTimelineEntry['outcome'] = null
    if (event.kind === 'decision.recorded') {
      if (!onDeal) continue
      outcome = /declined/.test(event.summary) ? 'declined' : 'cleared'
    }
    entries.push({ id: `${event.subjectId}:${event.at}:${event.kind}:${event.payloadHash.slice(0, 12)}`, kind: event.kind as AgentTimelineKind, outcome, at: event.at, actor: name(event.actor), hash: event.payloadHash })
  }
  return entries.sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0))
}

function mayWrite(ctx: Ctx): boolean {
  const actor = ctx.caller
  return actor.kind === 'user' && actor.role !== 'viewer' && actor.orgType === 'brokerage'
}

/* Deals ------------------------------------------------------------------- */

export const AGENT_DEAL_FILTERS = ['all', 'you', 'party', 'compliance', 'finished'] as const
export type AgentDealFilter = (typeof AGENT_DEAL_FILTERS)[number]

export const dealListForAgentInput = z.object({
  query: z.string().trim().max(120).default(''),
  filter: z.enum(AGENT_DEAL_FILTERS).default('all'),
})
export type DealListForAgentInput = z.input<typeof dealListForAgentInput>

export interface AgentDealList {
  deals: AgentDealSummary[]
  /** How many deals each filter holds, before the search. */
  counts: Record<AgentDealFilter, number>
  /** Deals the person may see at all. Zero means the first-deal empty state. */
  total: number
  canWrite: boolean
}

function matchesFilter(deal: AgentDealSummary, filter: AgentDealFilter): boolean {
  if (filter === 'all') return true
  if (filter === 'finished') return deal.waitingOn === 'nobody'
  return deal.waitingOn === filter
}

function matchesQuery(deal: AgentDealSummary, query: string): boolean {
  if (query === '') return true
  const needle = query.toLowerCase()
  const haystack = [deal.community, deal.unit, deal.emirate, deal.reference, ...deal.parties.map((party) => party.displayName)]
  return haystack.some((value) => value !== null && value.toLowerCase().includes(needle))
}

/** The deals a person may see with who each waits on, filtered and searched. An agent sees their own only. */
export async function dealListForAgent(ctx: Ctx, input: DealListForAgentInput = {}): Promise<AgentDealList> {
  const data = parse(dealListForAgentInput, input)
  const all: AgentDealSummary[] = []
  for (const deal of await visibleDeals(ctx)) all.push(await summary(ctx, deal))
  const counts = Object.fromEntries(AGENT_DEAL_FILTERS.map((filter) => [filter, all.filter((deal) => matchesFilter(deal, filter)).length])) as Record<AgentDealFilter, number>
  return {
    deals: all.filter((deal) => matchesFilter(deal, data.filter) && matchesQuery(deal, data.query)),
    counts,
    total: all.length,
    canWrite: mayWrite(ctx),
  }
}

export const dealFileForAgentInput = z.object({ dealId: z.string().min(1).max(200) })
export type DealFileForAgentInput = z.input<typeof dealFileForAgentInput>

/** One deal as the agent sees it: parties and their links, payments, documents handed in, and the timeline. */
export async function dealFileForAgent(ctx: Ctx, input: DealFileForAgentInput): Promise<AgentDealFile> {
  requireUser(ctx)
  const data = parse(dealFileForAgentInput, input)
  const deal = await dealFor(ctx, data.dealId)
  const view = await summary(ctx, deal)
  const paymentRows = await ctx.store.payments.list(ctx.orgId, { dealId: deal.id })
  const payments: AgentPayment[] = [...paymentRows]
    .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
    .map((row) => ({ id: row.id, method: row.method, amountAed: row.amountAed, paidOn: row.paidOn, recordedAt: row.createdAt }))
  const documents: AgentDocument[] = []
  for (const party of view.parties) {
    /* Source of funds only: what the party handed in. Source of wealth is asked for by an officer, so its presence would say something. */
    const funds = await ctx.store.sourceOfFunds.list(ctx.orgId, { partyId: party.partyId, kind: 'funds' })
    for (const row of funds) {
      row.documentPaths.forEach((_, index) => documents.push({ id: `${row.id}:${index}`, partyId: party.partyId, partyName: party.displayName, receivedAt: row.createdAt }))
    }
  }
  const timeline = await timelineFor(ctx, { dealId: deal.id, partyIds: view.parties.map((party) => party.partyId), paymentIds: payments.map((payment) => payment.id) })
  return { deal: view, payments, expectedPaymentMethods: normalisePaymentMethods(deal.expectedPaymentMethods), documents: documents.sort((a, b) => (a.receivedAt < b.receivedAt ? 1 : -1)), timeline, canWrite: mayWrite(ctx) }
}

/* Parties ----------------------------------------------------------------- */

export interface AgentDealRef {
  dealId: string
  community: string | null
  unit: string | null
  side: 'buyer' | 'seller'
}

export interface AgentPartyListItem {
  partyId: string
  displayName: string
  kind: PartyRow['kind']
  stage: AgentPartyStage
  waitingOn: Exclude<AgentWaitingOn, 'nobody'>
  stepsDone: number
  stepsTotal: number
  deals: AgentDealRef[]
}

export const partiesForAgentInput = z.object({ query: z.string().trim().max(120).default('') })
export type PartiesForAgentInput = z.input<typeof partiesForAgentInput>

/** Buyers and sellers on the deals a person may see, with where each stands. Nothing a check found. */
export async function partiesForAgent(ctx: Ctx, input: PartiesForAgentInput = {}): Promise<{ parties: AgentPartyListItem[]; total: number }> {
  const data = parse(partiesForAgentInput, input)
  const byParty = new Map<string, AgentPartyListItem>()
  for (const deal of await visibleDeals(ctx)) {
    const view = await summary(ctx, deal)
    for (const party of view.parties) {
      const ref: AgentDealRef = { dealId: deal.id, community: deal.community, unit: deal.unit, side: party.side }
      const known = byParty.get(party.partyId)
      if (known) {
        known.deals.push(ref)
        continue
      }
      byParty.set(party.partyId, {
        partyId: party.partyId,
        displayName: party.displayName,
        kind: party.kind,
        stage: party.stage,
        waitingOn: party.waitingOn,
        stepsDone: party.stepsDone,
        stepsTotal: party.stepsTotal,
        deals: [ref],
      })
    }
  }
  const all = [...byParty.values()]
  const needle = data.query.toLowerCase()
  const parties = needle === '' ? all : all.filter((party) => party.displayName.toLowerCase().includes(needle))
  return { parties, total: all.length }
}

export const partyForAgentInput = z.object({ partyId: z.string().min(1).max(200) })
export type PartyForAgentInput = z.input<typeof partyForAgentInput>

export interface AgentPartyPage {
  party: AgentPartyCard
  deals: AgentDealRef[]
  /** The steps still open, in checklist order. */
  outstanding: Array<'identity' | 'owners' | 'sourceOfFunds' | 'screening'>
  timeline: AgentTimelineEntry[]
  canWrite: boolean
}

/** One party as the agent may see them: identity status, what is outstanding, the link, and the timeline. */
export async function partyForAgent(ctx: Ctx, input: PartyForAgentInput): Promise<AgentPartyPage> {
  requireUser(ctx)
  const data = parse(partyForAgentInput, input)
  const row = await partyFor(ctx, data.partyId)
  const visible = new Set((await visibleDeals(ctx)).map((deal) => deal.id))
  const onDeals = (await ctx.store.dealParties.list(ctx.orgId, { partyId: row.id })).filter((link) => visible.has(link.dealId))
  /* Owners added under a company are reached through partyFor, but have no deal of their own here. */
  if (onDeals.length === 0) throw notFound()
  const deals: AgentDealRef[] = []
  let card: AgentPartyCard | null = null
  for (const onDeal of onDeals) {
    const deal = await dealFor(ctx, onDeal.dealId)
    deals.push({ dealId: deal.id, community: deal.community, unit: deal.unit, side: onDeal.side })
    if (card === null) {
      const view = await agentDealView(ctx, deal)
      const progress = view.parties.find((party) => party.partyId === row.id)
      if (progress) card = await partyCard(ctx, progress)
    }
  }
  if (card === null) throw notFound()
  const order = ['identity', 'owners', 'sourceOfFunds', 'screening'] as const
  const outstanding = order.filter((key) => card.steps[key] === 'open' || card.steps[key] === 'try_again')
  const owners = (await ctx.store.partyLinks.list(ctx.orgId, { parentPartyId: row.id })).map((link) => link.childPartyId)
  const timeline = await timelineFor(ctx, { dealId: null, partyIds: [row.id, ...owners], paymentIds: [] })
  return { party: card, deals, outstanding, timeline, canWrite: mayWrite(ctx) }
}

/* Starting a deal ----------------------------------------------------------- */

export const startDealInput = z.object({
  type: z.enum(['sale', 'purchase']),
  emirate: z.string().trim().min(1).max(80),
  community: savedName(1, 120, 'community'),
  unit: savedName(1, 40, 'unit'),
  permitOrTitleReference: z
    .string()
    .trim()
    .max(80)
    .nullable()
    .default(null)
    .transform((value) => (value === '' ? null : value)),
  tenure: z.enum(['freehold', 'leasehold', 'other', 'unknown']).default('unknown'),
  priceAed: z.number().positive().max(1e12).nullable().default(null),
  expectedPaymentMethods: expectedPaymentMethodsSchema(),
  parties: z
    .array(
      z.object({
        side: z.enum(['buyer', 'seller']),
        kind: z.enum(['individual', 'company', 'legal_arrangement']),
        displayName: z.string().trim().min(1).max(200),
        /* Countries pass: as addParty takes them, so country risk reads a party made in the wizard (brief 13). */
        residenceCountry: z.string().trim().length(2).toUpperCase().nullable().default(null),
        nationalityCountry: z.string().trim().length(2).toUpperCase().nullable().default(null),
      }),
    )
    .max(8)
    .default([]),
})
export type StartDealInput = z.input<typeof startDealInput>

/**
 * The new-deal form in one step: the deal, then each party on it. Each part
 * goes through its own use-case, so the rules and events are the same as
 * adding them one by one.
 */
export async function startDeal(ctx: Ctx, input: StartDealInput): Promise<{ dealId: string; partyIds: string[] }> {
  const data = parse(startDealInput, input)
  /* The deal and its parties stand or fall together: a party refused takes the deal back with it. Nested writes join this one. */
  return ctx.system.atomically(async () => {
    const { deal } = await createDeal(ctx, {
      type: data.type,
      emirate: data.emirate,
      community: data.community,
      unit: data.unit,
      permitOrTitleReference: data.permitOrTitleReference,
      tenure: data.tenure,
      priceAed: data.priceAed,
      expectedPaymentMethods: data.expectedPaymentMethods,
    })
    const partyIds: string[] = []
    for (const party of data.parties) {
      const { party: row } = await addParty(ctx, { dealId: deal.id, ...party })
      partyIds.push(row.id)
    }
    return { dealId: deal.id, partyIds }
  })
}

/** The steps of the new deal wizard (brief 6.7, 7.6), each checked on the server before the next opens. */
export const NEW_DEAL_STEPS = ['property', 'payment', 'parties', 'review'] as const
export type NewDealStep = (typeof NEW_DEAL_STEPS)[number]

/** Which fields of startDealInput each step owns. The review step checks the whole deal. */
const STEP_FIELDS: Record<Exclude<NewDealStep, 'review'>, readonly (keyof z.input<typeof startDealInput>)[]> = {
  property: ['type', 'emirate', 'community', 'unit', 'permitOrTitleReference', 'tenure'],
  payment: ['priceAed', 'expectedPaymentMethods'],
  parties: ['parties'],
}

export const checkNewDealStepInput = z.object({ step: z.enum(NEW_DEAL_STEPS), deal: z.record(z.string(), z.unknown()) })
export type CheckNewDealStepInput = z.input<typeof checkNewDealStepInput>

/**
 * "Continue" in the new deal wizard: the server checks the step's own fields
 * with the same schema "Create deal" uses, and names the fields that are not
 * valid so the screen can say what to fix. Writes nothing. A viewer is
 * refused, as for creating the deal.
 */
export async function checkNewDealStep(ctx: Ctx, input: CheckNewDealStepInput): Promise<{ ok: boolean; fields: string[]; refused?: string[] }> {
  requireWriter(ctx)
  const data = parse(checkNewDealStepInput, input)
  const schema = data.step === 'review' ? startDealInput : startDealInput.pick(Object.fromEntries(STEP_FIELDS[data.step].map((field) => [field, true])) as never)
  const fields = data.step === 'review' ? null : new Set<string>(STEP_FIELDS[data.step])
  const picked = fields === null ? data.deal : Object.fromEntries(Object.entries(data.deal).filter(([key]) => fields.has(key)))
  const result = (schema as z.ZodType).safeParse(picked)
  if (result.success) return { ok: true, fields: [] }
  /* A party's name is reported as `parties.<n>`, so the screen can mark that row. */
  const named = result.error.issues.map((issue) => (issue.path[0] === 'parties' && typeof issue.path[1] === 'number' ? `parties.${issue.path[1]}` : String(issue.path[0] ?? '')))
  /*
   * A community or unit refused for its words (savedName's own check, core
   * nameRefusal) is named apart, so the screen says why rather than asking
   * for a name the agent has entered (hardening review).
   */
  const refused = [...new Set(result.error.issues.filter((issue) => issue.code === 'custom' && (issue.path[0] === 'community' || issue.path[0] === 'unit')).map((issue) => String(issue.path[0])))]
  return { ok: false, fields: [...new Set(named.filter((name) => name !== ''))], ...(refused.length > 0 ? { refused } : {}) }
}
