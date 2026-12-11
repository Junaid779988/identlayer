/**
 * The console's nouns for the organisation's sector (sector pass, 10 December
 * 2026). A screen shared by every sector (config/console-sector.ts
 * CONSOLE_ROUTES, `shared`) names the record a party is on through these,
 * never through the brokerage's own words: a dealer's sale and a provider's
 * engagement are kept as deal rows (usecases/_dealer.ts, _engagement.ts) but
 * read as a sale or an engagement. Words: `consoleWords` in
 * messages/en/dealer.json, csp.json and auditors.json; console.json and
 * common.json for real estate.
 */
import { getTranslations } from 'next-intl/server'
import { consoleSectorFor, type ConsoleSector } from '@/config/console-sector'
import { organisation, type Ctx, type DealRef } from '@/server/usecases'
import { dealTitle } from './parts'

export interface SectorNouns {
  kind: ConsoleSector['kind']
  /** "Deal", "Sale" or "Engagement": a column header or a fact's label. */
  record: string
  /** When the item is on no record. */
  noRecord: string
  /** The link from a report to its record. */
  openRecord: string
  /** The label of the record's title on a report. */
  titleLabel: string
  referenceLabel: string
  /** A dealer's sale amount; null where the sector keeps no amount (providers). */
  amountLabel: string | null
  /** The copy view's group heading. */
  group: string
  /** The enhanced measures section's body when they are required. */
  enhancedRequired: string
  /** The risk form's observation that the record does not fit the party's means. */
  profileMismatch: string
  /**
   * An event's summary on the spine, in the sector's words: a stored summary
   * is evidence and never changes, but a provider's client was added to its
   * engagement through the brokerage's addParty, whose summary reads "Buyer
   * added to the deal". Reworded by kind, as the provider staff spine is
   * (core engagementStaffSpine, `detail.spine` in csp.json and auditors.json).
   */
  spineSummary: (event: { kind?: string; summary: string }) => string
  /** The index tab of a party card on the decision page: the side for a brokerage ("Buyer", "Seller"), the customer or the client otherwise (desk pass). */
  partyTab: (side: string) => string
  /** The decision form's hints for "proceed" and "decline", naming the record. */
  proceedHint: string
  declineHint: string
  /** The decision page's payments list caption. */
  paymentsCaption: string
  /** A match review's back link to the record's decision page (review.backTo.decision for a brokerage). */
  backToRecord: string
  /** "Raise a report" on the decision page: what the draft names. */
  raiseAbout: string
  /** The record's title in the sector's words. */
  title: (deal: DealRef | null) => string
  /** Where the record opens: the console's deal page for a brokerage (and on the desk), the sector's own officer page otherwise. */
  href: (base: string, dealId: string) => string
  /**
   * The "Waiting on client" view (WaitingOnClient.tsx) in the sector's words
   * (desk pass): buyers and sellers for a brokerage (console.json
   * `home.views.waiting_on_client` and `home.waiting`), customers for a
   * dealer, clients for a provider (`consoleWords.waiting*`).
   */
  waiting: {
    definition: string
    empty: string
    caption: string
    /** "Buyer Demo Buyer One", "Customer Demo Customer Farah". */
    party: (side: string, name: string) => string
    /** The role column's value. */
    role: (side: string) => string
    roleColumn: string
  }
}

/** The organisation's sector, read from the store, for a scope. */
export async function sectorOf(ctx: Ctx): Promise<ConsoleSector> {
  const org = await organisation(ctx)
  return consoleSectorFor(org.sectorPackIds[0], org.id)
}

const consoleDeal = (base: string, dealId: string): string => `${base}/decisions/${encodeURIComponent(dealId)}`

