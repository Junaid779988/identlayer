import { latestVerification } from '@identlayer/core'
import { notPermitted, UseCaseError, type Ctx } from './_ctx'
import { partyLinkUrl } from './_links'
import { linkFlowView, requireLinkConsent } from './linkFlowView'

/** The holder's own link, where the provider's hosted check sends them back. For the link page's action, which has the token. */
export function linkReturnUrl(ctx: Pick<Ctx, 'baseUrl'>, token: string): string {
  return partyLinkUrl(ctx.baseUrl, token)
}

/**
 * An access token for the provider's embedded check (the Sumsub WebSDK), for
 * the link holder's browser: "Generate an access token to be passed to the
 * WebSDK during initialization", and get a new one in the SDK's token update
 * callback when it runs out (https://docs.sumsub.com/docs/get-started-with-web-sdk,
 * read 10 December 2026). The token is "limited to one applicant and cannot
 * access other applicants" (https://docs.sumsub.com/reference/generate-access-token).
 *
 * Only for the holder of the party's link, after consent and after the check
 * has been started (so the applicant exists with our party id as its
 * `externalUserId`). Writes nothing: the check row was written when it
 * started. Where the provider has no embedded check (the simulator) the
 * answer is `not_configured`.
 *
 * The embedded SDK itself is not in the app: its package (`@sumsub/websdk`)
 * is not installed, so the link page still opens the hosted check. This is
 * the server half, ready for it (src/components/link/websdk.ts, open
 * question 148).
 */
export async function identitySdkToken(ctx: Ctx): Promise<{ token: string; ttlInSecs: number }> {
  if (ctx.caller.kind !== 'link') throw notPermitted()
  requireLinkConsent(await linkFlowView(ctx))
  const identity = ctx.gateways.identity
  if (identity.sdkAccessToken === undefined) throw new UseCaseError('not_configured', 'The identity check has no embedded form here')
  const party = await ctx.store.parties.get(ctx.orgId, ctx.caller.partyId)
  if (party === null) throw notPermitted()
  const latest = latestVerification(await ctx.store.verifications.list(ctx.orgId, { partyId: party.id }))
  if (party.sumsubApplicantId === null || latest === undefined || latest.status === 'completed') {
    throw new UseCaseError('blocked', 'Start the identity check first', ['identity'])
  }
  return identity.sdkAccessToken.call(identity, { partyId: party.id, partyKind: party.kind, riskTier: party.riskRating === 'high' ? 'enhanced' : 'standard' })
}
