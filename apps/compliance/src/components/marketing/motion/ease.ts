/**
 * The site's easing, in script (DIRECTION.md, section 7). Pure: no DOM, no clock.
 * Paper that slides between two resting places uses `easeInOut`; things
 * that grow and settle (a bar filling, a line drawing) use `easeOut`.
 */
export const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x)

/** Ease out cubic. */
export const easeOut = (x: number) => 1 - Math.pow(1 - clamp01(x), 3)

/** Ease in-out cubic, the same curve as the 850 ms paper slide (`--motion-paper`). */
export const easeInOut = (x: number) => {
  const v = clamp01(x)
  return v < 0.5 ? 4 * v * v * v : 1 - Math.pow(-2 * v + 2, 3) / 2
}

/** 0 before `start`, 1 after `start + span`, eased in between. */
export const ramp = (x: number, start: number, span: number, ease: (x: number) => number = easeOut) => ease((x - start) / span)