export async function sectorNouns(scope: { sector: ConsoleSector; base: string }): Promise<SectorNouns> {
  const t = await getTranslations('console')
  const c = await getTranslations('common')
  const onConsole = scope.base === '/console'
  if (scope.sector.kind === 'brokerage') {
    return {
      kind: 'brokerage',
      record: t('dense.matches.deal'),
      noRecord: t('item.noDeal'),
      openRecord: t('report.openDeal'),
      titleLabel: t('report.fact.property'),
      referenceLabel: t('report.fact.reference'),
      amountLabel: t('report.fact.price'),
      group: t('copy.group.deal'),
      enhancedRequired: t('enhanced.bodyRequired'),
      profileMismatch: t('risk.form.observation.financial_profile_mismatch'),
      spineSummary: (event) => event.summary,
      partyTab: (side) => c(side === 'seller' ? 'side.seller' : 'side.buyer'),
      proceedHint: t('decision.form.hint.proceed'),
      declineHint: t('decision.form.hint.decline'),
      paymentsCaption: t('decision.paymentsCard.caption'),
      raiseAbout: t('raise.bodyDeal'),
      backToRecord: t('review.backTo.decision'),
      title: (deal) => dealTitle(t, c, deal),
      href: consoleDeal,
      waiting: {
        definition: t('home.views.waiting_on_client.definition'),
        empty: t('home.views.waiting_on_client.empty'),
        caption: t('home.views.waiting_on_client.caption'),
        party: (side, name) => t(`home.waiting.side.${side === 'seller' ? 'seller' : 'buyer'}`, { name }),
        role: (side) => t(`home.waiting.sideName.${side === 'seller' ? 'seller' : 'buyer'}`),
        roleColumn: t('home.waiting.columns.side'),
      },
    }
  }
  if (scope.sector.kind === 'dealer') {
    const d = await getTranslations('dealer')
    return {
      kind: 'dealer',
      record: d('consoleWords.record'),
      noRecord: d('consoleWords.noRecord'),
      openRecord: d('consoleWords.openRecord'),
      titleLabel: d('consoleWords.titleLabel'),
      referenceLabel: d('consoleWords.referenceLabel'),
      amountLabel: d('consoleWords.amountLabel'),
      group: d('consoleWords.group'),
      enhancedRequired: d('consoleWords.enhancedRequired'),
      profileMismatch: d('consoleWords.profileMismatch'),
      /* A dealer officer reads a party's events on the dealer files (dealerSpine), not the console party page (config/console-sector.ts). */
      spineSummary: (event) => event.summary,
      partyTab: () => d('consoleWords.partyTab'),
      proceedHint: d('consoleWords.proceedHint'),
      declineHint: d('consoleWords.declineHint'),
      paymentsCaption: d('consoleWords.paymentsCaption'),
      raiseAbout: d('consoleWords.raiseAbout'),
      backToRecord: d('consoleWords.backToRecord'),
      /* `community` holds the goods (usecases/_dealer.ts); `unit` holds the invoice reference, never a title. */
      title: (deal) => (deal === null ? d('consoleWords.noRecord') : (deal.community ?? d('consoleWords.untitled'))),
      href: (base, dealId) => (onConsole ? `/dealer/officer/sales/${encodeURIComponent(dealId)}` : consoleDeal(base, dealId)),
      waiting: {
        definition: d('consoleWords.waitingDefinition'),
        empty: d('consoleWords.waitingEmpty'),
        caption: d('consoleWords.waitingCaption'),
        party: (_side, name) => d('consoleWords.waitingParty', { name }),
        role: () => d('consoleWords.waitingRole'),
        roleColumn: d('consoleWords.waitingRoleColumn'),
      },
    }
  }
  const p = scope.sector.packId === 'ae.auditors' ? await getTranslations('auditors') : await getTranslations('csp')
  return {
    kind: 'provider',
    record: p('consoleWords.record'),
    noRecord: p('consoleWords.noRecord'),
    openRecord: p('consoleWords.openRecord'),
    titleLabel: p('consoleWords.titleLabel'),
    referenceLabel: p('consoleWords.referenceLabel'),
    amountLabel: null,
    group: p('consoleWords.group'),
    enhancedRequired: p('consoleWords.enhancedRequired'),
    profileMismatch: p('consoleWords.profileMismatch'),
    spineSummary: (event) => (event.kind === 'party.added' ? p('detail.spine.party_added') : event.summary),
    partyTab: () => p('consoleWords.partyTab'),
    proceedHint: p('consoleWords.proceedHint'),
    declineHint: p('consoleWords.declineHint'),
    paymentsCaption: p('consoleWords.paymentsCaption'),
    raiseAbout: p('consoleWords.raiseAbout'),
    backToRecord: p('consoleWords.backToRecord'),
    /* `community` holds the engagement's title (usecases/_engagement.ts); `unit` holds the covered service's id. */
    title: (deal) => (deal === null ? p('consoleWords.noRecord') : (deal.community ?? p('consoleWords.untitled'))),
    href: (base, dealId) => (onConsole ? `/provider/officer/${encodeURIComponent(dealId)}` : consoleDeal(base, dealId)),
    waiting: {
      definition: p('consoleWords.waitingDefinition'),
      empty: p('consoleWords.waitingEmpty'),
      caption: p('consoleWords.waitingCaption'),
      party: (_side, name) => p('consoleWords.waitingParty', { name }),
      role: () => p('consoleWords.waitingRole'),
      roleColumn: p('consoleWords.waitingRoleColumn'),
    },
  }
}
