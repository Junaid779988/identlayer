/**
 * Our own name screening: a second check next to the provider's screening.
 *
 * screenParty returns candidate matches with a score and the reasons for it.
 * It never returns a decision. A person with the officer role reviews each
 * candidate and records a call (false positive, partial, confirmed), and that
 * call is stored against (partyId, listEntryRef) so it survives the daily
 * re-screen (docs/SCHEMA_PROPOSAL.md, match_decisions).
 *
 * The thresholds and score adjustments below are engineering choices of this
 * codebase. They come from no regulation and no list publisher, and they must
 * be tuned against real list data before our own screening is relied on.
 */
import { hashListEntry, type ListEntry, type ListSnapshot } from './lists'
import { comparisonTokens, normaliseName, stripGluedArticle, type NormalisedName } from './names'

export const SCREENING_THRESHOLDS = {
  /** A name score at or above this makes a candidate. Below it, nothing is returned. */
  candidate: 0.85,
  /** A final score at or above this is shown as a strong candidate. */
  strong: 0.94,
  /** Token pairs below this similarity do not count as matching tokens at all. */
  token: 0.8,
} as const

export const SCREENING_ADJUSTMENTS = {
  dobExact: 0.05,
  dobYearOnly: 0.02,
  dobMismatch: -0.15,
  nationalityMatch: 0.03,
  nationalityMismatch: -0.05,
  /** Similarity given to a token and its form without a glued article ("alrashid", "rashid"). */
  gluedArticleSimilarity: 0.97,
} as const

export interface ScreeningParty {
  partyId: string
  names: string[]
  aliases?: string[]
  /** `YYYY-MM-DD`, or `YYYY` when only the year is known. */
  dateOfBirth?: string | null
  /** Country code in the same scheme the list uses. */
  nationality?: string | null
}

export type MatchReasonCode =
  | 'name_exact'
  | 'name_close'
  | 'matched_on_alias'
  | 'dob_match'
  | 'dob_year_match'
  | 'dob_mismatch'
  | 'dob_not_compared'
  | 'nationality_match'
  | 'nationality_mismatch'
  | 'nationality_not_compared'

export interface MatchReason {
  code: MatchReasonCode
  /** Plain description for the officer. */
  detail: string
  /** How much this reason moved the score. */
  effect: number
}

export type MatchBand = 'possible' | 'strong'

export interface CandidateMatch {
  partyId: string
  listId: string | null
  listVersionHash: string | null
  listEntryRef: string
  /** Hash of the list entry as screened, to notice when the entry later changes. */
  listEntryHash: string
  /** Final score between 0 and 1: name score plus the adjustments in `reasons`. */
  score: number
  /** Name similarity alone, between 0 and 1. */
  nameScore: number
  band: MatchBand
  matchedPartyName: string
  matchedEntryName: string
  reasons: MatchReason[]
  /**
   * What a screening provider said about the hit, shown to the officer as the
   * provider's view and never applied (./sumsub-mapping.ts). Absent on our own
   * screening's candidates.
   */
  provider?: {
    name: string
    /** The provider's own call on the hit, for example Sumsub's `matchStatus`. Null when it gave none. */
    matchStatus: string | null
    riskLabels: string[]
    sourceNames: string[]
    /** True when the hit came from the provider's ongoing monitoring. */
    fromOngoingMonitoring: boolean
  }
}

/**
 * Thrown when a party cannot be screened at all. An empty result from
 * screenParty means "no candidates were found", so it must never be returned
 * for a party that was not actually compared with the list.
 */
export class ScreeningInputError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ScreeningInputError'
  }
}

/** Stable key for a party and list entry pair. */
export function matchKey(partyId: string, listEntryRef: string): string {
  return JSON.stringify([partyId, listEntryRef])
}

/* Name similarity */

function jaro(a: string, b: string): number {
  if (a === b) return 1
  if (a.length === 0 || b.length === 0) return 0
  const window = Math.max(0, Math.floor(Math.max(a.length, b.length) / 2) - 1)
  const aMatched = new Array<boolean>(a.length).fill(false)
  const bMatched = new Array<boolean>(b.length).fill(false)
  let matches = 0
  for (let i = 0; i < a.length; i += 1) {
    const from = Math.max(0, i - window)
    const to = Math.min(b.length - 1, i + window)
    for (let j = from; j <= to; j += 1) {
      if (bMatched[j] === true || a[i] !== b[j]) continue
      aMatched[i] = true
      bMatched[j] = true
      matches += 1
      break
    }
  }
  if (matches === 0) return 0
  let transpositions = 0
  let k = 0
  for (let i = 0; i < a.length; i += 1) {
    if (aMatched[i] !== true) continue
    while (bMatched[k] !== true) k += 1
    if (a[i] !== b[k]) transpositions += 1
    k += 1
  }
  return (matches / a.length + matches / b.length + (matches - transpositions / 2) / matches) / 3
}

