/**
 * The Open Graph card for an inner page, 1200 x 630: the page as a sheet in
 * the file. The wordmark sits above the file; three index tabs stand on the
 * top edge, the page's own tab drawn in ink and named, the two behind it in
 * the sheet edge colour; the sheet runs off the foot of the card and carries
 * the page's display head and its address in mono. White paper, ink lines,
 * nothing else. Drawn by next/og (satori), so every box with more than one
 * child is a flex box, values are literals from tokens.ts, and positions use
 * left and right because the renderer has no logical properties.
 */
import { LOGO_LOCKUP_HEIGHT, LOGO_LOCKUP_MARK, LOGO_LOCKUP_WIDTH, LOGO_LOCKUP_WORD } from '@identlayer/ui/logo-paths'
import type { Card as CardData } from './card'
import { OG_DISPLAY_SLOT, OG_TOKENS as T } from './tokens'

/** The card's own geometry, in px of the 1200 x 630 image. */
export const OG_LAYOUT = {
  margin: 72,
  logoTop: 50,
  logoHeight: 30,
  tabTop: 108,
  tabHeight: 46,
  /** The three tabs, from the inline start of the sheet. The last is the page's own. */
  tabs: [
    { start: 300, width: 196 },
    { start: 520, width: 196 },
    { start: 740, width: 316 },
  ],
  sheetPad: 56,
  line: 1.5,
} as const

const L = OG_LAYOUT

export function OgCard({ card }: { card: CardData }) {
  const logoWidth = (L.logoHeight * LOGO_LOCKUP_WIDTH) / LOGO_LOCKUP_HEIGHT
  const sheetTop = L.tabTop + L.tabHeight
  const own = L.tabs.length - 1
  return (
    <div style={{ width: '100%', height: '100%', display: 'flex', position: 'relative', background: T.canvas, fontFamily: 'Readex Pro' }}>
      <svg width={logoWidth} height={L.logoHeight} viewBox={`0 0 ${LOGO_LOCKUP_WIDTH} ${LOGO_LOCKUP_HEIGHT}`} style={{ position: 'absolute', top: L.logoTop, left: L.margin }}>
        <path fill={T.ink} d={LOGO_LOCKUP_MARK} />
        <path fill={T.ink} d={LOGO_LOCKUP_WORD} />
      </svg>

      {L.tabs.map((tab, index) => {
        const mine = index === own
        return (
          <div
            key={tab.start}
            style={{
              position: 'absolute',
              top: L.tabTop + (mine ? 0 : 8),
              left: L.margin + tab.start,
              width: tab.width,
              height: L.tabHeight + (mine ? L.line : -8),
              display: 'flex',
              alignItems: 'center',
              paddingLeft: 20,
              background: T.canvas,
              border: `${L.line}px solid ${mine ? T.ink : T.sheetEdge}`,
              borderBottomWidth: 0,
              borderTopLeftRadius: T.tabRadius,
              borderTopRightRadius: T.tabRadius,
              fontFamily: 'IBM Plex Mono',
              fontSize: 21,
              whiteSpace: 'nowrap',
              color: T.ink,
            }}
          >
            {mine ? card.tab : ''}
          </div>
        )
      })}

      <div
        style={{
          position: 'absolute',
          top: sheetTop,
          left: L.margin,
          right: L.margin,
          bottom: -L.line * 2,
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          padding: `${L.sheetPad - 8}px ${L.sheetPad}px ${L.sheetPad - 8}px`,
          background: T.canvas,
          border: `${L.line}px solid ${T.ink}`,
        }}
      >
        <div
          style={{
            display: 'flex',
            maxWidth: 944,
            fontSize: card.size,
            fontWeight: OG_DISPLAY_SLOT,
            letterSpacing: `${T.displayTracking}em`,
            lineHeight: 1,
            color: T.ink,
          }}
        >
          {card.head}
        </div>
        <div style={{ display: 'flex', fontFamily: 'IBM Plex Mono', fontSize: 19, color: T.ink2 }}>{card.address}</div>
      </div>

      {/* The top edge of the page's own tab opens into the sheet: a white line covers the sheet's border under it. */}
      <div
        style={{
          position: 'absolute',
          top: sheetTop - L.line / 2,
          left: L.margin + L.tabs[own]!.start + L.line,
          width: L.tabs[own]!.width - L.line * 2,
          height: L.line * 2,
          background: T.canvas,
        }}
      />
    </div>
  )
}
