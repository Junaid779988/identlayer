/**
 * The dealer's sales screens (M12): record a sale, add a payment, list sales
 * and customers, open one sale or one customer.
 *
 * Sales staff record sales, and a sale can call for a dealer report (DPMSR).
 * Nothing here tells them so. Every answer is built from the sale, its
 * payments, the customer's own steps and the latest decision, and has the
 * same shape and words whatever the engine found. The report draft is made
 * through the system port (see syncSaleReports in ./_dealer.ts).
 */
import { z } from 'zod'
import { savedName } from './_names'
import { dealFor, emit, parse, partyFor, requireUser, requireWriter, today, UseCaseError, type Ctx } from './_ctx'
import { isSale, requireDealerOrg, saleFacts, saleStatus, syncSaleReports, type SaleFacts } from './_dealer'
import { dealFileForAgent, partiesForAgent, partyForAgent, type AgentDealFile, type AgentPartyListItem, type AgentPartyPage } from './agentWork'
import { WORDS } from './_words'

/** The payment methods a dealer records. A wire transfer is the engine's bank transfer (DP-227). */
export const DEALER_PAYMENT_METHODS = ['cash', 'bank_transfer', 'cheque', 'virtual_asset', 'other'] as const
export type DealerPaymentMethod = (typeof DEALER_PAYMENT_METHODS)[number]

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
const country = z
  .string()
  .trim()
  .transform((value) => value.toUpperCase())
  .pipe(z.string().regex(/^[A-Z]{2}$/))
  .nullable()
  .default(null)

export const newCustomerInput = z.object({
  kind: z.enum(['individual', 'company', 'legal_arrangement']),
  displayName: z.string().trim().min(1).max(200),
  residenceCountry: country,
  nationalityCountry: country,
})

export const recordDealerSaleInput = z
  .object({
    /** A customer already on one of the person's sales. */
    customerId: z.string().min(1).max(200).nullable().default(null),
    /** Or a new customer. Exactly one of the two. */
    newCustomer: newCustomerInput.nullable().default(null),
    /** What was sold, in the sales person's words, for example "Gold bangles, 21 carat". */
    goods: savedName(1, 120, 'goods'),
    /** The dealer's own invoice or receipt number. */
    reference: z
      .string()
      .trim()
      .max(40)
      .nullable()
      .default(null)
      .transform((value) => (value === '' ? null : value)),
    amountAed: z.number().positive().max(1e12),
    method: z.enum(DEALER_PAYMENT_METHODS),
    paidOn: isoDate.nullable().default(null),
    /** Someone other than the customer pays. */
    thirdPartyPayer: z.boolean().default(false),
  })
  .refine((value) => (value.customerId === null) !== (value.newCustomer === null), { message: WORDS.dealerSales.customer, path: ['customerId'] })
export type RecordDealerSaleInput = z.input<typeof recordDealerSaleInput>

/**
 * "Record sale": the sale, its customer and its first payment, in one step.
 * The answer is the sale and customer ids, and nothing else, whatever the
 * sale calls for.
 */
