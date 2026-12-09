/**
 * When one ScrollSequence drives several graphics, each graphic's variables
 * are written under a prefix (graphics/timelines-pages.ts, `prefixInto`).
 * `slotStyle` maps them back for the graphic inside the slot, with the
 * finished value as the fallback, so the slot shows the finished picture when
 * no script has run.
 */
import type { CSSProperties } from 'react'
import { fmt, type Vars } from '../motion/ease'

export function slotStyle(prefix: string, finished: Vars): CSSProperties {
  const style: Record<string, string> = {}
  for (const key in finished) style[key] = `var(--${prefix}-${key.slice(2)}, ${fmt(finished[key] ?? 0)})`
  return style as CSSProperties
}