/** Jaro-Winkler similarity between 0 and 1, with the usual prefix scale of 0.1 over at most four characters. */
export function jaroWinkler(a: string, b: string): number {
  const base = jaro(a, b)
  let prefix = 0
  while (prefix < 4 && prefix < a.length && prefix < b.length && a[prefix] === b[prefix]) prefix += 1
  return base + prefix * 0.1 * (1 - base)
}

/** Similarity of two normalised tokens. */
export function tokenSimilarity(a: string, b: string): number {
  if (a === b) return 1
  const aBare = stripGluedArticle(a)
  const bBare = stripGluedArticle(b)
  if (aBare === b || bBare === a || (aBare !== null && aBare === bBare)) {
    return SCREENING_ADJUSTMENTS.gluedArticleSimilarity
  }
  /* Very short tokens (initials, "bin") only match exactly: one changed letter is a different word. */
  if (a.length < 4 || b.length < 4) return 0
  return jaroWinkler(a, b)
}

/**
 * Similarity of two normalised names between 0 and 1.
 *
 * Tokens are paired greedily, best pair first, and pairs under the token
 * threshold are ignored. With S the sum of paired similarities:
 *   score = 0.7 * S / (tokens in the shorter name) + 0.3 * S / (tokens in the longer name)
 * so a name fully contained in a longer one scores high but below an equal
 * name, and word order does not matter. Equal match keys score 1.
 */
export function nameSimilarity(a: NormalisedName, b: NormalisedName): number {
  if (a.key.length === 0 || b.key.length === 0) return 0
  if (a.key === b.key) return 1
  const aTokens = comparisonTokens(a)
  const bTokens = comparisonTokens(b)
  const pairs: Array<{ i: number; j: number; similarity: number }> = []
  aTokens.forEach((aToken, i) => {
    bTokens.forEach((bToken, j) => {
      const similarity = tokenSimilarity(aToken, bToken)
      if (similarity >= SCREENING_THRESHOLDS.token) pairs.push({ i, j, similarity })
    })
  })
  pairs.sort((x, y) => y.similarity - x.similarity || x.i - y.i || x.j - y.j)
  const usedA = new Set<number>()
  const usedB = new Set<number>()
  let sum = 0
  for (const pair of pairs) {
    if (usedA.has(pair.i) || usedB.has(pair.j)) continue
    usedA.add(pair.i)
    usedB.add(pair.j)
    sum += pair.similarity
  }
  const shorter = Math.min(aTokens.length, bTokens.length)
  const longer = Math.max(aTokens.length, bTokens.length)
  if (shorter === 0) return 0
  /* A single shared token between longer names is not a name match. */
  if (usedA.size < 2 && longer > 1) return Math.min(0.5, sum / longer)
  const score = 0.7 * (sum / shorter) + 0.3 * (sum / longer)
  /* Only equal keys score 1. */
  return Math.min(score, 0.99)
}

/* Date of birth and nationality */

const FULL_DATE = /^(\d{4})-(\d{2})-(\d{2})$/
const YEAR_ONLY = /^(\d{4})$/

function parseDob(text: string): { year: string; full: string | null } | null {
  const trimmed = text.trim()
  const full = FULL_DATE.exec(trimmed)
  if (full?.[1] !== undefined) return { year: full[1], full: trimmed }
  const year = YEAR_ONLY.exec(trimmed)
  if (year?.[1] !== undefined) return { year: year[1], full: null }
  return null
}