export async function recordDealerSale(ctx: Ctx, input: RecordDealerSaleInput): Promise<{ saleId: string; customerId: string }> {
  const user = requireWriter(ctx)
  const pack = await requireDealerOrg(ctx)
  const data = parse(recordDealerSaleInput, input)

  /*
   * The customer, the sale, the payment and their events are one write. The
   * report drafts they call for come after, as for a brokerage payment
   * (recordPayment): the sale stays on record when that step fails, and the
   * officer's record says so (syncSaleReports).
   */
  const { deal, customerId, paymentId } = await ctx.system.atomically(async () => {
    let customerId: string
    if (data.customerId !== null) {
      const party = await partyFor(ctx, data.customerId)
      /* A customer is someone on a sale. An owner recorded under a company is reached through the company. */
      const onSales = await ctx.store.dealParties.list(ctx.orgId, { partyId: party.id })
      if (onSales.length === 0) throw new UseCaseError('invalid_input', 'Choose a customer from your sales', ['customerId'])
      customerId = party.id
    } else {
      const spec = data.newCustomer as z.infer<typeof newCustomerInput>
      const party = await ctx.store.parties.insert(ctx.orgId, {
        kind: spec.kind,
        displayName: spec.displayName,
        residenceCountry: spec.residenceCountry,
        nationalityCountry: spec.nationalityCountry,
        sumsubApplicantId: null,
        /* Never written here: a rating is for compliance, and the party row is read by sales staff too. */
        riskRating: null,
        status: 'invited',
      })
      customerId = party.id
    }

    const deal = await ctx.store.deals.insert(ctx.orgId, {
      sector: pack.id,
      type: 'sale',
      emirate: null,
      community: data.goods,
      unit: data.reference,
      permitOrTitleReference: data.reference,
      tenure: 'unknown',
      priceAed: data.amountAed,
      status: 'open',
      agentUserId: user.userId,
    })
    await emit(ctx, { subjectType: 'deal', subjectId: deal.id, kind: 'deal.created', summary: 'Sale recorded', payload: { goods: data.goods, reference: data.reference, amountAed: data.amountAed } })
    await ctx.store.dealParties.insert(ctx.orgId, { dealId: deal.id, partyId: customerId, side: 'buyer' })
    await emit(ctx, {
      subjectType: 'party',
      subjectId: customerId,
      kind: 'party.added',
      summary: data.newCustomer !== null ? 'Customer added to the sale' : 'Returning customer added to the sale',
      payload: { dealId: deal.id, side: 'buyer' },
    })
    const payment = await insertPayment(ctx, deal.id, customerId, { method: data.method, amountAed: data.amountAed, paidOn: data.paidOn, thirdPartyPayer: data.thirdPartyPayer })
    return { deal, customerId, paymentId: payment.id }
  })
  await syncSaleReports(ctx, deal, pack, { paymentId })
  return { saleId: deal.id, customerId }
}

export const addDealerPaymentInput = z.object({
  saleId: z.string().min(1).max(200),
  method: z.enum(DEALER_PAYMENT_METHODS),
  amountAed: z.number().positive().max(1e12),
  paidOn: isoDate.nullable().default(null),
  thirdPartyPayer: z.boolean().default(false),
})
export type AddDealerPaymentInput = z.input<typeof addDealerPaymentInput>

/** "Record payment" on a sale paid in parts. The answer is the same whatever the payment means for compliance. */
export async function addDealerPayment(ctx: Ctx, input: AddDealerPaymentInput): Promise<{ recorded: true }> {
  requireWriter(ctx)
  const pack = await requireDealerOrg(ctx)
  const data = parse(addDealerPaymentInput, input)
  const deal = await dealFor(ctx, data.saleId)
  if (!isSale(deal)) throw new UseCaseError('not_found', 'Not found')
  const [customer] = await ctx.store.dealParties.list(ctx.orgId, { dealId: deal.id })
  const payment = await insertPayment(ctx, deal.id, customer?.partyId ?? null, data)
  await syncSaleReports(ctx, deal, pack, { paymentId: payment.id })
  return { recorded: true }
}

async function insertPayment(ctx: Ctx, dealId: string, payerPartyId: string | null, data: { method: DealerPaymentMethod; amountAed: number; paidOn: string | null; thirdPartyPayer: boolean }) {
  /* Not after today in Dubai, as recordPayment (parity pass). For a new sale this runs inside its write, so the refused sale is taken back with it. */
  if (data.paidOn !== null && data.paidOn > today(ctx)) throw new UseCaseError('invalid_input', 'The payment date cannot be in the future', ['paidOn: Use today or an earlier date'])
  /* The payment and its event are one write. */
  const { payment } = await ctx.system.atomically(async () => {
    const payment = await ctx.store.payments.insert(ctx.orgId, {
      dealId,
      payerPartyId,
      method: data.method,
      amountAed: data.amountAed,
      paidOn: data.paidOn,
      thirdPartyPayer: data.thirdPartyPayer,
      virtualAssetConversion: data.method === 'virtual_asset' ? 'from_virtual_asset' : 'none',
      anonymityEnhanced: false,
    })
    await emit(ctx, {
      subjectType: 'payment',
      subjectId: payment.id,
      kind: 'payment.recorded',
      summary: 'Payment recorded',
      payload: { dealId, method: data.method, amountAed: data.amountAed, paidOn: data.paidOn },
    })
    return { payment }
  })
  return payment
}

/* Reading --------------------------------------------------------------------- */

export type DealerSaleStatus = 'with_compliance' | 'cleared' | 'declined'

export interface DealerSaleListItem extends SaleFacts {
  status: DealerSaleStatus
  paidAed: number
  methods: DealerPaymentMethod[]
  customer: { customerId: string; displayName: string; kind: 'individual' | 'company' | 'legal_arrangement' } | null
}

