/**
 * Brief 6.6: "Cards are never nested more than one level deep." A card may
 * hold cards; a card inside a card may not hold another (sector pass).
 *
 * A card is an element the card components mark (`data-card`, packages/ui
 * cards.tsx) or one drawn by hand with a card radius (`rounded-index`,
 * `rounded-summary`, `rounded-row`, `rounded-evidence`, the radius tokens of
 * brief 6.6's table). Floating layers are not cards here: they float over the
 * page, not inside it.
 *
 * This reads static markup (react-dom/server's renderToStaticMarkup), which
 * is well formed, so a small tag reader is enough. e2e/card-nesting.spec.ts
 * runs the same rule on the DOM of key screens.
 */
export const CARD_RADII = ['rounded-index', 'rounded-summary', 'rounded-row', 'rounded-evidence'] as const

const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr'])

/** True when a tag's attributes mark a card. */
export function isCardTag(attributes: string): boolean {
  if (/\sdata-card="/.test(` ${attributes}`)) return true
  const classes = /\bclass="([^"]*)"/.exec(attributes)?.[1]?.split(/\s+/) ?? []
  return classes.some((name) => (CARD_RADII as readonly string[]).includes(name))
}

/** The deepest chain of cards in the markup: 0 for none, 1 for cards side by side, 2 for a card in a card. */
export function maxCardDepth(html: string): number {
  const stack: boolean[] = []
  let depth = 0
  let max = 0
  const tags = /<(\/?)([a-zA-Z][\w:-]*)([^>]*?)(\/?)>/g
  for (let match = tags.exec(html); match !== null; match = tags.exec(html)) {
    const [, closing, rawName, attributes = '', selfClosing] = match
    const name = (rawName ?? '').toLowerCase()
    if (closing === '/') {
      const card = stack.pop()
      if (card === true) depth -= 1
      continue
    }
    const card = isCardTag(attributes)
    if (card) max = Math.max(max, depth + 1)
    if (selfClosing === '/' || VOID.has(name)) continue
    stack.push(card)
    if (card) depth += 1
  }
  return max
}

/** The most cards one card chain may hold: a card and the cards inside it. */
export const MAX_CARD_DEPTH = 2
