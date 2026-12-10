/**
 * The words the use cases answer with: form field messages (Zod), and the
 * plain English fallbacks of the errors they throw. They live in
 * src/messages/en/usecases.json, like every other string the app shows
 * (CLAUDE.md rule 8, lists pass, 10 December 2026). A use case runs for a
 * screen, a server action and the public API alike, outside next-intl, so it
 * reads the file directly and fills `{name}` placeholders with `fill`;
 * numbers go through format.ts, so digits come out as everywhere else.
 *
 * Not here, by design: the engine's and the sector packs' own text (blocker
 * reasons, risk reasons, trigger and report names), which a use case passes
 * on as the pack wrote it, each sentence beside its source (brief 9 and 13),
 * and event summaries, which are written once into the evidence.
 *
 * src/server/usecases/copy-literals.test.ts fails when a use case passes a
 * new sentence to Zod or to UseCaseError as a literal.
 */
import usecases from '../../messages/en/usecases.json'
import { formatNumber } from '../../i18n/format'

export const WORDS = usecases

/** `template` with each `{name}` replaced; a number is formatted (format.ts). A placeholder with no value is left as it is. */
export function fill(template: string, values: Readonly<Record<string, string | number>>): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) => {
    const value = values[key]
    return value === undefined ? match : typeof value === 'number' ? formatNumber(value) : value
  })
}
