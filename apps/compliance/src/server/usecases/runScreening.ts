import { screenParty, type CandidateMatch } from '@identlayer/core'
import { z } from 'zod'
import { emit, parse, partyFor, requireWriter, type Ctx } from './_ctx'

export const runScreeningInput = z.object({ partyId: z.string().min(1) })
export type RunScreeningInput = z.input<typeof runScreeningInput>

/**
 * Work a caller adds to this use-case's own write, after the provider's
 * call: the desk's line (throughDeskAfterProvider in deskConsole.ts), so the
 * screening and the desk's line stand or fall together while the provider is
 * never called inside a transaction.
 */
export interface WithinWrite {
  within?: () => Promise<void>
}

/** Screening rows whose `listId` starts with this hold provider matches that belong to no list the pack names. */
export const PROVIDER_LIST_PREFIX = 'provider:'

/**
 * Screen one party twice: the provider's screening, then our own check
 * against each list snapshot in use, stored with that list's version hash.
 *
 * One screening row is written per list, so the record shows which lists the
 * party was screened against. Possible matches are stored for an officer to
 * decide. Nothing here decides a match, and the return value is the same
 * whether or not anything was found, so an agent or buyer who triggers a
 * screening learns nothing from it.
 */
export async function runScreening(ctx: Ctx, input: RunScreeningInput, options: WithinWrite = {}) {
  if (ctx.caller.kind === 'user') requireWriter(ctx)
  const data = parse(runScreeningInput, input)
  const party = await partyFor(ctx, data.partyId)
  let found = 0
  let lists = 0

  const provider = await ctx.gateways.identity.screen({
    partyId: party.id,
    partyKind: party.kind,
    providerReference: party.sumsubApplicantId,
    names: [party.displayName],
  })
  /* The screenings and their events are one write. The provider's call comes before, outside it. */
  await ctx.system.atomically(async () => {
    if (provider.status === 'completed') {
      const placed = new Set<CandidateMatch>()
      for (const listId of provider.listsCovered) {
        const matches = provider.matches.filter((match) => match.listId === listId)
        matches.forEach((match) => placed.add(match))
        await ctx.system.recordScreening(ctx.orgId, {
          partyId: party.id,
          listId,
          /* A provider gives no list version, so the hash of its answer stands in. */
          listVersionHash: provider.resultHash,
          result: matches.length > 0 ? 'possible_match' : 'clear',
          matches,
          providerObservedAt: provider.observedAt ?? null,
        })
        lists += 1
        found += matches.length
      }
      const rest = provider.matches.filter((match) => !placed.has(match))
      /* A provider that claims no pack list still screened the party: its own row records that, clear or not. */
      if (rest.length > 0 || provider.listsCovered.length === 0) {
        await ctx.system.recordScreening(ctx.orgId, {
          partyId: party.id,
          listId: `${PROVIDER_LIST_PREFIX}${provider.provider}`,
          listVersionHash: provider.resultHash,
          result: rest.length > 0 ? 'possible_match' : 'clear',
          matches: rest,
          providerObservedAt: provider.observedAt ?? null,
        })
        found += rest.length
      }
    }

    for (const snapshot of await ctx.gateways.lists.snapshots()) {
      const matches = screenParty({ partyId: party.id, names: [party.displayName], nationality: party.nationalityCountry }, snapshot)
      await ctx.system.recordScreening(ctx.orgId, {
        partyId: party.id,
        listId: snapshot.listId,
        listVersionHash: snapshot.versionHash,
        result: matches.length > 0 ? 'possible_match' : 'clear',
        matches,
      })
      lists += 1
      found += matches.length
    }

    const label = provider.status === 'completed' ? provider.label : null
    await emit(ctx, {
      subjectType: 'party',
      subjectId: party.id,
      kind: 'screening.run',
      summary: label !== null ? `Screening run (${label})` : 'Screening run',
      payload: { partyId: party.id, lists, provider: provider.provider, providerStatus: provider.status },
    })
    if (provider.status === 'not_available') {
      await emit(ctx, {
        subjectType: 'party',
        subjectId: party.id,
        kind: 'screening.provider_not_available',
        summary: 'Provider screening was not recorded, so screening is incomplete',
        payload: { reason: provider.reason },
        officerOnly: true,
      })
    }
    if (found > 0) {
      await emit(ctx, {
        subjectType: 'party',
        subjectId: party.id,
        kind: 'screening.possible_match',
        summary: found === 1 ? 'One possible match needs a decision' : `${found} possible matches need a decision`,
        payload: { partyId: party.id, found },
        officerOnly: true,
      })
    }
    await options.within?.()
  })
  return { screened: true as const }
}
