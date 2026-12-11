/**
 * Shared by the dealer workspace use-cases (M12): the gate, and the one place
 * that knows how a dealer's sale is kept.
 *
 * A sale is a deal row of sector `ae.dpms` until the schema has a table for
 * a sale of goods (docs/OPEN_QUESTIONS.md, question 87):
 *  - `community` holds the goods, as the sales person describes them;
 *  - `unit` and `permitOrTitleReference` hold the dealer's own invoice reference, or null;
 *  - `priceAed` holds the sale amount;
 *  - the customer is on the deal as its `buyer`;
 *  - `emirate` and `tenure` are not used.
 */
import { requiredReports, type DealRow, type MatchCallStanding, type EventRecord, type PartyRow, type SectorPack } from '@identlayer/core'
import { workspaceOpenFor } from '../../config/availability'
import { emit, organisation, packFor, storeCaller, UseCaseError, type Ctx } from './_ctx'
import { actorView, type ActorView } from './_console'
import { callStandingOf, dealFile, type OpenMatch } from './_facts'
import type { MatchCall } from './matchesForOfficer'
import { draftSpec } from './_reports'

export const DEALER_PACK_ID = 'ae.dpms'

/**
 * The organisation in hand works in the dealer workspace: its sector pack is
 * ae.dpms, and the availability list lets it in (a demo organisation, while
 * the sector is not open to customers). Anything else is refused the same
 * way, so the answer says nothing about the organisation.
 */
export async function requireDealerOrg(ctx: Ctx): Promise<SectorPack> {
  const org = await organisation(ctx)
  if (org.sectorPackIds[0] !== DEALER_PACK_ID || !workspaceOpenFor(DEALER_PACK_ID, org.id)) {
    throw new UseCaseError('not_configured', 'The dealer workspace is not open for this organisation')
  }
  return packFor(ctx)
}

export interface SaleFacts {
  saleId: string
  goods: string
  reference: string | null
  amountAed: number | null
  createdAt: string
}

export function saleFacts(deal: DealRow): SaleFacts {
  return { saleId: deal.id, goods: deal.community ?? '', reference: deal.unit, amountAed: deal.priceAed, createdAt: deal.createdAt }
}

export const isSale = (deal: DealRow): boolean => deal.sector === DEALER_PACK_ID

/** The customers on a sale, as the engine's counterparties: their kind is what the dealer report trigger reads. */
export async function saleCounterparties(ctx: Ctx, deal: DealRow): Promise<PartyRow[]> {
  const rows: PartyRow[] = []
  for (const onDeal of await ctx.store.dealParties.list(ctx.orgId, { dealId: deal.id })) {
    const party = await ctx.store.parties.get(ctx.orgId, onDeal.partyId)
    if (party !== null) rows.push(party)
  }
  return rows
}

/**
 * After a sale or a payment: ask the engine which reports the sale now calls
 * for, with the customers' kinds, and make sure a draft exists for each.
 *
 * Sales staff record sales, and must never learn that a report exists. The
 * drafts are made through the system port, which returns nothing; its events
 * are officer-only. A failure here goes to an officer-only event, and the
 * person recording the sale gets the same answer as always.
 */
export async function syncSaleReports(ctx: Ctx, deal: DealRow, pack: SectorPack, cause: { paymentId: string }): Promise<void> {
  try {
    const parties = (await saleCounterparties(ctx, deal)).map((party) => ({
      id: party.id,
      kind: party.kind,
      ...(party.residenceCountry !== null ? { residenceCountry: party.residenceCountry } : {}),
      ...(party.nationalityCountry !== null ? { nationalityCountry: party.nationalityCountry } : {}),
    }))
    const required = requiredReports(await dealFile(ctx, deal), [], pack, { parties })
    /* The drafts and their events are one write: a failure leaves none of them, and the catch below records it. */
    await ctx.system.atomically(() =>
      ctx.system.syncReportDrafts(
        ctx.orgId,
        required.reports.map((report) => draftSpec(report, { dealId: deal.id, partyId: null })),
        ctx.now,
      ),
    )
  } catch {
    await emit(ctx, {
      subjectType: 'deal',
      subjectId: deal.id,
      kind: 'report.draft_sync_failed',
      summary: 'Report drafts could not be checked after a payment. Check this sale by hand.',
      payload: { dealId: deal.id, paymentId: cause.paymentId },
      officerOnly: true,
    })
  }
}

