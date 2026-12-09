/**
 * The real identity gateway: a thin wrapper over the signed Sumsub client in
 * @identlayer/core, which implements only endpoints read on docs.sumsub.com.
 *
 * Config, all from the environment:
 *   SUMSUB_APP_TOKEN, SUMSUB_SECRET_KEY   API credentials
 *   SUMSUB_WEBHOOK_SECRET                 used by /api/webhooks/sumsub
 *   SUMSUB_LEVEL_<PARTY KIND>_<TIER>      level names, for example
 *                                         SUMSUB_LEVEL_INDIVIDUAL_STANDARD,
 *                                         SUMSUB_LEVEL_COMPANY_ENHANCED
 *
 * Nothing here has been run against a live Sumsub account (open question 22).
 */
import {
  createSumsubClient,
  hashSumsubResult,
  resolveLevelName,
  type SumsubClient,
  type SumsubLevelConfig,
} from '@identlayer/core'
import { NotConfiguredError, type IdentityGateway, type PartyKind, type RiskTier } from './types'

export const SUMSUB_PROVIDER = 'sumsub'

/**
 * How long a hosted check link lives, in seconds. This is our choice, not a
 * Sumsub rule: long enough to finish on a phone, short enough to go stale.
 */
export const WEBSDK_LINK_TTL_SECONDS = 1800

const PARTY_KINDS: readonly PartyKind[] = ['individual', 'company', 'legal_arrangement']
const RISK_TIERS: readonly RiskTier[] = ['standard', 'enhanced']

export function sumsubLevelEnvName(partyKind: PartyKind, riskTier: RiskTier): string {
  return `SUMSUB_LEVEL_${partyKind.toUpperCase()}_${riskTier.toUpperCase()}`
}

/** Level names per party type and risk tier. A level that is not set stays undefined and fails loudly when asked for. */
export function sumsubLevelsFromEnv(env: NodeJS.ProcessEnv = process.env): SumsubLevelConfig {
  const levels: Record<string, Record<string, string | undefined>> = {}
  for (const kind of PARTY_KINDS) {
    const tiers: Record<string, string | undefined> = {}
    for (const tier of RISK_TIERS) tiers[tier] = env[sumsubLevelEnvName(kind, tier)]
    levels[kind] = tiers
  }
  return levels
}

export interface SumsubGatewayOptions {
  env?: NodeJS.ProcessEnv
  /** Injected in tests. Defaults to a client built from the environment on first use. */
  client?: SumsubClient
}

export function createSumsubIdentityGateway(options: SumsubGatewayOptions = {}): IdentityGateway {
  const env = options.env ?? process.env
  let client = options.client
  const sumsub = (): SumsubClient => {
    if (client !== undefined) return client
    const appToken = env['SUMSUB_APP_TOKEN']
    const secretKey = env['SUMSUB_SECRET_KEY']
    if (!appToken || !secretKey) throw new NotConfiguredError('Sumsub (SUMSUB_APP_TOKEN and SUMSUB_SECRET_KEY)')
    client = createSumsubClient({ appToken, secretKey, fetch: (url, init) => fetch(url, init) })
    return client
  }

  return {
    provider: SUMSUB_PROVIDER,
    simulated: false,
    async startCheck(input) {
      const levelName = resolveLevelName(sumsubLevelsFromEnv(env), input.partyKind, input.riskTier)
      let reference = input.existingReference ?? null
      if (reference === null) {
        const applicant = await sumsub().createApplicant({
          levelName,
          externalUserId: input.partyId,
          /* Sumsub knows `individual` and `company`. For an arrangement the type is left to the level. */
          ...(input.partyKind === 'legal_arrangement' ? {} : { type: input.partyKind }),
          lang: input.lang,
        })
        reference = applicant.id
      }
      const link = await sumsub().generateWebSdkLink({
        levelName,
        ttlInSecs: WEBSDK_LINK_TTL_SECONDS,
        userId: input.partyId,
        lang: input.lang,
      })
      return { provider: SUMSUB_PROVIDER, providerReference: reference, level: levelName, hostedUrl: link.url, label: null }
    },
    async fetchResult(input) {
      const status = await sumsub().getApplicantReviewStatus(input.providerReference)
      const completed = status.reviewStatus === 'completed'
      const answer = status.reviewResult?.reviewAnswer
      const rejectType = status.reviewResult?.reviewRejectType
      return {
        status: completed ? 'completed' : 'pending',
        /* "reviewAnswer affects the applicant only when reviewStatus: completed." */
        reviewAnswer: completed && (answer === 'GREEN' || answer === 'RED') ? answer : null,
        rejectLabels: completed ? (status.reviewResult?.rejectLabels ?? []) : [],
        /* `reviewRejectType` is one of the documented reviewResult attributes. Anything other than its two values is kept as "not said". */
        rejectType: completed && answer === 'RED' && (rejectType === 'RETRY' || rejectType === 'FINAL') ? rejectType : null,
        resultHash: hashSumsubResult(status),
        label: null,
      }
    },
    async screen() {
      /*
       * Seam. The Sumsub endpoint that returns screening hits has not been
       * read, so it is not implemented (docs/OPEN_QUESTIONS.md item 22c).
       * Until it is, the provider's screening cannot be recorded here, and a
       * party's checks stay incomplete instead of being assumed clear.
       */
      return {
        status: 'not_available',
        provider: SUMSUB_PROVIDER,
        reason: 'The Sumsub screening result endpoint has not been read yet, so provider screening is not recorded.',
      }
    },
  }
}
