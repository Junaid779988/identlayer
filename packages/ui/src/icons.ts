/**
 * Icon sizes and stroke (brief 6.9: "Lucide at 1.75px stroke, 20px in UI and
 * 24px in empty states"). The values live in `tokens.css` (`--icon-stroke`,
 * `--icon-size-ui`, `--icon-size-empty`, `--icon-size-inline`); these are the
 * same numbers for Lucide's `size` and `strokeWidth` props, which take numbers,
 * not CSS variables. The app's `src/test/icons.test.ts` holds the two equal.
 *
 * - `ui` (20): every icon in the product, the default.
 * - `empty` (24): an icon that stands in for an empty area (brief 6.9), such as
 *   the upload tile before a file is chosen.
 * - `inline` (16): the one exception, only beside dense text where 20 would
 *   outgrow the line: a tag, a status chip or pill of size `sm`, a small button,
 *   a table header, a checklist line, a checkbox. Name it at the call site with
 *   `ICON_SIZE.inline`, so each use is a choice that can be found.
 *
 * The app's `src/test/icons.test.ts` fails on any other size or stroke.
 */
export const ICON_SIZE = { ui: 20, empty: 24, inline: 16 } as const

/** Lucide's default is 2; every icon passes this instead. */
export const ICON_STROKE = 1.75
