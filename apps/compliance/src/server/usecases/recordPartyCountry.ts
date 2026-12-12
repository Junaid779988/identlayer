import { hashCanonical, latestOf, partyCountryChanges, PartyCountryInputError, partyCountrySummary } from '@identlayer/core'
import { z } from 'zod'
import { PartyCountryMovedError } from '../party-country'
import { actorId, notPermitted, packFor, parse, partyFor, rootsOf, UseCaseError, type Ctx } from './_ctx'
import { requireOfficerHere } from './_console'
import { ratingReassessment, recordStaleRatings } from './_countries'
import { linkFlowView, requireLinkConsent } from './linkFlowView'
import { WORDS } from './_words'

/** A two-letter code, '' or null to clear it, or left out to keep what is recorded. Checked against the ISO table by core partyCountryChanges. */
const countryField = z
  .string()
  .trim()
  .max(2)
  .nullable()
  .optional()
  .transform((value) => (value === '' ? null : value))

export const recordPartyCountryInput = z.object({
  partyId: z.string().min(1),
  residenceCountry: countryField,
  nationalityCountry: countryField,
})
export type RecordPartyCountryInput = z.input<typeof recordPartyCountryInput>

/**
 * Set or correct a party's country of residence or nationality after it was
 * recorded (countries pass, 11 December 2026). Brief 13 names residence or
 * nationality in a high-risk jurisdiction as a risk factor, so a party made
 * without them is never rated for it until they are set.
 *
 * Who may: an officer or deputy of the organisation in hand (or its desk
 * officer, assigned), for any party; or the holder of a party link, once
 * they have agreed to the checks, for the party on the link and anyone they
 * named beneath it. An agent, a viewer and the system may not.
 *
 * Append-only: the row and one `party.country_recorded` event are written
 * together by the system port, whose summary keeps the earlier value (core
 * partyCountrySummary); signed-in people hold no update on the columns
 * (20261211262000_party_country_writes.sql). The newest rating of the party
 * and of every party above it (whose rating read this party's countries
 * through the ownership graph), where there is one, is marked as needing a
 * new assessment in the same write: the officer-only
 * `risk.reassessment_needed` event (the stale rating mechanism of the
 * ratings pass), and every reader shows "Needs a new assessment"
 * (ratingReassessment). Nothing is re-rated
 * (ground rule 1). The holder of a link is told only that the country is
 * saved, never anything about a rating.
 */
export async function recordPartyCountry(ctx: Ctx, input: RecordPartyCountryInput): Promise<{ partyId: string; changed: boolean }> {
  if (ctx.caller.kind === 'system') throw notPermitted()
  if (ctx.caller.kind === 'user') await requireOfficerHere(ctx)
  const data = parse(recordPartyCountryInput, input)
  if (ctx.caller.kind === 'link') requireLinkConsent(await linkFlowView(ctx))
  if (data.residenceCountry === undefined && data.nationalityCountry === undefined) throw new UseCaseError('invalid_input', WORDS.countries.nothingChanged, ['residenceCountry'])
  const party = await partyFor(ctx, data.partyId)
  const before = { residenceCountry: party.residenceCountry ?? null, nationalityCountry: party.nationalityCountry ?? null }
  let changes
  try {
    changes = partyCountryChanges(party.kind, before, {
      ...(data.residenceCountry !== undefined ? { residenceCountry: data.residenceCountry } : {}),
      ...(data.nationalityCountry !== undefined ? { nationalityCountry: data.nationalityCountry } : {}),
    })
  } catch (error) {
    if (error instanceof PartyCountryInputError) throw new UseCaseError('invalid_input', error.reason === 'not_assigned' ? WORDS.countries.notAssigned : WORDS.countries.notForKind, [error.field])
    throw error
  }
  if (changes.length === 0) return { partyId: party.id, changed: false }
  const next = { ...before }
  for (const change of changes) next[change.field] = change.to
  const pack = await packFor(ctx)
  try {
    await ctx.system.atomically(async () => {
      await ctx.system.recordPartyCountries(ctx.orgId, party.id, before, next, {
        actor: actorId(ctx),
        summary: partyCountrySummary(changes),
        payloadHash: hashCanonical({ partyId: party.id, changes }),
        at: ctx.now.toISOString(),
      })
      /*
       * The newest rating of the party and of every party above it in the
       * ownership records, if any, needs a new assessment now: a rating reads
       * the countries of the whole ownership graph beneath its subject
       * (assessPartyRisk passes partyGraph; the engine's
       * party_country_on_high_risk_list looks at every party in it), so an
       * owner's corrected nationality changes the company's rating too
       * (countries review, 11 December 2026). Written by the system in the
       * same transaction (strict), keyed like every stale rating event so a
       * second change before the officer assesses again writes no second
       * one. The list reason wins when the list moved too.
       */
      const stale = []
      for (const subjectId of await rootsOf(ctx, party.id)) {
        const rated = latestOf(await ctx.system.ratingsOfParty(ctx.orgId, subjectId))
        if (rated === undefined) continue
        stale.push({ row: rated, reason: ratingReassessment(pack, rated) ?? ('party_country_changed' as const), subjectType: 'party' as const, subjectId })
      }
      await recordStaleRatings(ctx, pack, stale, { strict: true })
    })
  } catch (error) {
    if (error instanceof PartyCountryMovedError) throw new UseCaseError('conflict', WORDS.countries.moved, ['residenceCountry'])
    throw error
  }
  return { partyId: party.id, changed: true }
}