function dobReason(partyDob: string | null | undefined, entryDobs: readonly string[] | undefined): MatchReason {
  const party = partyDob === null || partyDob === undefined ? null : parseDob(partyDob)
  const listed = (entryDobs ?? []).map(parseDob).filter((d): d is { year: string; full: string | null } => d !== null)
  if (party === null || listed.length === 0) {
    return { code: 'dob_not_compared', detail: 'Date of birth is missing on one side, so it was not compared', effect: 0 }
  }
  if (party.full !== null && listed.some((d) => d.full === party.full)) {
    return { code: 'dob_match', detail: 'Date of birth is the same', effect: SCREENING_ADJUSTMENTS.dobExact }
  }
  if (listed.some((d) => d.year === party.year && (d.full === null || party.full === null))) {
    return { code: 'dob_year_match', detail: 'Year of birth is the same and one side gives only the year', effect: SCREENING_ADJUSTMENTS.dobYearOnly }
  }
  if (listed.some((d) => d.year === party.year)) {
    return { code: 'dob_year_match', detail: 'Year of birth is the same but the day or month differs', effect: 0 }
  }
  return { code: 'dob_mismatch', detail: 'Date of birth is different', effect: SCREENING_ADJUSTMENTS.dobMismatch }
}

function nationalityReason(partyNationality: string | null | undefined, entryNationalities: readonly string[] | undefined): MatchReason {
  const party = partyNationality?.trim().toUpperCase() ?? ''
  const listed = (entryNationalities ?? []).map((n) => n.trim().toUpperCase()).filter((n) => n.length > 0)
  if (party.length === 0 || listed.length === 0) {
    return { code: 'nationality_not_compared', detail: 'Nationality is missing on one side, so it was not compared', effect: 0 }
  }
  if (listed.includes(party)) {
    return { code: 'nationality_match', detail: 'Nationality is the same', effect: SCREENING_ADJUSTMENTS.nationalityMatch }
  }
  return { code: 'nationality_mismatch', detail: 'Nationality is different', effect: SCREENING_ADJUSTMENTS.nationalityMismatch }
}

/* Screening */

export interface ScreeningOptions {
  /** Overrides the candidate threshold. Mainly for tests and tuning. */
  candidateThreshold?: number
}

function clamp(value: number): number {
  return Math.round(Math.min(1, Math.max(0, value)) * 10000) / 10000
}

interface NameVariant {
  name: NormalisedName
  isAlias: boolean
}

function variants(names: readonly string[], aliases: readonly string[] | undefined): NameVariant[] {
  const out: NameVariant[] = []
  for (const text of names) out.push({ name: normaliseName(text), isAlias: false })
  for (const text of aliases ?? []) out.push({ name: normaliseName(text), isAlias: true })
  return out.filter((variant) => variant.name.key.length > 0)
}

/**
 * Compare one party with every entry of a list.
 *
 * A candidate is returned when the best name score between any party name or
 * alias and any entry name or alias reaches the candidate threshold. Date of
 * birth and nationality only move the final score and the band. A mismatch
 * never removes a candidate, because list data on both is often incomplete or
 * wrong, and dropping a candidate would be a decision.
 * Candidates are sorted by score, highest first, then by entry reference.
 *
 * Throws ScreeningInputError when the party has no name that can be compared
 * (no names, or only blanks and punctuation). Returning an empty list there
 * would read as "screened, nothing found" for a party that was never screened.
 *
 * Limits to keep in mind when reading an empty result:
 *  - Scripts are not transliterated (./names.ts). An Arabic-script party name
 *    is only compared with Arabic-script list names and aliases.
 *  - A party known by a single word is only a candidate against an entry that
 *    also has a single-word name or alias. One shared word between longer
 *    names is not treated as a match.
 *  - Names longer than the limits in ./names.ts are compared on their first part only.
 */
