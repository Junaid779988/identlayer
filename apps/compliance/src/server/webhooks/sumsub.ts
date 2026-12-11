/**
 * What the Sumsub webhook route does, without Next, so it can be tested.
 *
 * A webhook is only a prompt. The signature proves the sender, the body names
 * the applicant, and the result is then fetched from the provider's API by
 * applyVerificationResult. Nothing in the body is stored or trusted beyond
 * the applicant id, its `type` and its `reviewMode`.
 *
 * Two kinds of webhook also read the provider's screening again
 * (refreshProviderScreening): `applicantReviewed`, because Sumsub's AML
 * screening runs inside its review; and ongoing monitoring (`reviewMode`
 * `ongoingAml`, or `applicantOnHold`, which Sumsub sends on an "AML ongoing
 * recheck"; https://docs.sumsub.com/docs/user-verification-webhooks, read
 * 10 December 2026). A new or changed candidate becomes an officer-only
 * monitoring alert. The answer to Sumsub is the same either way.
 *
 * `companyStructureChanged` is sent when the "List of beneficiaries for a
 * company applicant changes": an operator adds or removes one, an API call
 * links or removes one, the applicant does in the WebSDK, or a beneficiary's
 * cleanup unlinks it, "once for each affected company"; it "applies only to
 * company applicants", and "Each beneficiary change triggers the webhook
 * once" (https://docs.sumsub.com/docs/user-verification-webhooks, overview
 * table and the companyStructureChanged payload example, read 10 December
 * 2026). Its payload carries no beneficiaries (the example's fields are those
 * of every user verification webhook), so the company's
 * `info.companyInfo.beneficiaries` is read again from the API through the
 * owner-link reconcile for that one company (reconcileOwnerLinks): a link
 * Sumsub holds that the record does not is recorded once, as an officer-only
 * event, and a replay finds it recorded and writes nothing. It does not run
 * applyVerificationResult: the review is not what changed. A beneficiary
 * removed at Sumsub is not recorded (open question 203). The docs' example
 * gives `applicantType` "individual" for this company-only webhook, so the
 * party's kind is taken from our record, not from the body.
 *
 * Status codes follow the "Timing" section of
 * https://docs.sumsub.com/docs/webhook-manager as quoted in core's sumsub.ts:
 * 401, 403 and 404 are treated as permanent and not retried, every other
 * non-2xx is retried. So a failure of our own is always 503, and only a
 * request that is not from Sumsub gets 401.
 */
import { receiveSumsubWebhook, sumsubWebhookPurpose, type WebhookHeaders, type WebhookSeenStore } from '@identlayer/core'
import type { SystemPort } from '../system'
import { applyVerificationResult, refreshProviderScreening, type Ctx } from '../usecases'
import { reconcileOwnerLinks } from '../usecases/_providerOwners'

export const SUMSUB_WEBHOOK_ACTOR = 'webhook:sumsub'

