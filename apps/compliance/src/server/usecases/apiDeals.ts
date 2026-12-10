/**
 * The REST API's deal, party, link and payment operations (M14).
 *
 * Each one is the API client (src/server/usecases/_api.ts) calling the same
 * use-case an agent's screen calls: createDeal, addParty, issuePartyLink,
 * recordPayment, and the agent's views of deals and parties. Every answer is
 * built from the agent view by the serialisers in @identlayer/core
 * (api-resources.ts), so it holds exactly the agent's words and nothing from
 * compliance: a deal with a report draft answers like one without.
 */
import { InvalidCursorError, paginate, toApiDeal, toApiLink, toApiParty, toApiPayment, type ApiDeal, type ApiParty, type ApiPayment, type Page } from '@identlayer/core'
import { z } from 'zod'
import { savedName } from './_names'
import { PAGE_LIMIT_WORDS, requireApiClient } from './_api'
import { notFound, parse, UseCaseError, type Ctx } from './_ctx'
import { dealFileForAgent, dealListForAgent, partyForAgent, type AgentDealSummary } from './agentWork'
import { addParty } from './addParty'
import { createDeal, expectedPaymentMethodsSchema } from './createDeal'
import { issuePartyLink, PARTY_LINK_MAX_TTL_HOURS } from './issuePartyLink'
import { recordPayment } from './recordPayment'

const id = z.string().min(1).max(200)
const pageInput = z
  .object({
    limit: z.coerce.number({ error: PAGE_LIMIT_WORDS }).int({ error: PAGE_LIMIT_WORDS }).min(1, { error: PAGE_LIMIT_WORDS }).max(100, { error: PAGE_LIMIT_WORDS }).optional(),
    cursor: z.string().max(512).optional(),
  })
  .strict()

function toDeal(summary: AgentDealSummary): ApiDeal {
  return toApiDeal({ ...summary, parties: summary.parties })
}

export const apiListDealsInput = pageInput
export type ApiListDealsInput = z.input<typeof apiListDealsInput>

/** The client's deals, newest first, one page at a time. */
export async function apiListDeals(ctx: Ctx, input: ApiListDealsInput = {}): Promise<Page<ApiDeal>> {
  requireApiClient(ctx)
  const data = parse(apiListDealsInput, input)
  const { deals } = await dealListForAgent(ctx)
  try {
    return paginate(deals.map(toDeal), { limit: data.limit ?? null, cursor: data.cursor ?? null })
  } catch (error) {
    if (error instanceof InvalidCursorError) throw new UseCaseError('invalid_input', 'The cursor is not valid', ['cursor: use the nextCursor of an earlier page'])
    throw error
  }
}

export const apiGetDealInput = z.object({ dealId: id }).strict()
export type ApiGetDealInput = z.input<typeof apiGetDealInput>

export async function apiGetDeal(ctx: Ctx, input: ApiGetDealInput): Promise<ApiDeal> {
  requireApiClient(ctx)
  const data = parse(apiGetDealInput, input)
  return toDeal((await dealFileForAgent(ctx, { dealId: data.dealId })).deal)
}

export const apiCreateDealInput = z
  .object({
    type: z.enum(['sale', 'purchase']),
    emirate: z.string().trim().min(1).max(80),
    community: savedName(1, 120, 'community'),
    unit: savedName(1, 40, 'unit'),
    reference: z.string().trim().max(80).nullable().default(null),
    tenure: z.enum(['freehold', 'leasehold', 'other', 'unknown']).default('unknown'),
    priceAed: z.number().positive().max(1e12).nullable().default(null),
    /** How the client expects the deal to be paid, as the wizard asks (brief section 8). Written once; the officer compares it with the payments (RE-076). */
    expectedPaymentMethods: expectedPaymentMethodsSchema(),
  })
  .strict()
export type ApiCreateDealInput = z.input<typeof apiCreateDealInput>

export async function apiCreateDeal(ctx: Ctx, input: ApiCreateDealInput): Promise<ApiDeal> {
  requireApiClient(ctx)
  const data = parse(apiCreateDealInput, input)
  const { deal } = await createDeal(ctx, {
    type: data.type,
    emirate: data.emirate,
    community: data.community,
    unit: data.unit,
    permitOrTitleReference: data.reference === '' ? null : data.reference,
    tenure: data.tenure,
    priceAed: data.priceAed,
    expectedPaymentMethods: data.expectedPaymentMethods,
  })
  return apiGetDeal(ctx, { dealId: deal.id })
}

