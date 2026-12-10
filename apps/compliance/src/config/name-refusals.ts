/**
 * The plain words a refused name is answered with, and how a form tells a
 * refused name from any other field problem (words pass, 10 December 2026).
 *
 * A name is refused by core nameRefusal where it is saved (src/server/
 * usecases/_names.ts). The refusal reaches whoever typed the name: an owner
 * at sign-up or onboarding, the platform team, a dealer's sales staff, a
 * provider's staff, an agent, and an API client. Agents, sales staff and API
 * clients must never be told which words are refused (CLAUDE.md rule 3), so
 * neither message names one: the word reason says only that the name holds a
 * word names cannot carry. The screens show their own words for it (each
 * form's `name_refused`), and the API passes this detail as it is.
 *
 * The words are in src/messages/en/common.json (`nameRefusal`), the shared
 * words already sent to the browser (CLAUDE.md rule 8, lists pass).
 *
 * Pure and free of server code, so client forms import it.
 */
import common from '../messages/en/common.json'

export const NAME_REFUSALS: { readonly address: string; readonly word: string } = common.nameRefusal

/** The fields of a use-case's `invalid_input` details ("<field>: <message>") that were refused as names. */
export function refusedNameFields(details: readonly string[]): string[] {
  const reasons: readonly string[] = Object.values(NAME_REFUSALS)
  const fields: string[] = []
  for (const detail of details) {
    const colon = detail.indexOf(': ')
    if (colon <= 0) continue
    if (reasons.includes(detail.slice(colon + 2))) fields.push(detail.slice(0, colon))
  }
  return [...new Set(fields)]
}