/**
 * Where a sale stands for anyone outside compliance: the latest decision only.
 * Reports, matches and ratings play no part. Read from the sale's status,
 * which recordDecision writes after each decision (`cleared`, `declined`, or
 * `on_hold`, which reads as with compliance) and which only a recorded
 * decision can make cleared or declined (guardDecidedStatus in the app, and
 * 20261209100000_store_alignment.sql in the database). Not from the decision rows: in supabase mode sales staff
 * read none of them under row-level security, so every sale read "with
 * compliance" to them however it was decided.
 */
export async function saleStatus(_ctx: Ctx, deal: DealRow): Promise<'with_compliance' | 'cleared' | 'declined'> {
  if (deal.status === 'cleared') return 'cleared'
  if (deal.status === 'declined' || deal.status === 'exited') return 'declined'
  return 'with_compliance'
}

export interface SpineEntry {
  id: string
  at: string
  actor: ActorView
  summary: string
  hash: string
}

/**
 * The officer's file spine (brief 6.7) for a set of subjects: every event the
 * reader may see about them, newest first. Read through the caller's store, so
 * officer-only events (risk, matches, decisions, reports, supplier entries)
 * reach the officer and deputy only.
 */
export async function dealerSpine(ctx: Ctx, subjectIds: ReadonlySet<string>): Promise<SpineEntry[]> {
  const events = (await ctx.store.events.list(storeCaller(ctx), ctx.orgId)) as EventRecord[]
  return events
    .filter((event) => subjectIds.has(event.subjectId))
    .sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : b.seq - a.seq))
    .map((event) => ({ id: event.hash, at: event.at, actor: actorView(event.actor), summary: event.summary, hash: event.hash }))
}

/**
 * One possible match on a dealer file (customer or supplier), with the party it
 * is on: the file's own party or anyone recorded beneath it. Two parties can
 * match the same list entry, so a row is known by partyId plus reference, and
 * the row links to the console's match review for that party and reference
 * (matches pass, critic findings 2 and 3). `decision` is the call in force, or
 * null while it waits (brief 6.2.4: show the reason, not just the result).
 * Officer pages only: both use cases start with requireOfficerView.
 */
export interface DealerMatchRow {
  partyId: string
  partyName: string
  listEntryReference: string
  /** The latest call, kept on record when the entry changes since; `standing` says whether it still stands. */
  decision: MatchCall | null
  /**
   * Whether the latest call still stands, read as the console reads it
   * (callStandingOf in _facts.ts, core matchCallStanding): `needs_new_call`
   * when the list entry changed since the call (calls pass). Officer pages
   * only, as every field here: the customer and supplier files are behind
   * requireOfficerView.
   */
  standing: MatchCallStanding
}

/** The rows for a file's matches, in matchesFor's order, each with the matched party's display name and the standing of its call. */
export async function dealerMatchRows(ctx: Ctx, matches: readonly OpenMatch[]): Promise<DealerMatchRow[]> {
  const names = new Map<string, string>()
  for (const partyId of new Set(matches.map((item) => item.partyId))) names.set(partyId, (await ctx.store.parties.get(ctx.orgId, partyId))?.displayName ?? '')
  const rows: DealerMatchRow[] = []
  for (const item of matches) {
    rows.push({ partyId: item.partyId, partyName: names.get(item.partyId) ?? '', listEntryReference: item.match.listEntryRef, decision: item.decision?.decision ?? null, standing: await callStandingOf(ctx, item) })
  }
  return rows
}
