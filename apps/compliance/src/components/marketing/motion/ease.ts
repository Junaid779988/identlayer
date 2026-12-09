/**
 * The marketing site's easing vocabulary, in script. The same three curves as
 * the tokens (`--ease-out`, `--ease-in-out`, linear), so a value computed here
 * and a CSS transition move the same way. Pure: no DOM, no clock.
 */

export type Ease = (x: number) => number

/** A cubic bezier easing, solved by Newton's method. Matches CSS `cubic-bezier(x1, y1, x2, y2)`. */
export function bez(x1: number, y1: number, x2: number, y2: number): Ease {
  const a = (p: number, q: number) => 1 - 3 * q + 3 * p
  const b = (p: number, q: number) => 3 * q - 6 * p
  const c = (p: number) => 3 * p
  const calc = (t: number, p: number, q: number) => ((a(p, q) * t + b(p, q)) * t + c(p)) * t
  const slope = (t: number, p: number, q: number) => 3 * a(p, q) * t * t + 2 * b(p, q) * t + c(p)
  return (x) => {
    if (x <= 0) return 0
    if (x >= 1) return 1
    let t = x
    for (let i = 0; i < 8; i += 1) {
      const s = slope(t, x1, x2)
      if (Math.abs(s) < 1e-6) break
      t -= (calc(t, x1, x2) - x) / s
    }
    return calc(t, y1, y2)
  }
}

/** `--ease-out`: everything that arrives or settles. */
export const OUT = bez(0.22, 1, 0.36, 1)
/** `--ease-in-out`: things that travel between two resting places, and things that leave. */
export const INOUT = bez(0.65, 0, 0.35, 1)
/** Scans, drawn lines, typed hashes, progress bars. */
export const LIN: Ease = (x) => x

export const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x)
export const lerp = (from: number, to: number, f: number) => from + (to - from) * f

/** A ramp: 0 before `start`, 1 after `start + duration`, eased in between. */
export function r(t: number, start: number, duration: number, ease: Ease = OUT): number {
  return ease(clamp01((t - start) / duration))
}

/** CSS custom properties for one element, as numbers. */
export type Vars = Record<string, number>

/** The inline style for a server-rendered graphic: every variable as a string. */
export function styleOf(vars: Vars): Record<string, string> {
  const style: Record<string, string> = {}
  for (const key in vars) style[key] = fmt(vars[key] ?? 0)
  return style
}

export function fmt(value: number): string {
  return String(Math.round(value * 1e4) / 1e4)
}