export function screenParty(
  party: ScreeningParty,
  list: ListSnapshot | readonly ListEntry[],
  options: ScreeningOptions = {},
): CandidateMatch[] {
  const snapshot: ListSnapshot | null = Array.isArray(list) ? null : (list as ListSnapshot)
  const entries: readonly ListEntry[] = snapshot !== null ? snapshot.entries : (list as readonly ListEntry[])
  const threshold = options.candidateThreshold ?? SCREENING_THRESHOLDS.candidate
  const partyVariants = variants(party.names, party.aliases)
  if (partyVariants.length === 0) {
    throw new ScreeningInputError('The party has no name that can be screened')
  }
  const matches: CandidateMatch[] = []
  for (const entry of entries) {
    const entryVariants = variants(entry.names, entry.aliases)
    let best: { score: number; party: NameVariant; entry: NameVariant } | null = null
    for (const p of partyVariants) {
      for (const e of entryVariants) {
        const score = nameSimilarity(p.name, e.name)
        if (best === null || score > best.score) best = { score, party: p, entry: e }
      }
    }
    if (best === null || best.score < threshold) continue
    const reasons: MatchReason[] = [
      best.score === 1
        ? { code: 'name_exact', detail: 'Name is the same after normalisation', effect: 1 }
        : { code: 'name_close', detail: `Name is similar (${best.score.toFixed(2)})`, effect: best.score },
    ]
    if (best.party.isAlias || best.entry.isAlias) {
      reasons.push({ code: 'matched_on_alias', detail: 'The closest names include an alias', effect: 0 })
    }
    reasons.push(dobReason(party.dateOfBirth, entry.datesOfBirth))
    reasons.push(nationalityReason(party.nationality, entry.nationalities))
    const adjustment = reasons.slice(1).reduce((sum, reason) => sum + reason.effect, 0)
    const score = clamp(best.score + adjustment)
    matches.push({
      partyId: party.partyId,
      listId: snapshot?.listId ?? null,
      listVersionHash: snapshot?.versionHash ?? null,
      listEntryRef: entry.ref,
      listEntryHash: hashListEntry(entry),
      score,
      nameScore: clamp(best.score),
      band: score >= SCREENING_THRESHOLDS.strong ? 'strong' : 'possible',
      matchedPartyName: best.party.name.original,
      matchedEntryName: best.entry.name.original,
      reasons,
    })
  }
  return matches.sort((a, b) => b.score - a.score || (a.listEntryRef < b.listEntryRef ? -1 : a.listEntryRef > b.listEntryRef ? 1 : 0))
}

/* Decisions that survive re-screening */

export type MatchDecisionKind = 'false_positive' | 'partial' | 'confirmed'

export interface PriorMatchDecision {
  partyId: string
  listEntryRef: string
  decision: MatchDecisionKind
  reason: string
  decidedBy: string
  /** ISO 8601 UTC time. The latest call for a pair is the one in force. */
  decidedAt: string
  /** Hash of the list entry when the call was made, if it was recorded. */
  listEntryHash?: string | null
}

export interface ReviewedMatch extends CandidateMatch {
  /** The call in force for this party and entry, or null when nobody has reviewed it. */
  priorDecision: PriorMatchDecision | null
  /** True when the list entry has changed since the call was made. */
  entryChangedSinceDecision: boolean
  /** True when an officer has to look: no call yet, or the entry changed after the call. */
  needsReview: boolean
}

/** The latest decision for each (partyId, listEntryRef). Decisions are append-only, so a changed call is a later row. */
export function latestDecisions(decisions: readonly PriorMatchDecision[]): Map<string, PriorMatchDecision> {
  /* A time that cannot be read sorts before every real time, so it never hides a dated call. */
  const time = (decision: PriorMatchDecision): number => {
    const parsed = Date.parse(decision.decidedAt)
    return Number.isNaN(parsed) ? Number.NEGATIVE_INFINITY : parsed
  }
  const latest = new Map<string, PriorMatchDecision>()
  for (const decision of decisions) {
    const key = matchKey(decision.partyId, decision.listEntryRef)
    const current = latest.get(key)
    if (current === undefined || time(decision) >= time(current)) {
      latest.set(key, decision)
    }
  }
  return latest
}

/** Attach to each candidate the call already made for the same party and list entry. */
export function applyPriorDecisions(
  matches: readonly CandidateMatch[],
  decisions: readonly PriorMatchDecision[],
): ReviewedMatch[] {
  const latest = latestDecisions(decisions)
  return matches.map((match) => {
    const priorDecision = latest.get(matchKey(match.partyId, match.listEntryRef)) ?? null
    const recordedHash = priorDecision?.listEntryHash ?? null
    const entryChangedSinceDecision = recordedHash !== null && recordedHash !== match.listEntryHash
    return {
      ...match,
      priorDecision,
      entryChangedSinceDecision,
      needsReview: priorDecision === null || entryChangedSinceDecision,
    }
  })
}

