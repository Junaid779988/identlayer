import type { SecondFactorStep } from '../../server/auth/provider'

/**
 * The words of the second-factor gate (NotForYou with `mfa_required`): its
 * line and its link to /auth/second-factor. Only someone whose authenticator
 * app is already set up (the provider's step is `verify`) is asked for a code;
 * everyone else, and anyone whose step cannot be read, is asked to set one up,
 * because that is the step the link opens for them. The keys are in
 * `common.json` under `notForYou`.
 */
export function mfaGateWords(step: SecondFactorStep | null): { body: 'mfaBody' | 'mfaSetUpBody'; action: 'mfaAction' | 'mfaSetUpAction' } {
  return step === 'verify' ? { body: 'mfaBody', action: 'mfaAction' } : { body: 'mfaSetUpBody', action: 'mfaSetUpAction' }
}
