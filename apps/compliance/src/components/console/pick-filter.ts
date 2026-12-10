/**
 * The search in a long list of choices (the M13 red flag picker). Pure, so
 * it is tested without a browser. A choice matches when every word typed is
 * found in its label or its group, ignoring case and accents. The chosen
 * option stays in the list whatever is typed, so a choice is never hidden.
 */
export interface PickOption {
  value: string
  label: string
  /** The heading the option sits under, searched too. */
  group?: string
}

function fold(text: string): string {
  return text.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase()
}

export function searchWords(query: string): string[] {
  return fold(query)
    .split(/[^a-z0-9]+/)
    .filter((word) => word.length > 0)
}

export function filterOptions<T extends PickOption>(options: readonly T[], query: string, chosen = ''): T[] {
  const words = searchWords(query)
  if (words.length === 0) return [...options]
  return options.filter((option) => {
    if (option.value === chosen) return true
    const text = fold(`${option.group ?? ''} ${option.label}`)
    return words.every((word) => text.includes(word))
  })
}
