/**
 * Copy pass (11 December 2026): the desk queue table's record column
 * (/desk/queue) said "Deal" for every client, the brokerage's word, though a
 * dealer client's item is on a sale and a provider client's on an
 * engagement (stale review: the rows already name each record in its
 * client's sector nouns). The header is now each listed client's own word
 * (sectorNouns `record`), each once, in the order first met: "Deal" for
 * brokerages only, "Sale" for dealers only, "Deal or sale" for a mixed list.
 * `fallback` is the brokerage word, for a list with no client words.
 */
export function recordColumnHeader(records: readonly string[], fallback: string): string {
  const words: string[] = []
  for (const record of records) {
    const word = record.trim()
    if (word !== '' && !words.some((seen) => seen.toLowerCase() === word.toLowerCase())) words.push(word)
  }
  if (words.length === 0) return fallback
  const [first, ...rest] = words
  /* Sentence case: the first word keeps its capital, the others are lower case after it. */
  const tail = rest.map((word) => word.toLowerCase())
  return new Intl.ListFormat('en-GB', { type: 'disjunction' }).format([first ?? fallback, ...tail])
}
