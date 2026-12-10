import { SumsubApiError, type PartyRow } from '@identlayer/core'
import { emit, type Ctx } from './_ctx'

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
  const links = await ctx.store.partyLinks.list(ctx.orgId)
  const pairs: Array<{ company: string; companyReference: string; owner: string; ownerReference: string; link: (typeof links)[number] }> = []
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
  let linked = 0
  let failed = 0
  for (const pair of pairs) {
    const about = { ownerPartyId: pair.owner, partyLinkId: pair.link.id, provider: identity.provider }
    let attempt = 0
    for (;;) {
      attempt += 1
      try {
        /* Already a beneficiary at the provider: recorded as linked, never sent again. */
        const known = identity.linkedOwners === undefined ? [] : await identity.linkedOwners.call(identity, pair.companyReference)
        if (known.includes(pair.ownerReference)) {
          await emit(ctx, {
            subjectType: 'party',
            subjectId: pair.company,
            kind: 'verification.owner_linked',
            summary: 'Owner already linked to the company at the identity provider',
            payload: { ...about, beneficiaryId: null, alreadyLinked: true, attempt },
          })
          linked += 1
          break
        }
        const made = await linkOwner.call(identity, {
          companyReference: pair.companyReference,
          ownerReference: pair.ownerReference,
          role: pair.link.role,
          ownershipPercent: pair.link.ownershipPercent,
          controlBasis: pair.link.controlBasis,
        })
        await emit(ctx, {
          subjectType: 'party',
          subjectId: pair.company,
          kind: 'verification.owner_linked',
          summary: attempt === 1 ? 'Owner linked to the company at the identity provider' : `Owner linked to the company at the identity provider on try ${attempt}`,
          payload: { ...about, beneficiaryId: made.beneficiaryId, attempt },
        })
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
