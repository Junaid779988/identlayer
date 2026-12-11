import { hashCanonical, SumsubApiError, type Caller, type PartyLinkRow, type PartyRow, type Store } from '@identlayer/core'
import { actorId, emit, type Ctx } from './_ctx'

/**
 * How often an owner link is tried, and how long to wait between tries. Our
 * own numbers, not a provider rule (open question 136): three tries, a
 * quarter of a second then one second apart, so the person starting their
 * check waits at most about a second and a quarter longer.
 */
export const OWNER_LINK_ATTEMPTS = 3
export const OWNER_LINK_BACKOFF_MS: readonly number[] = [250, 1000]

/**
 * Whether a failed link is worth trying again: no answer at all (the
 * network), too many requests (429) or a failure on the provider's side
 * (5xx). A 4xx other than 429 says the request itself was refused; sending
 * it again would be refused again.
 */
export function ownerLinkRetryable(error: unknown): boolean {
  if (error instanceof SumsubApiError) return error.status === 429 || error.status >= 500
  return true
}

export interface OwnerLinkOptions {
  /** Waits between tries. Tests pass one that does not sleep. */
  wait?: (ms: number) => Promise<void>
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

/** Which owner, which company link and which provider a link event is about. */
export interface OwnerLinkAbout {
  ownerPartyId: string
  partyLinkId: string
  provider: string
}

/**
 * The payload of every `verification.owner_linked` event. Events keep only
 * the hash of their payload, so the payload is the same for every event about
 * one owner, company link and provider: the record can then tell, from the
 * hashes alone, whether a link is already recorded (ownerLinkRecorded). How it
 * was made (first try, a later try, found already there, found by a later
 * run) is in the summary. Robustness pass, 10 December 2026: before, the hash
 * also covered the provider's beneficiary id and the try, which made a
 * recorded link impossible to find again.
 */
export function ownerLinkedPayload(about: OwnerLinkAbout): Record<string, unknown> {
  return { ownerPartyId: about.ownerPartyId, partyLinkId: about.partyLinkId, provider: about.provider, linked: true }
}

/** Who reads the record's events for a system run: the organisation's officer, through the store that person reads with. */
export interface OwnerLinkReader {
  caller: Caller
  store: Store
}

/**
 * The company's `verification.owner_linked` payload hashes, read as the
 * organisation's officer and never as anyone else (SystemPort.ownerLinkHashes).
 * Every such event is officer-only (owner links pass, 10 December 2026), so
 * reading as the caller would add nothing an officer does not read, and for
 * an agent or a link holder it would read nothing. `null` when the
 * organisation has no officer: the caller defers.
 */
async function recordedLinks(ctx: Ctx, companyId: string): Promise<Set<string> | null> {
  const hashes = await ctx.system.ownerLinkHashes(ctx.orgId, companyId)
  return hashes === null ? null : new Set(hashes)
}

/** Whether the company's record already holds this owner's link. */
export function ownerLinkRecorded(recorded: ReadonlySet<string>, about: OwnerLinkAbout): boolean {
  return recorded.has(hashCanonical(ownerLinkedPayload(about)))
}

/**
 * The only way the app records an owner link (owner links pass, 10 December
 * 2026). It writes one `verification.owner_linked` event, officer-only, unless
 * the record already holds that link, through SystemPort.recordOwnerLink:
 * under the organisation's lock, in one write, reading the record's link
 * hashes again first, as the officer (review of the robustness pass, 10
 * December 2026). The daily job, the officer's "Screen again", a desk "Screen
 * again", an owner link retry, a link holder's check, the first officer's run
 * and the companyStructureChanged webhook can each find the same link at the
 * provider at the same moment; without the lock each wrote its own event.
 *
 * Officer-only for every path: before this pass a link holder's check, a
 * retry and "Screen again" wrote links everyone in the organisation could
 * read, while the webhook, the daily job and the first officer's run wrote
 * them officer-only, so one record held both and only an officer could tell
 * whether a link was recorded. The system port writes it, so a caller who may
 * not write officer-only events under row-level security (a link holder, a
 * provider's staff) still records it; the actor is the caller.
 *
 * With no officer nothing is written: the link waits for the first officer's
 * run or the daily job, as the webhook's does (question 246). The provider is
 * never called in here. Returns whether it wrote. `src/test/owner-link-writes.test.ts`
 * lists every caller and fails on any other write of the event.
 */
async function recordOwnerLinkOnce(ctx: Ctx, companyId: string, about: OwnerLinkAbout, summary: string): Promise<boolean> {
  const outcome = await ctx.system.recordOwnerLink(ctx.orgId, companyId, {
    actor: actorId(ctx),
    summary,
    payloadHash: hashCanonical(ownerLinkedPayload(about)),
    at: ctx.now.toISOString(),
  })
  return outcome === 'recorded'
}

interface OwnerPair {
  company: string
  companyReference: string
  owner: string
  ownerReference: string
  link: PartyLinkRow
}

/** Each company and owner pair around a party where both have a check at the provider: the party as owner, or as company. */
async function ownerPairs(ctx: Ctx, party: Pick<PartyRow, 'id' | 'kind'>, reference: string): Promise<OwnerPair[]> {
  const links = await ctx.store.partyLinks.list(ctx.orgId)
  const pairs: OwnerPair[] = []
  for (const link of links) {
    if (link.childPartyId === party.id) {
      const company = await ctx.store.parties.get(ctx.orgId, link.parentPartyId)
      if (company?.kind === 'company' && company.sumsubApplicantId !== null) {
        pairs.push({ company: company.id, companyReference: company.sumsubApplicantId, owner: party.id, ownerReference: reference, link })
      }
    } else if (link.parentPartyId === party.id && party.kind === 'company') {
      const owner = await ctx.store.parties.get(ctx.orgId, link.childPartyId)
      if (owner !== null && owner.sumsubApplicantId !== null) {
        pairs.push({ company: party.id, companyReference: reference, owner: owner.id, ownerReference: owner.sumsubApplicantId, link })
      }
    }
  }
  return pairs
}

/**
 * Link a party's new provider check to its company's at the provider, in
 * both directions: when an owner gets an applicant and its company already
 * has one, and when a company gets one and its owners already have theirs.
 * So whichever of the two starts second makes the link, once.
 *
 * Called by startVerification after the check row is written, outside any
 * transaction (it calls the provider), and by retryOwnerLinks when an
 * officer asks for a failed link to be tried again. Writes no row: each link,
 * each retry and a final failure are events on the company.
 *
 * Before linking, the company's beneficiaries are read from the provider
 * (linkedOwners): an owner already there is not linked again, so a retry, or
 * an officer's second try, does not make a second link. A link that fails
 * for a reason worth retrying (ownerLinkRetryable) is tried
 * OWNER_LINK_ATTEMPTS times with OWNER_LINK_BACKOFF_MS between, each failed
 * try recorded as `verification.owner_link_retried`. A failure never stops
 * the check: the company's record shows it, and the officer can try again.
 */
export async function linkProviderOwners(ctx: Ctx, party: Pick<PartyRow, 'id' | 'kind'>, reference: string, options: OwnerLinkOptions = {}): Promise<{ linked: number; failed: number }> {
  const wait = options.wait ?? sleep
  const identity = ctx.gateways.identity
  const linkOwner = identity.linkOwner
  if (linkOwner === undefined) return { linked: 0, failed: 0 }
  const pairs = await ownerPairs(ctx, party, reference)
  let linked = 0
  let failed = 0
  for (const pair of pairs) {
    const about: OwnerLinkAbout = { ownerPartyId: pair.owner, partyLinkId: pair.link.id, provider: identity.provider }
    let attempt = 0
    for (;;) {
      attempt += 1
      try {
        /* Already a beneficiary at the provider: recorded as linked, never sent again. */
        const known = identity.linkedOwners === undefined ? [] : await identity.linkedOwners.call(identity, pair.companyReference)
        if (known.includes(pair.ownerReference)) {
          /* Recorded once: asking again for a link the record already holds writes nothing more. */
          await recordOwnerLinkOnce(ctx, pair.company, about, 'Owner already linked to the company at the identity provider')
          linked += 1
          break
        }
        await linkOwner.call(identity, {
          companyReference: pair.companyReference,
          ownerReference: pair.ownerReference,
          role: pair.link.role,
          ownershipPercent: pair.link.ownershipPercent,
          controlBasis: pair.link.controlBasis,
        })
        await recordOwnerLinkOnce(ctx, pair.company, about, attempt === 1 ? 'Owner linked to the company at the identity provider' : `Owner linked to the company at the identity provider on try ${attempt}`)
        linked += 1
        break
      } catch (error) {
        const status = error instanceof SumsubApiError ? error.status : null
        if (attempt < OWNER_LINK_ATTEMPTS && ownerLinkRetryable(error)) {
          await emit(ctx, {
            subjectType: 'party',
            subjectId: pair.company,
            kind: 'verification.owner_link_retried',
            summary: `Owner link to the company at the identity provider failed on try ${attempt}, trying again`,
            payload: { ...about, attempt, status },
          })
          await wait(OWNER_LINK_BACKOFF_MS[attempt - 1] ?? OWNER_LINK_BACKOFF_MS[OWNER_LINK_BACKOFF_MS.length - 1] ?? 0)
          continue
        }
        await emit(ctx, {
          subjectType: 'party',
          subjectId: pair.company,
          kind: 'verification.owner_link_failed',
          summary: attempt === 1 ? 'Owner could not be linked to the company at the identity provider' : `Owner could not be linked to the company at the identity provider after ${attempt} tries`,
          payload: { ...about, attempts: attempt, status },
        })
        failed += 1
        break
      }
    }
  }
  return { linked, failed }
}

/**
 * Bring the record into line with links the provider already holds. When
 * the provider made a link and writing its `verification.owner_linked` event
 * failed (the store refused, the process stopped), the company's record
 * showed the link as failed, or not at all, while the provider had it. This
 * reads the provider's beneficiaries for each company with an owner link the
 * record does not hold (linkedOwners, the same read linkProviderOwners makes
 * before every link) and records each one the provider has, once.
 *
 * It never links: an owner the provider does not have is left for the
 * officer's "Try the owner link again". It is idempotent: a recorded link is
 * found by its payload hash (ownerLinkRecorded) and the provider is not even
 * asked about a company whose links are all recorded. A company whose read
 * fails is counted and left for the next run.
 *
 * Only a company whose latest check is at this provider is read: a
 * reference another provider gave (the simulator's) means nothing here.
 *
 * Run by the daily re-screening job and by the officer's "screen again" on
 * the monitoring screen and the desk (robustness pass, 10 December 2026),
 * as whoever runs them, and by the first officer's run (gaps pass). The
 * record is read as the organisation's officer whoever runs it
 * (SystemPort.ownerLinkHashes); with no officer the organisation is skipped,
 * the provider not asked, and the record stays the pending reconcile
 * (question 246). It writes one officer-only event per link
 * (recordOwnerLinkOnce) and no row.
 *
 * Also run for one company (`companyId`) by the Sumsub `companyStructureChanged`
 * webhook, "List of beneficiaries for a company applicant changes"
 * (https://docs.sumsub.com/docs/user-verification-webhooks, read 10 December
 * 2026), with its own summary (sumsub pass).
 */
export interface ReconcileOwnerLinksOptions {
  /** Only this company (the companyStructureChanged webhook). Every company when left out. */
  companyId?: string
  /** The summary of each found link. */
  summary?: string
}

export async function reconcileOwnerLinks(ctx: Ctx, options: ReconcileOwnerLinksOptions = {}): Promise<{ recorded: number; unreadable: number }> {
  const identity = ctx.gateways.identity
  if (identity.linkOwner === undefined || identity.linkedOwners === undefined) return { recorded: 0, unreadable: 0 }
  let recorded = 0
  let unreadable = 0
  const companies = (await ctx.store.parties.list(ctx.orgId)).filter(
    (party) => party.kind === 'company' && party.sumsubApplicantId !== null && (options.companyId === undefined || party.id === options.companyId),
  )
  for (const company of companies) {
    const checks = await ctx.store.verifications.list(ctx.orgId, { partyId: company.id })
    const latest = checks.reduce<(typeof checks)[number] | null>((newest, row) => (newest === null || row.createdAt > newest.createdAt ? row : newest), null)
    if (latest === null || latest.provider !== identity.provider) continue
    const pairs = await ownerPairs(ctx, company, company.sumsubApplicantId ?? '')
    if (pairs.length === 0) continue
    const held = await recordedLinks(ctx, company.id)
    /* No officer to read the record as: deferred, the provider is not even asked (question 246). */
    if (held === null) continue
    const missing = pairs.filter((pair) => !ownerLinkRecorded(held, { ownerPartyId: pair.owner, partyLinkId: pair.link.id, provider: identity.provider }))
    if (missing.length === 0) continue
    let known: string[]
    try {
      known = await identity.linkedOwners.call(identity, company.sumsubApplicantId ?? '')
    } catch (error) {
      unreadable += 1
      console.warn('[owner-links] the provider could not be read for one company:', error instanceof Error ? error.name : 'unknown')
      continue
    }
    for (const pair of missing) {
      if (!known.includes(pair.ownerReference)) continue
      const about: OwnerLinkAbout = { ownerPartyId: pair.owner, partyLinkId: pair.link.id, provider: identity.provider }
      /* Another run may have recorded it since the read above: checked again under the lock. */
      if (await recordOwnerLinkOnce(ctx, company.id, about, options.summary ?? 'Owner link found at the identity provider and recorded')) recorded += 1
    }
  }
  return { recorded, unreadable }
}
