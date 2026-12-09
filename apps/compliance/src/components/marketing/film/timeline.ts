/**
 * The hero film as one pure function of time (docs/site/DIRECTION.md, section 7).
 *
 * `filmAt(t)` returns the CSS custom properties for every part of the film
 * at `t` seconds: the root (entrance, exit, focus, light, camera, legend) and
 * one set per graphic, because each graphic reads short names like `--c` and
 * `--tab` that would collide if they all lived on the root. The server
 * renders `filmAt(POSTER_T)` as inline styles; the player writes the same
 * call sixty times a second. A video frame, a still, the reduced-motion
 * frame and the live film are the same function with a different number.
 */
import { clamp01, INOUT, lerp, r, type Vars } from '../motion/ease'
import { buyerFileAt, dealAt, paymentsAt, reportAt, spineAt } from '../graphics/timelines'

export const FILM_DURATION = 20
/** The poster, the reduced-motion frame and the server-rendered frame. */
export const POSTER_T = 18.6

/** The three chapters, named for the headline. Each legend bar fills across its chapter. */
export const CHAPTERS = [
  [0.9, 11.7],
  [12.3, 14.9],
  [15.5, 18.3],
] as const

/** When each spine entry lands, oldest first. */
const ENTRIES = [0.7, 2.5, 4.8, 6.5, 8.55, 11.5, 14.5] as const

export type FilmSlot = 'root' | 'deal' | 'pay' | 'report' | 'file' | 'spine'
export type FilmFrame = Record<FilmSlot, Vars>

/**
 * Focus: which column the story is about. A column out of focus steps back
 * (a little smaller, a little lighter) and the stage's daylight moves to the
 * column in focus. No blur, no glow: depth is scale and value only.
 * Each key is `[time, left, centre, spine]`; values between keys are eased.
 */
const FOCUS: readonly (readonly [number, number, number, number])[] = [
  [0, 1, 1, 1],
  [1.2, 1, 1, 1],
  [2.2, 0.4, 1, 1], // Checked: the file and the spine it writes to
  [9.6, 0.4, 1, 1],
  [10.2, 0.2, 1, 0.4], // the decision: only the file
  [11.3, 0.2, 1, 0.4],
  [11.6, 0.3, 1, 1], // the decision lands on the spine
  [12.1, 0.3, 1, 1],
  [12.7, 1, 0.25, 0.55], // Drafted: the payment and the report
  [14.3, 1, 0.25, 0.55],
  [14.6, 1, 0.25, 1], // the draft lands on the spine
  [15.3, 1, 0.25, 1],
  [15.9, 0.25, 0.25, 1], // Kept: the record
  [17.9, 0.25, 0.25, 1],
  [18.4, 1, 1, 1], // everything back, for the hold and the poster
  [20, 1, 1, 1],
]

function focusAt(t: number): readonly [number, number, number] {
  for (let i = 0; i < FOCUS.length - 1; i += 1) {
    const a = FOCUS[i]
    const b = FOCUS[i + 1]
    if (!a || !b) continue
    if (t >= a[0] && t < b[0]) {
      const f = INOUT(clamp01((t - a[0]) / (b[0] - a[0])))
      return [lerp(a[1], b[1], f), lerp(a[2], b[2], f), lerp(a[3], b[3], f)]
    }
  }
  return [1, 1, 1]
}

export function filmAt(t: number): FilmFrame {
  const root: Vars = {}
  root['--in'] = r(t, 0.1, 0.9)
  root['--out'] = r(t, 19.2, 0.7, INOUT)

  /* Depth and light. `--fL`, `--fC`, `--fS` are 0 (stepped back) to 1 (in focus). */
  const [fL, fC, fS] = focusAt(t)
  root['--fL'] = fL
  root['--fC'] = fC
  root['--fS'] = fS
  /* The daylight on the stage sits over whatever is in focus: 20% is the deal column, 50% the file, 82% the spine. */
  const weight = fL + fC + fS
  root['--lx'] = (fL * 20 + fC * 50 + fS * 82) / weight

  /* The camera settles as the film opens, and leans in a touch for the decision. */
  root['--zoom'] = lerp(0.985, 1, r(t, 0, 1.4)) + 0.012 * (r(t, 9.9, 0.8, INOUT) - r(t, 11.5, 0.8, INOUT))

  /* Narrow screens see one column at a time: the file, then the report, then the record. */
  root['--cam'] = 1 - r(t, 12.1, 0.8, INOUT) + 2 * r(t, 15.3, 0.9, INOUT)

  /* The legend. Each bar fills across its chapter and empties as the film loops. */
  CHAPTERS.forEach(([from, to], i) => {
    let p = clamp01((t - from) / (to - from))
    if (t > 19.2) p = 1 - r(t, 19.2, 0.6)
    root[`--ch${i}`] = p
    root[`--chon${i}`] = t >= from && t < 19.4 ? 1 : 0
  })

  const deal = dealAt(t - 0.1)
  const pay = paymentsAt(t - 6.5, {}, 12.3 - 6.5, 15.2 - 6.5)
  const report = reportAt(t - 12.75, {}, 2)
  const file = buyerFileAt(t)
  const spine = spineAt(t, {}, ENTRIES, 15.5)
  return { root, deal, pay, report, file, spine }
}

/** Which chapter is playing at `t`: 0, 1 or 2, or -1 before the first and after the loop. */
export function chapterAt(t: number): number {
  for (let i = CHAPTERS.length - 1; i >= 0; i -= 1) {
    const chapter = CHAPTERS[i]
    if (chapter && t >= chapter[0] && t < 19.4) return i
  }
  return -1
}
