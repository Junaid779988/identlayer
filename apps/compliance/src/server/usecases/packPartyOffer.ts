/**
 * What the party page offers outside real estate, read from the sector pack
 * itself (desk pass, 11 December 2026). The console party page was built for
 * real estate: its risk form lists the real estate pack's eight observations
 * in the console's own words, and its source of funds section explains itself
 * in the console's words. A dealer or provider client's party page (the
 * provider officer's console party page, and the desk's client console) now
 * shows only what the client's pack defines:
 *
 *  - the observations: every observation the pack's risk factors read (core
 *    `engagementObservations`, as the provider officer's engagement page lists
 *    them), each labelled with the factor's own reason and its source. A code
 *    the pack does not read is not offered (assessPartyRisk refuses it too).
 *  - the source of funds and wealth checks: the pack's own required checks of
 *    kind `source_of_funds` and `source_of_wealth` for the party's kind, each
 *    with its text and source. A pack with neither shows no such section.
 *
 * No factor, check or text is made up here: each is the pack's, with the
 * source the pack cites. Whether the console's own words around them are
 * right for these sectors stays open question 256.
 */
import { dealerObservations, engagementObservations, readSupplierRows, SUPPLIER_SUBJECT, supplierSubjectId, type PartyKind, type RuleSource, type SectorPack } from '@identlayer/core'
import { packFor, type Ctx } from './_ctx'
import { requireOfficerView, sourceView, type SourceView } from './_console'

export interface SectorPartyView {
  /** The observations the pack reads, in the pack's order. */
  observations: { code: string; label: string; source: SourceView }[]
  /** The pack's source of funds and wealth checks for this kind of party; empty when it has none. */
  fundsChecks: { id: string; kind: 'source_of_funds' | 'source_of_wealth'; text: string; source: SourceView }[]
}

/**
 * The observations the pack reads for this party (review of the desk pass).
 * A dealer's pack holds customer factors and the supplier groups of the
 * responsible sourcing regulations side by side (AE_DPMS_RULE_CONTEXT); the
 * dealer's own files offer only the factors of their context (core
 * dealerObservations), so a party with a supplier file is a supplier and
 * every other party a customer. Every other pack offers all it reads (core
 * engagementObservations). assessPartyRisk checks codes against the same list.
 */
export async function partyObservations(ctx: Ctx, pack: SectorPack, partyId: string | null): Promise<{ code: string; reason: string; source: RuleSource }[]> {
  if (pack.id !== 'ae.dpms') return engagementObservations(pack)
  const supplier =
    partyId !== null &&
    readSupplierRows(await ctx.store.riskAssessments.list(ctx.orgId, { subjectType: SUPPLIER_SUBJECT, subjectId: supplierSubjectId(partyId) })).some((item) => item.record.type === 'supplier.opened')
  return dealerObservations(supplier ? 'supplier' : 'customer', pack)
}

/** The organisation's own pack's offer for a party of this kind. Officers only, like the party page. The screen uses it outside real estate; a brokerage keeps the console's own words. */
export async function packPartyOffer(ctx: Ctx, partyKind: PartyKind, partyId: string | null = null): Promise<SectorPartyView> {
  await requireOfficerView(ctx)
  const pack = await packFor(ctx)
  return {
    observations: (await partyObservations(ctx, pack, partyId)).map((item) => ({ code: item.code, label: item.reason, source: sourceView(item.source) })),
    fundsChecks: (pack.requiredChecks[partyKind] ?? []).flatMap((check) =>
      check.spec.kind === 'source_of_funds' || check.spec.kind === 'source_of_wealth' ? [{ id: check.id, kind: check.spec.kind, text: check.text, source: sourceView(check.source) }] : [],
    ),
  }
}
