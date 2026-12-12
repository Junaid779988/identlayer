/**
 * The identity simulator for local mode. It stands in for Sumsub, touches no
 * network, and says so: every result it gives carries the label
 * "Simulated check", which the screens show next to the result.
 *
 * It is deterministic. The same party always gets the same reference and the
 * same outcome. The outcome is `pass` unless the party has been told
 * otherwise through the `outcomes` source: `fail` makes the identity check
 * come back RED, `partial_match` makes the screening return one possible match.
 */
import { AE_MANDATORY_SCREENING_LISTS, hashCanonical, identityStartPrecheck, sha256Hex, type CandidateMatch } from '@identlayer/core'
import fs from 'node:fs'
import path from 'node:path'
import { companyDetailsRefused, type IdentityGateway, type ProviderScreening, type SimulatedIdentityOutcome, type StartedCheck, type VerificationResult } from './types'

export const SIMULATED_LABEL = 'Simulated check'
export const SIMULATOR_PROVIDER = 'simulator'
/** The list id simulated matches are filed under. It is not a real list. */
export const SIMULATED_LIST_ID = 'simulated-provider-list'

/** `retry` is an identity check that did not pass and may be tried again. `fail` is one that may not. */
export type SimulatedOutcome = 'pass' | 'retry' | 'fail' | 'partial_match'

/**
 * Where the outcome chosen for a party's identity check alone is kept. It is
 * apart from the party's own entry, which also drives the simulated
 * screening, so choosing "pass" in the demo never removes a scripted match.
 */
export function identityOutcomeKey(partyId: string): string {
  return `identity:${partyId}`
}

export interface SimulatedOutcomes {
  get(partyId: string): SimulatedOutcome | undefined
  set(partyId: string, outcome: SimulatedOutcome): void
}

export function createMemoryOutcomes(initial: Record<string, SimulatedOutcome> = {}): SimulatedOutcomes {
  const map = new Map<string, SimulatedOutcome>(Object.entries(initial))
  return { get: (partyId) => map.get(partyId), set: (partyId, outcome) => void map.set(partyId, outcome) }
}

/** Outcomes kept in a small JSON file, so the seed's choices survive a restart. */
export function createFileOutcomes(file: string): SimulatedOutcomes {
  const read = (): Record<string, SimulatedOutcome> => {
    try {
      return JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, SimulatedOutcome>
    } catch {
      return {}
    }
  }
  return {
    get: (partyId) => read()[partyId],
    set(partyId, outcome) {
      const all = read()
      all[partyId] = outcome
      fs.mkdirSync(path.dirname(file), { recursive: true })
      fs.writeFileSync(file, JSON.stringify(all, null, 2), 'utf8')
    },
  }
}

export function simulatedReference(partyId: string): string {
  return `DEMO-SIM-${sha256Hex(partyId).slice(0, 12).toUpperCase()}`
}

export interface SimulatorOptions {
  outcomes?: SimulatedOutcomes
  /**
   * The pack list ids the simulator states it covered. A real provider's
   * coverage is a fact about the contract. The simulator's is make-believe,
   * which is why its results are labelled.
   */
  listsCovered?: string[]
}

export function createSimulatorIdentityGateway(options: SimulatorOptions = {}): IdentityGateway & { outcomes: SimulatedOutcomes } {
  const outcomes = options.outcomes ?? createMemoryOutcomes()
  const listsCovered = options.listsCovered ?? AE_MANDATORY_SCREENING_LISTS.map((list) => list.id)
  const outcomeOf = (partyId: string): SimulatedOutcome => outcomes.get(partyId) ?? 'pass'

  return {
    provider: SIMULATOR_PROVIDER,
    simulated: true,
    outcomes,
    async startCheck(input): Promise<StartedCheck> {
      /*
       * The same check the Sumsub gateway makes before creating an applicant
       * (core identityStartPrecheck; https://docs.sumsub.com/reference/create-applicant
       * asks a company for `fixedInfo.companyInfo` with `companyName` and an
       * alpha-3 `country`), so a company production would refuse is refused
       * here too, with the same reason, and nothing is recorded.
       */
      const checked = identityStartPrecheck({ partyKind: input.partyKind, existingReference: input.existingReference, displayName: input.displayName, residenceCountry: input.residenceCountry })
      if (!checked.ok) throw companyDetailsRefused(checked.refusal)
      return {
        provider: SIMULATOR_PROVIDER,
        providerReference: simulatedReference(input.partyId),
        level: `simulated-${input.partyKind}-${input.riskTier}`,
        hostedUrl: null,
        label: SIMULATED_LABEL,
      }
    },
    simulateIdentity(input: { partyId: string; outcome: SimulatedIdentityOutcome }): void {
      outcomes.set(identityOutcomeKey(input.partyId), input.outcome)
    },
    async fetchResult(input): Promise<VerificationResult> {
      const outcome = outcomes.get(identityOutcomeKey(input.partyId)) ?? outcomeOf(input.partyId)
      const failed = outcome === 'fail' || outcome === 'retry'
      const answer = failed ? 'RED' : 'GREEN'
      const rejectType = outcome === 'fail' ? 'FINAL' : outcome === 'retry' ? 'RETRY' : null
      /* A final answer keeps the shape it always had, so the seed's hashes do not move. A retry says so in what is hashed. */
      const raw = { simulated: true, reference: input.providerReference, reviewStatus: 'completed', reviewAnswer: answer, ...(outcome === 'retry' ? { reviewRejectType: rejectType } : {}) }
      return {
        status: 'completed',
        reviewAnswer: answer,
        rejectLabels: outcome === 'fail' ? ['SIMULATED_DOCUMENT_NOT_ACCEPTED'] : outcome === 'retry' ? ['SIMULATED_PHOTO_NOT_CLEAR'] : [],
        rejectType,
        resultHash: hashCanonical(raw),
        label: SIMULATED_LABEL,
      }
    },
    async screen(input): Promise<ProviderScreening> {
      const outcome = outcomeOf(input.partyId)
      const name = input.names[0] ?? ''
      const matches: CandidateMatch[] = []
      if (outcome === 'partial_match') {
        const entry = { ref: `DEMO-SIM-ENTRY-${sha256Hex(input.partyId).slice(0, 8).toUpperCase()}`, name: `${name} (simulated list entry)` }
        matches.push({
          partyId: input.partyId,
          listId: SIMULATED_LIST_ID,
          listVersionHash: null,
          listEntryRef: entry.ref,
          listEntryHash: hashCanonical(entry),
          score: 0.9,
          nameScore: 0.9,
          band: 'possible',
          matchedPartyName: name,
          matchedEntryName: entry.name,
          reasons: [{ code: 'name_close', detail: `${SIMULATED_LABEL}: the name is similar to a made-up list entry`, effect: 0.9 }],
        })
      }
      return {
        status: 'completed',
        provider: SIMULATOR_PROVIDER,
        listsCovered: [...listsCovered],
        matches,
        resultHash: hashCanonical({ simulated: true, partyId: input.partyId, outcome, matches: matches.map((match) => match.listEntryRef) }),
        label: SIMULATED_LABEL,
      }
    },
  }
}
