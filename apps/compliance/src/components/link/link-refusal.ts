/**
 * The words a link holder sees for a refused action, by its code (and, where
 * a use case names one, its reason). Pure, so it is tested without React.
 * A link that has closed is the one case where trying again cannot help.
 */
export interface LinkRefusalWords {
  notFound: string
  blocked: string
  rateLimited: string
  generic: string
}

export function linkRefusalText(
  result: { code: string; details: string[]; message?: string; reason?: string },
  words: LinkRefusalWords,
  overrides: Partial<Record<string, string>> = {},
): { text: string; reload: boolean } {
  const override = overrides[result.code]
  if (override !== undefined) return { text: override, reload: false }
  /* The provider could not be asked to start the identity check (startVerification): its message is written for the holder. */
  if (result.reason === 'identity_not_started' && result.message !== undefined) return { text: result.message, reload: false }
  if (result.code === 'not_found' || result.code === 'not_permitted') return { text: words.notFound, reload: true }
  if (result.code === 'blocked') return { text: result.details.length > 0 ? words.blocked : words.rateLimited, reload: false }
  return { text: words.generic, reload: false }
}