export interface SumsubWebhookDeps {
  /** The secret set on the webhook in the Sumsub dashboard. Undefined or empty means not configured. */
  secretKey: string | undefined
  seenStore: WebhookSeenStore
  system: Pick<SystemPort, 'findVerification'>
  /** A system context inside one organisation. */
  contextFor(orgId: string): Promise<Ctx>
  /** True in production, where test and sandbox webhooks must not change records. */
  refuseTestEvents: boolean
  /**
   * The switch for an acceptance run against the Sumsub sandbox on a
   * production build (sumsubSandboxOnly). When on, the deployment takes
   * sandbox webhooks (`sandboxMode: true`) and ignores every other one, so it
   * can never mix sandbox answers with live ones. Dashboard test webhooks
   * (`testMode: true`) stay refused in production either way.
   */
  sandboxOnly?: boolean
  /**
   * Accept HMAC_SHA1_HEX digests. Off unless SUMSUB_WEBHOOK_ALLOW_LEGACY_SHA1
   * is `true`: the docs call SHA-1 "legacy, deprecated", and say a webhook
   * made before SHA-256 became the default may still sign with it "on the
   * wire" until it is edited to SHA-256 or SHA-512
   * (https://docs.sumsub.com/docs/webhook-manager, "Verify webhook sender",
   * read 10 December 2026). The better fix is to edit the webhook.
   */
  allowLegacySha1?: boolean
  /**
   * Whether the organisation has an officer for `companyStructureChanged`:
   * its officer, its deputy or a named desk officer who holds an officer role
   * at the desk (jobs/run.ts, officersOf, the set SystemPort.ownerLinkHashes
   * reads as). The record is read and written through the system port as that
   * officer (recordOwnerLinkOnce), never as the owner. Undefined, or false:
   * the webhook records nothing now and answers `deferred_no_officer`; the
   * run when the first officer is named, the daily job's owner link
   * reconcile, or an officer's "Screen again", records the link once there is
   * an officer (see handleSumsubWebhook). Writer pass, 11 December 2026:
   * replaces `ownerLinkReader`, whose caller and store nothing read any more.
   */
  officerExists?: (orgId: string) => Promise<boolean>
}

/** The webhook type, as written in the overview table and payload example of https://docs.sumsub.com/docs/user-verification-webhooks. */
export const SUMSUB_COMPANY_STRUCTURE_CHANGED = 'companyStructureChanged'

/** The summary of an owner link found after the webhook. No names, no numbers. */
export const COMPANY_STRUCTURE_LINK_SUMMARY = "Owner link found at the identity provider after it reported a change to the company's owners"

export type SumsubWebhookAnswer = { status: 200 | 400 | 401 | 503; body: { received: boolean; outcome: string } }

