/**
 * The inspection page's one scroll moment as a pure function of progress `p`
 * (DIRECTION.md, sections 7 and 10.4). The check runs along the slips, left
 * to right, and gives each its word; once it has passed the changed slip,
 * the chain comes apart there.
 *
 *   0    to 0.05  nothing checked yet
 *   0.05 to 0.55  one slip after another is checked
 *   0.55 to 0.85  the slips move apart where the chain broke
 */
import { clamp01, easeInOut, ramp } from '../motion/ease'

export type SlipsPhase = 'checking' | 'broken'

export type SlipsFrame = {
  /** How many slips, from the first, carry their word. */
  checked: number
  /** 0 closed to 1 fully apart. */
  open: number
  phase: SlipsPhase
}

const CHECK_START = 0.05
const CHECK_SPAN = 0.5
const OPEN_START = 0.55
const OPEN_SPAN = 0.3

/** `count` slips; `broken` is the index of the first slip that does not match. */
export function slipsAt(p: number, count: number, broken: number): SlipsFrame {
  const checked = Math.min(count, Math.floor(clamp01((p - CHECK_START) / CHECK_SPAN) * count + 1e-9))
  const passed = checked > broken
  return {
    checked,
    open: passed ? ramp(p, OPEN_START, OPEN_SPAN, easeInOut) : 0,
    phase: passed ? 'broken' : 'checking',
  }
}
