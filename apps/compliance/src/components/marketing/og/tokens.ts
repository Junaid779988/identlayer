/**
 * The design values the Open Graph cards need, as literals: the image
 * renderer (next/og) cannot read CSS custom properties. Each one is a copy of
 * a token in packages/ui/tokens.css, and og.test.ts fails if they drift.
 */
export const OG_TOKENS = {
  canvas: '#ffffff',
  ink: '#15203a',
  ink2: '#56607a',
  sheetEdge: '#d5d9e2',
  /** --radius-sheet-tab */
  tabRadius: 8,
  /** --weight-display-section: the static instance cut into fonts/readex-pro-270.ttf from the variable font. */
  displayWeight: 270,
  /** --tracking-display-section, in em */
  displayTracking: -0.04,
} as const

/** Which token each value copies, for the drift test. */
export const OG_TOKEN_SOURCE: Record<keyof typeof OG_TOKENS, string> = {
  canvas: '--canvas',
  ink: '--ink',
  ink2: '--ink-2',
  sheetEdge: '--sheet-edge',
  tabRadius: '--radius-sheet-tab',
  displayWeight: '--weight-display-section',
  displayTracking: '--tracking-display-section',
}

/** next/og takes font weights in hundreds only, so the 270 cut is registered, and asked for, as 300. */
export const OG_DISPLAY_SLOT = 300