export async function handleSumsubWebhook(input: { rawBody: string; headers: WebhookHeaders }, deps: SumsubWebhookDeps): Promise<SumsubWebhookAnswer> {
  if (deps.secretKey === undefined || deps.secretKey.length === 0) return { status: 503, body: { received: false, outcome: 'not_configured' } }
  const outcome = await receiveSumsubWebhook({ rawBody: input.rawBody, headers: input.headers, secretKey: deps.secretKey, seenStore: deps.seenStore, allowLegacySha1: deps.allowLegacySha1 === true })
  if (outcome.status === 'rejected') {
    return { status: outcome.reason === 'invalid_payload' ? 400 : 401, body: { received: false, outcome: 'rejected' } }
  }
  if (outcome.status === 'duplicate') return { status: 200, body: { received: true, outcome: 'duplicate' } }

  const { payload, dedupeKey } = outcome
  try {
    if (deps.sandboxOnly === true) {
      /* A sandbox acceptance deployment: only sandbox answers move its records. */
      if (payload.sandboxMode !== true) return { status: 200, body: { received: true, outcome: 'ignored_live_event' } }
      if (deps.refuseTestEvents && payload.testMode === true) return { status: 200, body: { received: true, outcome: 'ignored_test_event' } }
    } else if (deps.refuseTestEvents && (payload.testMode === true || payload.sandboxMode === true)) {
      return { status: 200, body: { received: true, outcome: 'ignored_test_event' } }
    }
    if (payload.applicantId === undefined) return { status: 200, body: { received: true, outcome: 'ignored_no_applicant' } }
    const found = await deps.system.findVerification(payload.applicantId)
    /* Not one of ours, or not stored yet. Give the key back and ask for a retry: the next delivery may find it. */
    if (found === null) {
      await deps.seenStore.forget?.(dedupeKey)
      return { status: 503, body: { received: false, outcome: 'unknown_applicant' } }
    }
    const ctx = await deps.contextFor(found.orgId)
    if (payload.type === SUMSUB_COMPANY_STRUCTURE_CHANGED) {
      const officer = deps.officerExists === undefined ? false : await deps.officerExists(found.orgId)
      /*
       * No officer to read the record as (webhook pass, critic finding 1). The change is not
       * dropped: what this webhook would record is a function of the record and of Sumsub, both
       * durable, so the record itself is the pending reconcile. Every company link with a check at
       * Sumsub and no `verification.owner_linked` hash on the record is exactly what
       * reconcileOwnerLinks looks for, and it runs for every company the moment the organisation's
       * first officer is named (onboarding or a named desk officer; jobs/run.ts,
       * reconcileOwnerLinksForFirstOfficer; gaps pass), in the daily re-screening job (jobs/run.ts,
       * rescreenJob) and on any officer's "Screen again" (monitoringForOfficer.ts, deskConsole.ts). Nothing new is stored: no row, no
       * event, so evidence stays append-only and a later run, or a replay of this delivery, records
       * each link once (payload hash, under the organisation's lock).
       *
       * Every owner link is written officer-only, whoever finds it (recordOwnerLinkOnce; owner links
       * pass), each path with its own summary, and the record is read as the officer only
       * (SystemPort.ownerLinkHashes), never the owner. Neither the first officer's run nor the daily job runs for an
       * organisation the platform holds: every write to it is refused, events included
       * (account-store.ts, rule 2; question 246), so the link waits for its reinstatement.
       *
       * Not 503 and forget: Sumsub resends a failed delivery five times, 1 minute, 5 minutes,
       * 1 hour, 5 hours and 18 hours apart, then gives up ("When a webhook delivery fails, we
       * attempt to resend it five times", https://docs.sumsub.com/docs/webhook-manager, "Timing",
       * read 10 December 2026). An
       * organisation without an officer for a day would lose the change the same way, after a day
       * of failures on Sumsub's dashboard, and the retries could do nothing the daily job does not.
       */
      if (!officer) return { status: 200, body: { received: true, outcome: 'deferred_no_officer' } }
      const links = await reconcileOwnerLinks(ctx, { companyId: found.verification.partyId, summary: COMPANY_STRUCTURE_LINK_SUMMARY })
      /* Sumsub could not be read: give the key back and ask for a retry. */
      if (links.unreadable > 0) {
        await deps.seenStore.forget?.(dedupeKey)
        return { status: 503, body: { received: false, outcome: 'failed' } }
      }
      return { status: 200, body: { received: true, outcome: 'owners_reconciled' } }
    }
    await applyVerificationResult(ctx, { verificationId: found.verification.id })
    const purpose = sumsubWebhookPurpose(payload)
    if (purpose !== 'other') await refreshProviderScreening(ctx, { partyId: found.verification.partyId, reason: purpose })
    return { status: 200, body: { received: true, outcome: 'applied' } }
  } catch {
    /* Our own failure: forget the delivery so the retry is handled, and never answer 401, 403 or 404. */
    await deps.seenStore.forget?.(dedupeKey)
    return { status: 503, body: { received: false, outcome: 'failed' } }
  }
}

/**
 * The explicit switch for running the M3 acceptance against the Sumsub
 * sandbox on a production build (docs/SUMSUB_SANDBOX.md). A production build
 * in supabase mode refuses sandbox webhooks (`refuseTestEvents`), so the
 * sandbox's answers would never reach the records. Setting
 * `SUMSUB_WEBHOOK_SANDBOX_ONLY=true` turns that round for the whole
 * deployment: it takes sandbox webhooks and ignores live ones. It is safe
 * because it is all or nothing: a deployment either acts on sandbox
 * webhooks or on live ones, never both, and a live deployment with the
 * switch left on stops acting on webhooks rather than acting on test data
 * (its parties can still fetch their result, which always comes from the
 * API the app token reaches; "a Sandbox token works with Sandbox data only",
 * https://docs.sumsub.com/reference/authentication, read 10 December 2026).
 * Any value other than `true` is off.
 */
export function sumsubSandboxOnly(env: NodeJS.ProcessEnv = process.env): boolean {
  return env['SUMSUB_WEBHOOK_SANDBOX_ONLY'] === 'true'
}
