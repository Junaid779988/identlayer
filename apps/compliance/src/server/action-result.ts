/**
 * The one shape every server action returns, and the one place errors are
 * turned into it. Pure, so it is tested without Next.
 */
import { UseCaseError, type UseCaseErrorCode } from './usecases/_ctx'

export type ActionResult<T> =
  | { ok: true; data: T }
  | {
      ok: false
      code: UseCaseErrorCode | 'error'
      message: string
      details: string[]
      /** Which refusal it was, where a use case names one (a share's refusals, shareRefused in usecases/buyerFiles.ts), so a screen can say it in its own words. A code word, never a sentence. */
      reason?: string
    }

/**
 * Run `work` and return its value as a result. A UseCaseError keeps its code,
 * message and details, which are written to be shown. Anything else becomes a
 * plain `error` with no detail, so a stack trace or a record never reaches
 * the browser. `onUnexpected` is for logging on the server.
 */
export async function toActionResult<T>(work: () => Promise<T>, onUnexpected?: (error: unknown) => void): Promise<ActionResult<T>> {
  try {
    return { ok: true, data: await work() }
  } catch (error) {
    /* Next signals redirect() and notFound() by throwing. They must pass through. */
    if (typeof error === 'object' && error !== null && 'digest' in error && typeof error.digest === 'string' && error.digest.startsWith('NEXT_')) throw error
    if (error instanceof UseCaseError) {
      const reason = 'reason' in error && typeof error.reason === 'string' ? error.reason : undefined
      return { ok: false, code: error.code, message: error.message, details: [...error.details], ...(reason !== undefined ? { reason } : {}) }
    }
    onUnexpected?.(error)
    return { ok: false, code: 'error', message: 'Something went wrong on our side. Try again.', details: [] }
  }
}