export interface DealerSalesHome {
  sales: DealerSaleListItem[]
  counts: Record<'all' | DealerSaleStatus, number>
  canWrite: boolean
  /** Customers the person can pick for a new sale. */
  customers: { customerId: string; displayName: string; kind: 'individual' | 'company' | 'legal_arrangement' }[]
}

/**
 * The sales a person may see, newest first: their own for sales staff, all of
 * them for anyone else in the dealer. Each with its customer, what has been
 * paid and how, and where it stands. Nothing a check found.
 */
export async function dealerSalesHome(ctx: Ctx): Promise<DealerSalesHome> {
  const user = requireUser(ctx)
  await requireDealerOrg(ctx)
  const all = (await ctx.store.deals.list(ctx.orgId)).filter(isSale)
  const visible = user.role === 'agent' ? all.filter((deal) => deal.agentUserId === user.userId) : all
  const sales: DealerSaleListItem[] = []
  const customers = new Map<string, DealerSalesHome['customers'][number]>()
  for (const deal of visible.sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))) {
    const payments = await ctx.store.payments.list(ctx.orgId, { dealId: deal.id })
    const [onDeal] = await ctx.store.dealParties.list(ctx.orgId, { dealId: deal.id })
    const party = onDeal ? await ctx.store.parties.get(ctx.orgId, onDeal.partyId) : null
    const customer = party === null ? null : { customerId: party.id, displayName: party.displayName, kind: party.kind }
    if (customer !== null && !customers.has(customer.customerId)) customers.set(customer.customerId, customer)
    sales.push({
      ...saleFacts(deal),
      status: await saleStatus(ctx, deal),
      paidAed: payments.reduce((total, payment) => total + payment.amountAed, 0),
      methods: [...new Set(payments.map((payment) => payment.method as DealerPaymentMethod))],
      customer,
    })
  }
  const count = (status: DealerSaleStatus) => sales.filter((sale) => sale.status === status).length
  return {
    sales,
    counts: { all: sales.length, with_compliance: count('with_compliance'), cleared: count('cleared'), declined: count('declined') },
    canWrite: user.role !== 'viewer',
    customers: [...customers.values()].sort((a, b) => a.displayName.localeCompare(b.displayName)),
  }
}

export const dealerSaleForSalesInput = z.object({ saleId: z.string().min(1).max(200) })
export type DealerSaleForSalesInput = z.input<typeof dealerSaleForSalesInput>

export interface DealerSaleForSales {
  sale: SaleFacts & { status: DealerSaleStatus }
  /** The agent's view of the deal file: the customer's own steps, the payments and the timeline. Built for people outside compliance. */
  file: AgentDealFile
}

/** One sale as sales staff may see it. The same view the brokerage workspace uses for a deal, with the sale's own words. */
export async function dealerSaleForSales(ctx: Ctx, input: DealerSaleForSalesInput): Promise<DealerSaleForSales> {
  requireUser(ctx)
  await requireDealerOrg(ctx)
  const data = parse(dealerSaleForSalesInput, input)
  const deal = await dealFor(ctx, data.saleId)
  if (!isSale(deal)) throw new UseCaseError('not_found', 'Not found')
  const file = await dealFileForAgent(ctx, { dealId: deal.id })
  return { sale: { ...saleFacts(deal), status: file.deal.status }, file }
}

/** Customers on the sales a person may see, with where each stands in their own steps. */
export async function dealerCustomersForSales(ctx: Ctx, input: { query?: string } = {}): Promise<{ customers: AgentPartyListItem[]; total: number }> {
  requireUser(ctx)
  await requireDealerOrg(ctx)
  const { parties, total } = await partiesForAgent(ctx, input)
  return { customers: parties, total }
}

export const dealerCustomerForSalesInput = z.object({ customerId: z.string().min(1).max(200) })
export type DealerCustomerForSalesInput = z.input<typeof dealerCustomerForSalesInput>

/** One customer as sales staff may see them: their own steps, their link, and the sales they are on. */
export async function dealerCustomerForSales(ctx: Ctx, input: DealerCustomerForSalesInput): Promise<AgentPartyPage> {
  requireUser(ctx)
  await requireDealerOrg(ctx)
  const data = parse(dealerCustomerForSalesInput, input)
  return partyForAgent(ctx, { partyId: data.customerId })
}
