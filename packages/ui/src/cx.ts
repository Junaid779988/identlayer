import { clsx, type ClassValue } from 'clsx'

/** Joins class names. Thin wrapper so every component imports one helper. */
export function cx(...values: ClassValue[]): string {
  return clsx(values)
}

/**
 * Focus ring from brief 6.11: 2px cobalt-500 with a 2px offset.
 * The style is set explicitly. Pairing Tailwind's outline-none with
 * focus-visible:outline-2 leaves the outline style at none, so no ring shows.
 */
export const focusRing =
  'focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-cobalt-500'

/** Touch targets reach 44px on coarse pointers (brief 6.11). */
export const touchTarget = '[@media(pointer:coarse)]:min-h-11'

/**
 * For controls that must stay small on screen (a 20px checkbox, a one-line
 * link): on coarse pointers an invisible area 44px tall, centred on the
 * control, takes the touch. Nothing moves and nothing is drawn.
 */
export const hitArea = cx(
  'relative [@media(pointer:coarse)]:after:absolute [@media(pointer:coarse)]:after:-inset-x-3',
  '[@media(pointer:coarse)]:after:top-1/2 [@media(pointer:coarse)]:after:h-11 [@media(pointer:coarse)]:after:-translate-y-1/2',
)

/** The same for a 20px box with a 1px border: 13px on every side makes 44 by 44. */
export const hitAreaBox = 'relative [@media(pointer:coarse)]:after:absolute [@media(pointer:coarse)]:after:-inset-[13px]'

/**
 * For the small buttons (size sm, 32px drawn): an invisible area 44px tall,
 * centred on the button and as wide as it, takes the touch or the click on
 * every pointer (brief 6.11, --site-target). The button keeps its calm 32px
 * look and nothing around it moves. Keep 12px clear above and below it, so
 * the area does not reach over a neighbour.
 */
export const smallHitArea = cx(
  'after:absolute after:inset-x-0 after:top-1/2 after:h-11 after:-translate-y-1/2',
)

/** The same for a 32px square icon button: 44 by 44, centred, whether or not it has a border. */
export const smallHitAreaSquare = 'after:absolute after:start-1/2 after:top-1/2 after:size-11 after:-translate-x-1/2 after:-translate-y-1/2'
