import { ICON_SIZE, ICON_STROKE } from '@identlayer/ui'

/**
 * A rating as three rising bars: low fills the first, medium two, high all
 * three. The bars that are not reached are drawn as outlines, so every level
 * keeps the same shape and low still reads as a level at 16px. The outlines
 * use the icon stroke (brief 6.9), like every Lucide icon beside them. (Lucide's
 * SignalLow is a dot and one short bar, which reads as a comma at that size.)
 *
 * Always shown beside the rating's words: the icon never carries the level alone.
 */
const BARS = [
  { x: 3, height: 7 },
  { x: 10, height: 12 },
  { x: 17, height: 17 },
] as const
const FILLED = { low: 1, medium: 2, high: 3 } as const

export function LevelIcon({ level, size = ICON_SIZE.inline, className }: { level: 'low' | 'medium' | 'high'; size?: number; className?: string }) {
  const filled = FILLED[level]
  return (
    <svg
      aria-hidden
      focusable="false"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      className={className}
      data-level-icon={level}
    >
      {BARS.map((bar, index) => {
        const on = index < filled
        /* An outline is inset by half its stroke so a filled bar and an empty bar have the same outer size. */
        return on ? (
          <rect key={bar.x} x={bar.x} y={21 - bar.height} width={4} height={bar.height} rx={1} fill="currentColor" />
        ) : (
          <rect
            key={bar.x}
            x={bar.x + 0.875}
            y={21 - bar.height + 0.875}
            width={2.25}
            height={bar.height - 1.75}
            rx={0.5}
            fill="none"
            stroke="currentColor"
            strokeWidth={ICON_STROKE}
          />
        )
      })}
    </svg>
  )
}
