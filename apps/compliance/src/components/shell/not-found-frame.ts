import { mfaSatisfied, pathAfterSignIn, type SessionUser } from '../../server/access'

/**
 * Where the signed-in 404's one action leads, and whether its frame may name
 * the person and their organisation. A person whose role needs a second factor
 * and who has not given it yet is sent to the second factor (pathAfterSignIn),
 * and the frame names nobody, as the "Enter your code" page does: nothing read
 * from the organisation is shown before the second factor.
 */
export function notFoundFrameFor(user: SessionUser): { home: string; showPerson: boolean } {
  return { home: pathAfterSignIn(user), showPerson: mfaSatisfied(user) }
}
