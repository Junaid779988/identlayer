import { z } from 'zod'
import { ProviderInputRefusedError } from '../gateways/types'
import { companyDetailsMissingForLink, companyDetailsMissingForStaff, companyDetailsSurface } from '../company-details-place'
import { emit, packFor, parse, partyFor, requireWriter, UseCaseError, type Ctx } from './_ctx'
import { linkProviderOwners } from './_providerOwners'

/**
 * What the party's record says when the provider could not be asked to start
 * a check (ProviderInputRefusedError), by the gateway's reason. Today only a
 * company is refused, for the two fields Sumsub requires in
 * `fixedInfo.companyInfo` (identity-sumsub.ts, core sumsubCompanyInfo).
 */
const NOT_STARTED_SUMMARY: Readonly<Record<string, string>> = {
  no_name: 'Identity check not started: the company has no name on record to send to the identity provider',
  no_country: 'Identity check not started: the company has no country on record to send to the identity provider',
  unknown_country: 'Identity check not started: the company\'s country on record is not an ISO 3166-1 country code the identity provider accepts',
}

/**
 * The refusal when the provider could not be asked to start a check. Its
 * `reason` (a code word, action-result.ts) lets each screen word it: the
 * link page shows the message, the provider staff's "Run checks" form its
 * own line. It carries no details, which forms list as blockers.
 */
export class IdentityNotStartedError extends UseCaseError {
  readonly reason = 'identity_not_started' as const
  constructor(message: string) {
    super('blocked', message)
  }
}

export const startVerificationInput = z.object({
  partyId: z.string().min(1),
  lang: z.enum(['en']).default('en'),
  /**
   * The party's own link, where the provider's hosted check sends the person
   * back (`redirect.successUrl`). Set by the link page's action from the
   * token it was opened with, never by the person (startCheck, open question 146).
   */
  returnUrl: z.string().max(1024).optional(),
})
export type StartVerificationInput = z.input<typeof startVerificationInput>

/**
 * Start the identity check for a party with the identity gateway. The level
 * depends on the party type and on whether the party is rated high. The
 * outcome is never set here: applyVerificationResult fetches it.
 */
export async function startVerification(ctx: Ctx, input: StartVerificationInput) {
  if (ctx.caller.kind === 'user') requireWriter(ctx)
  const data = parse(startVerificationInput, input)
  const party = await partyFor(ctx, data.partyId)
  /* Only an address on our own link pages is ever sent to the provider. */
  const returnUrl = data.returnUrl !== undefined && data.returnUrl.startsWith(`${ctx.baseUrl}/l/`) ? data.returnUrl : null
  let started
  try {
    started = await ctx.gateways.identity.startCheck({
      partyId: party.id,
      partyKind: party.kind,
      riskTier: party.riskRating === 'high' ? 'enhanced' : 'standard',
      lang: data.lang,
      existingReference: party.sumsubApplicantId,
      returnUrl,
      displayName: party.displayName,
      residenceCountry: party.residenceCountry,
    })
  } catch (error) {
    if (!(error instanceof ProviderInputRefusedError)) throw error
    /*
     * Nothing was sent to the provider and no check row is written. The
     * reason goes on the party's record, where the officer reads it (the
     * "Identity provider" section lists it), and the caller is told the check
     * cannot start. It names no screening or report, so it is not
     * officer-only.
     */
    await emit(ctx, {
      subjectType: 'party',
      subjectId: party.id,
      kind: 'verification.not_started',
      summary: NOT_STARTED_SUMMARY[error.reason] ?? 'Identity check not started: the identity provider cannot be sent what the record holds',
      payload: { reason: error.reason, partyKind: party.kind, residenceCountry: party.residenceCountry },
    })
    /* The words name the screen where the country is corrected on the reader's surface (company-details-place.ts). */
    const surface = companyDetailsSurface({ callerOrgType: ctx.caller.kind === 'user' ? ctx.caller.orgType : null, packId: (await packFor(ctx)).id })
    throw new IdentityNotStartedError(ctx.caller.kind === 'link' ? companyDetailsMissingForLink() : companyDetailsMissingForStaff(surface))
  }
  /*
   * The check row and the provider's reference are the server's to write (SystemPort.recordVerificationStart).
   * They and their event are one write: no check row stands that the party's record does not show.
   */
  const verification = await ctx.system.atomically(async () => {
    const written = await ctx.system.recordVerificationStart(ctx.orgId, {
      partyId: party.id,
      provider: started.provider,
      providerReference: started.providerReference,
      level: started.level,
    })
    await emit(ctx, {
      subjectType: 'party',
      subjectId: party.id,
      kind: 'verification.started',
      summary: started.label !== null ? `Identity check started (${started.label})` : 'Identity check started',
      payload: { verificationId: written.id, provider: started.provider, level: started.level },
    })
    return written
  })
  /* A new applicant at the provider: link it to its company, or its owners to it (company with owners, M3). */
  if (party.sumsubApplicantId === null) await linkProviderOwners(ctx, party, started.providerReference)
  return { verificationId: verification.id, hostedUrl: started.hostedUrl, label: started.label }
}