export const apiAddPartyInput = z
  .object({
    dealId: id,
    side: z.enum(['buyer', 'seller']),
    kind: z.enum(['individual', 'company', 'legal_arrangement']),
    displayName: z.string().trim().min(1).max(200),
    residenceCountry: z.string().trim().length(2).nullable().default(null),
    nationalityCountry: z.string().trim().length(2).nullable().default(null),
  })
  .strict()
export type ApiAddPartyInput = z.input<typeof apiAddPartyInput>

export async function apiAddParty(ctx: Ctx, input: ApiAddPartyInput): Promise<ApiParty> {
  requireApiClient(ctx)
  const data = parse(apiAddPartyInput, input)
  const { party } = await addParty(ctx, data)
  return apiGetParty(ctx, { partyId: party.id })
}

export const apiGetPartyInput = z.object({ partyId: id }).strict()
export type ApiGetPartyInput = z.input<typeof apiGetPartyInput>

/** A party on one of the client's deals, in the agent's words. */
export async function apiGetParty(ctx: Ctx, input: ApiGetPartyInput): Promise<ApiParty> {
  requireApiClient(ctx)
  const data = parse(apiGetPartyInput, input)
  return toApiParty((await partyForAgent(ctx, { partyId: data.partyId })).party)
}

export const apiSendLinkInput = z
  .object({
    partyId: id,
    /** The deal the link is for. Defaults to the party's deal when it is on exactly one of the client's deals. */
    dealId: id.nullable().optional(),
    email: z.email().optional(),
    ttlHours: z.number().int().positive().max(PARTY_LINK_MAX_TTL_HOURS).optional(),
  })
  .strict()
export type ApiSendLinkInput = z.input<typeof apiSendLinkInput>

/** Create the party's link, and email it when an address is given. The link's address is in the answer. */
export async function apiSendLink(ctx: Ctx, input: ApiSendLinkInput) {
  requireApiClient(ctx)
  const data = parse(apiSendLinkInput, input)
  const page = await partyForAgent(ctx, { partyId: data.partyId })
  let dealId = data.dealId ?? null
  if (dealId === null) {
    if (page.deals.length !== 1) throw new UseCaseError('invalid_input', 'Name the deal this link is for', ['dealId: the party is on more than one deal'])
    dealId = page.deals[0]?.dealId ?? null
  } else if (!page.deals.some((deal) => deal.dealId === dealId)) {
    throw notFound()
  }
  const issued = await issuePartyLink(ctx, {
    partyId: data.partyId,
    dealId,
    ...(data.ttlHours !== undefined ? { ttlHours: data.ttlHours } : {}),
    ...(data.email !== undefined ? { email: data.email } : {}),
  })
  return toApiLink({ linkId: issued.linkId, partyId: data.partyId, dealId, url: issued.url, expiresAt: issued.expiresAt })
}

export const apiRecordPaymentInput = z
  .object({
    dealId: id,
    payerPartyId: id.nullable().default(null),
    method: z.enum(['bank_transfer', 'cheque', 'cash', 'virtual_asset', 'mortgage', 'other']),
    amountAed: z.number().positive().max(1e12),
    paidOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().default(null),
    thirdPartyPayer: z.boolean().default(false),
    virtualAssetConversion: z.enum(['none', 'from_virtual_asset', 'to_virtual_asset']).default('none'),
    anonymityEnhanced: z.boolean().default(false),
  })
  .strict()
export type ApiRecordPaymentInput = z.input<typeof apiRecordPaymentInput>

/** Record a payment. The answer is the payment and nothing else, whatever it sets off in compliance. */
export async function apiRecordPayment(ctx: Ctx, input: ApiRecordPaymentInput): Promise<ApiPayment> {
  requireApiClient(ctx)
  const data = parse(apiRecordPaymentInput, input)
  const { payment } = await recordPayment(ctx, data)
  return toApiPayment({ id: payment.id, dealId: payment.dealId, method: payment.method, amountAed: payment.amountAed, paidOn: payment.paidOn, recordedAt: payment.createdAt })
}

/** The client's deals with their payments, as the webhook snapshot reads them. */
export async function apiDealsWithPayments(ctx: Ctx): Promise<{ deal: ApiDeal; payments: ApiPayment[] }[]> {
  requireApiClient(ctx)
  const { deals } = await dealListForAgent(ctx)
  const result: { deal: ApiDeal; payments: ApiPayment[] }[] = []
  for (const summary of deals) {
    const file = await dealFileForAgent(ctx, { dealId: summary.dealId })
    result.push({
      deal: toDeal(file.deal),
      payments: file.payments.map((row) => toApiPayment({ id: row.id, dealId: summary.dealId, method: row.method, amountAed: row.amountAed, paidOn: row.paidOn, recordedAt: row.recordedAt })),
    })
  }
  return result
}
