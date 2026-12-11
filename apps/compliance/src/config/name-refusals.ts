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
 * The words are in src/messages/en/refusals.json, a file of their own
 * (payloads pass review, 11 December 2026): the client forms that import this
 * file carry the whole of the JSON file it imports in their browser chunks, and
 * when these words were keys of common.json, the account, dealer sale and
 * officer forms' chunks carried all of it ("This area is for brokerage teams",
 * "Buyer", the staff shell's words). src/test/client-message-json.test.ts
 * holds every client import graph away from the other message files.
 *
 * Pure and free of server code, so client forms import it.
 */
import refusals from '../messages/en/refusals.json'

export const NAME_REFUSALS: { readonly address: string; readonly word: string } = refusals.nameRefusal

/**
 * The fields held to nameRefusal that are not a name, each with its own words
 * (gaps pass, 10 December 2026): a refused goods description read through the
 * API said "goods: Use a different name". Neutral like NAME_REFUSALS: no
 * refused word is named.
 */
export type RefusedField = 'name' | keyof typeof refusals.fieldRefusal
export const FIELD_REFUSALS: Readonly<Record<RefusedField, { readonly address: string; readonly word: string }>> = { name: NAME_REFUSALS, ...refusals.fieldRefusal }

/** The fields of a use-case's `invalid_input` details ("<field>: <message>") that were refused as names (any field held to nameRefusal). */
export function refusedNameFields(details: readonly string[]): string[] {
  const reasons: readonly string[] = Object.values(FIELD_REFUSALS).flatMap((words) => [words.address, words.word])
  const fields: string[] = []
  for (const detail of details) {
    const colon = detail.indexOf(': ')
    if (colon <= 0) continue
    if (reasons.includes(detail.slice(colon + 2))) fields.push(detail.slice(0, colon))
  }
  return [...new Set(fields)]
}
