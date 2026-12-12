'use server'

/**
 * The link flow's server actions. Each one checks the token again
 * (runLinkAction), runs one use-case for the party on the link, and answers
 * with the flow as it now stands, so the screen never has to ask twice.
 *
 * None of them takes a party id for the holder: the party comes from the
 * link. Nothing is revalidated: the page is not rendered again behind the
 * person, which also keeps each tap to one count against the link's rate
 * limit.
 */
import { runLinkAction } from '@/server/action'
import {
  checkIdentityResult,
  declareOwner,
  declareSourceOfFunds,
  giveLinkConsent,
  identitySdkToken,
  linkFlowView,
  linkReturnUrl,
  recordBeneficiaryClass,
  recordPartyCountry,
  runIdentityCheck,
  submitLinkFlowWithStatus,
  type Ctx,
  type DeclareOwnerInput,
  type DeclareSourceOfFundsInput,
  type GiveLinkConsentInput,
  type RecordBeneficiaryClassInput,
  type RecordPartyCountryInput,
  type RunIdentityCheckInput,
} from '@/server/usecases'

const withView = <T,>(work: (ctx: Ctx) => Promise<T>) => async (ctx: Ctx) => {
  const result = await work(ctx)
  return { result, view: await linkFlowView(ctx) }
}

export async function giveConsentAction(token: string, input: GiveLinkConsentInput) {
  return runLinkAction(token, {}, withView((ctx) => giveLinkConsent(ctx, input)))
}

/**
 * The provider's hosted check sends the person back to this same link when
 * they finish (`redirect.successUrl`), built here from the token the action
 * was called with. Whatever the browser sent as `returnUrl` is replaced.
 */
export async function runIdentityCheckAction(token: string, input: RunIdentityCheckInput) {
  return runLinkAction(token, {}, withView((ctx) => runIdentityCheck(ctx, { ...input, returnUrl: linkReturnUrl(ctx, token) })))
}

/**
 * An access token for the provider's embedded check, and a fresh one when the
 * SDK's runs out (its "token update callback"). The embedded SDK itself is
 * a seam (src/components/link/websdk.ts, open question 148).
 */
export async function identitySdkTokenAction(token: string) {
  return runLinkAction(token, {}, (ctx) => identitySdkToken(ctx))
}

export async function checkIdentityResultAction(token: string) {
  return runLinkAction(token, {}, withView((ctx) => checkIdentityResult(ctx)))
}

export async function declareOwnerAction(token: string, input: DeclareOwnerInput) {
  return runLinkAction(token, {}, withView((ctx) => declareOwner(ctx, input)))
}

/** A trust's beneficiaries described as a group (trusts pass). */
export async function recordBeneficiaryClassAction(token: string, input: RecordBeneficiaryClassInput) {
  return runLinkAction(token, {}, withView((ctx) => recordBeneficiaryClass(ctx, input)))
}

/** The holder sets or corrects where they live, or their nationality (countries pass). The answer says only that it is saved. */
export async function recordPartyCountryAction(token: string, input: RecordPartyCountryInput) {
  return runLinkAction(token, {}, withView(async (ctx) => {
    const done = await recordPartyCountry(ctx, input)
    return { changed: done.changed }
  }))
}

export async function declareSourceOfFundsAction(token: string, input: DeclareSourceOfFundsInput) {
  return runLinkAction(token, {}, withView((ctx) => declareSourceOfFunds(ctx, input)))
}

/** Sending closes the link, so there is no flow left to return. */
export async function submitLinkFlowAction(token: string) {
  /* The status page the person sees next: their own progress only (linkStatus.ts), read after the send in the same request. A failed read leaves the send a success. */
  return runLinkAction(token, {}, (ctx) => submitLinkFlowWithStatus(ctx))
}