/**
 * Whether the call in force on a match still stands (desk pass, 11 December
 * 2026). A call is kept against the party and the list entry, with the hash
 * of the entry as it was (`listEntryHash`) and the screening it was made on,
 * whose list version hash says which version of the list the officer read.
 *
 *  - `none`: nobody has made a call.
 *  - `in_force`: the entry is the one the call was made on; or the call kept
 *    no hash (made before it was recorded) and nothing shows it changed.
 *    A call that kept no hash but was made on a screening of another list
 *    version than the one now on file reads `needs_new_call` (leftovers
 *    pass, 11 December 2026): the list changed under it and nothing says
 *    which entry the officer read, so no officer has decided on this one
 *    (CLAUDE.md rule 1). On the same list version it stands, since the
 *    entry cannot differ; with either version unknown it stands as before,
 *    as applyPriorDecisions reads it. The call itself is never rewritten.
 *  - `needs_new_call`: the entry has changed since the call. The earlier call
 *    stays on record (calls are append-only); an officer makes a new one.
 *
 * `earlierListVersion` is true when the call was made on a screening of a
 * different list version from the one now on file, whether or not this entry
 * changed: the call is shown as made against that earlier version.
 */
export interface MatchCallStanding {
  state: 'none' | 'in_force' | 'needs_new_call'
  earlierListVersion: boolean
  /** The list version hash of the screening the call was made on, or null when not known. */
  callListVersionHash: string | null
}

export function matchCallStanding(
  call: { listEntryHash: string | null; listVersionHash: string | null } | null,
  current: { listEntryHash: string; listVersionHash: string | null },
): MatchCallStanding {
  if (call === null) return { state: 'none', earlierListVersion: false, callListVersionHash: null }
  const earlierListVersion = call.listVersionHash !== null && current.listVersionHash !== null && call.listVersionHash !== current.listVersionHash
  const entryChanged = call.listEntryHash === null ? earlierListVersion : call.listEntryHash !== current.listEntryHash
  return { state: entryChanged ? 'needs_new_call' : 'in_force', earlierListVersion, callListVersionHash: call.listVersionHash }
}

export interface RescreenResult {
  /** True when an officer has something new to look at. */
  anythingNew: boolean
  /** Candidates with no call on record that the previous screening did not have. */
  newMatches: ReviewedMatch[]
  /** Candidates whose list entry changed since the call, or since the previous screening if there is no call. */
  changedMatches: ReviewedMatch[]
  /** Candidates the previous screening already had and nobody has reviewed yet. Not new, still waiting. */
  stillPending: ReviewedMatch[]
  /** Candidates with a call in force and an unchanged entry. Nothing to do. */
  alreadyDecided: ReviewedMatch[]
  /** Keys of candidates the previous screening had and this one does not. */
  noLongerMatching: string[]
}

/**
 * Say whether a re-screen surfaces anything new.
 * `previous` is the candidate list of the last screening for the same parties
 * (empty for a first screening). `current` is the new one. `decisions` are all
 * match decisions on record for those parties.
 */
export function compareRescreen(
  previous: readonly CandidateMatch[],
  current: readonly CandidateMatch[],
  decisions: readonly PriorMatchDecision[],
): RescreenResult {
  const before = new Map(previous.map((match) => [matchKey(match.partyId, match.listEntryRef), match]))
  const result: RescreenResult = {
    anythingNew: false,
    newMatches: [],
    changedMatches: [],
    stillPending: [],
    alreadyDecided: [],
    noLongerMatching: [],
  }
  const seen = new Set<string>()
  for (const match of applyPriorDecisions(current, decisions)) {
    const key = matchKey(match.partyId, match.listEntryRef)
    seen.add(key)
    const old = before.get(key)
    if (match.priorDecision !== null) {
      if (match.entryChangedSinceDecision) result.changedMatches.push(match)
      else result.alreadyDecided.push(match)
    } else if (old === undefined) {
      result.newMatches.push(match)
    } else if (old.listEntryHash !== match.listEntryHash) {
      result.changedMatches.push(match)
    } else {
      result.stillPending.push(match)
    }
  }
  for (const key of before.keys()) if (!seen.has(key)) result.noLongerMatching.push(key)
  result.anythingNew = result.newMatches.length > 0 || result.changedMatches.length > 0
  return result
}

/** Shorthand for compareRescreen(...).anythingNew. */
export function rescreenSurfacesAnythingNew(
  previous: readonly CandidateMatch[],
  current: readonly CandidateMatch[],
  decisions: readonly PriorMatchDecision[],
): boolean {
  return compareRescreen(previous, current, decisions).anythingNew
}
