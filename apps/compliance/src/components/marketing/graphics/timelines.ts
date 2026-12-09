/**
 * Every marketing graphic is a pure function of time.
 *
 * `xAt(seconds)` returns the CSS custom properties for that graphic at that
 * moment; the markup and marketing.css turn them into opacity, transform and
 * clip-path. Nothing here touches the DOM or the clock, so a server render, a
 * video frame, a scroll position and the reduced-motion state are all the same
 * call with a different number.
 *
 * `GRAPHICS[name]` gives each graphic's `at` and its `duration`, so
 * `progress` (0 to 1) is `at(progress * duration)`.
 */
import { clamp01, INOUT, lerp, LIN, OUT, r, type Vars } from '../motion/ease'
import { chainAt, howAt, packSeqAt } from './timelines-pages'

/* ---------- The five check panels ---------- */

/** Two documents rise, a scan line reads each, a check lands on each. */
export function documentsAt(t: number, v: Vars = {}): Vars {
  for (let i = 0; i < 2; i += 1) {
    const scanStart = 0.55 + i * 0.2
    const scan = r(t, scanStart, 0.68, LIN)
    v[`--d${i}`] = r(t, 0.22 + i * 0.14, 0.45)
    v[`--s${i}`] = scan
    v[`--so${i}`] = scan > 0 && scan < 1 ? 1 : 0
    v[`--ok${i}`] = r(t, scanStart + 0.6, 0.3)
  }
  return v
}

/** The ownership tree draws from the top: company, holding company, then the two people. */
export function treeAt(t: number, v: Vars = {}): Vars {
  const nodes = [0.2, 0.7, 1.38, 1.5]
  nodes.forEach((start, i) => (v[`--n${i}`] = r(t, start, 0.4)))
  const across = r(t, 0.98, 0.55, LIN)
  v['--l0'] = r(t, 0.48, 0.32, INOUT)
  v['--l1a'] = clamp01(across / 0.25)
  v['--l1b'] = clamp01((across - 0.25) / 0.5)
  v['--l1c'] = clamp01((across - 0.75) / 0.25)
  return v
}

/** Two payments rise, then the total they add up to. */
export function fundsAt(t: number, v: Vars = {}): Vars {
  const rows = [0.2, 0.38, 0.68]
  rows.forEach((start, i) => (v[`--f${i}`] = r(t, start, 0.42)))
  v['--fk'] = r(t, 0.95, 0.3)
  return v
}

/** A sweep crosses each list in turn and leaves its result. */
export function screeningAt(t: number, v: Vars = {}): Vars {
  for (let i = 0; i < 3; i += 1) {
    const sweep = r(t, 0.28 + i * 0.2, 0.52, LIN)
    v[`--q${i}`] = sweep
    v[`--qo${i}`] = sweep > 0 && sweep < 1 ? 1 : 0
    v[`--m${i}`] = r(t, 0.72 + i * 0.2, 0.28)
  }
  return v
}

/** The low segment fills, then the three reasons arrive. */
export function riskAt(t: number, v: Vars = {}): Vars {
  v['--fill'] = r(t, 0.3, 0.45)
  for (let i = 0; i < 3; i += 1) v[`--y${i}`] = r(t, 0.4 + i * 0.1, 0.35)
  return v
}

/* ---------- Buyer file ---------- */

const WINDOW_IN = [0.9, 2.8, 5.2, 7.1, 9.1] as const
const WINDOW_OUT = [2.65, 5.05, 6.95, 8.95, 999] as const
const TICK = [2.4, 4.7, 6.4, 8.45] as const
const PANELS = [documentsAt, treeAt, fundsAt, screeningAt, riskAt] as const

/**
 * The buyer file from first paint to "Cleared": four checks, each shown in the
 * window, then the risk rating, the officer's decision, and the status change.
 */
export function buyerFileAt(t: number, v: Vars = {}): Vars {
  v['--in'] = r(t, 0.1, 0.9)
  v['--tab'] = r(t, 0.4, 0.6)
  v['--spin'] = t / 6
  let done = 0
  for (let i = 0; i < 5; i += 1) {
    const start = WINDOW_IN[i] ?? 0
    const arrive = r(t, start, 0.45)
    v[`--wi${i}`] = arrive
    v[`--w${i}`] = arrive * (1 - r(t, WINDOW_OUT[i] ?? 0, 0.28, INOUT))
    PANELS[i]?.(t - start, v)
  }
  for (let i = 0; i < 4; i += 1) {
    const tick = TICK[i] ?? 0
    v[`--a${i}`] = r(t, WINDOW_IN[i] ?? 0, 0.3)
    v[`--k${i}`] = r(t, tick, 0.45)
    v[`--g${i}`] = r(t, tick, 0.7, INOUT)
    if (t >= tick + 0.25) done += 1
  }
  for (let i = 0; i < 5; i += 1) v[`--r${i}`] = done === i ? 1 : 0
  v['--done'] = r(t, 9.05, 0.5)
  v['--rc'] = r(t, 9.15, 0.5)
  /* The officer acts, then the status changes: 240 ms, as in the product. */
  const rise = r(t, 9.9, 0.55)
  const leave = r(t, 11.35, 0.24, INOUT)
  v['--dec'] = rise
  v['--dco'] = leave
  v['--press'] = r(t, 11.07, 0.12) - r(t, 11.23, 0.22)
  v['--halo'] = r(t, 10.55, 0.3) - r(t, 11.09, 0.12)
  v['--clr'] = r(t, 11.47, 0.24)
  v['--toast'] = r(t, 11.75, 0.4) - r(t, 13.0, 0.35, INOUT)
  return v
}

/* ---------- Deal, payments, report draft ---------- */

export function dealAt(t: number, v: Vars = {}): Vars {
  v['--c'] = r(t, 0.05, 0.7)
  v['--tab'] = r(t, 0.35, 0.6)
  return v
}

/** `selectAt`: when the cash row is picked out as the cause of a report. `releaseAt`: when the highlight leaves. */
export function paymentsAt(t: number, v: Vars = {}, selectAt = 1.2, releaseAt = 999): Vars {
  v['--c'] = r(t, 0, 0.55)
  v['--tab'] = r(t, 0.25, 0.55)
  v['--sel'] = r(t, selectAt, 0.4, INOUT) - r(t, releaseAt, 0.4, INOUT)
  return v
}

/** The draft rises, its fields resolve from bars to text, then the status and the note. */
export function reportAt(t: number, v: Vars = {}, fields = 2): Vars {
  v['--c'] = r(t, 0, 0.6)
  v['--tab'] = r(t, 0.25, 0.55)
  for (let i = 0; i < fields; i += 1) v[`--v${i}`] = r(t, 0.6 + i * 0.35, 0.3)
  v['--rp'] = r(t, 0.85 + fields * 0.35, 0.4)
  return v
}
const reportFullAt = (t: number, v: Vars = {}) => reportAt(t, v, 4)

/* ---------- File spine ---------- */

/** How many monospace columns of a hash line are typed: characters, plus the space after each group of eight. */
function typedColumns(typed: number): number {
  return typed <= 0 ? 0 : typed + Math.floor((typed - 1) / 8)
}

/** A 64 character hash typed across three lines of 24, 24 and 16. */
function hashAt(progress: number, v: Vars): void {
  const typed = Math.round(clamp01(progress) * 64)
  v['--h0'] = typedColumns(Math.min(24, typed))
  v['--h1'] = typedColumns(Math.min(24, Math.max(0, typed - 24)))
  v['--h2'] = typedColumns(Math.min(16, Math.max(0, typed - 48)))
}

export const SPINE_ENTRIES = 7
const SPINE_ALONE = [0.3, 0.8, 1.3, 1.8, 2.3, 2.8, 3.3] as const

/**
 * Entries arrive newest on top and older ones step down. At `foldAt` each
 * entry folds to one line, the seal rises, and one hash is typed over them all.
 */
export function spineAt(t: number, v: Vars = {}, entries: readonly number[] = SPINE_ALONE, foldAt = 4): Vars {
  const arrived = entries.map((start) => r(t, start, 0.32))
  for (let i = 0; i < arrived.length; i += 1) {
    let below = 0
    for (let j = i + 1; j < arrived.length; j += 1) below += arrived[j] ?? 0
    v[`--e${i}`] = arrived[i] ?? 0
    v[`--p${i}`] = below
  }
  v['--sl'] = r(t, (entries[0] ?? 0) - 0.4, 0.9, INOUT)
  v['--fold'] = r(t, foldAt, 0.7, INOUT)
  v['--seal'] = r(t, foldAt + 0.6, 0.5)
  hashAt(r(t, foldAt + 1, 1.2, LIN), v)
  v['--sealed'] = r(t, foldAt + 2.25, 0.3)
  v['--sealok'] = r(t, foldAt + 2.4, 0.35)
  return v
}

/* ---------- Inspection pack, sector tabs, the buyer's phone ---------- */

export const PACK_ROWS = 6

/** The pack rises, its rows arrive, each one is matched against its hash, then the record hash is typed. */
export function packAt(t: number, v: Vars = {}): Vars {
  v['--c'] = r(t, 0, 0.6)
  v['--tab'] = r(t, 0.25, 0.55)
  v['--pk'] = r(t, 0.15, 0.6)
  for (let i = 0; i < PACK_ROWS; i += 1) {
    v[`--v${i}`] = r(t, 0.5 + i * 0.16, 0.4)
    v[`--m${i}`] = r(t, 1.1 + i * 0.16, 0.3)
  }
  v['--side'] = r(t, 2.1, 0.5)
  hashAt(r(t, 2.4, 1.2, LIN), v)
  v['--btn'] = r(t, 3.65, 0.4)
  return v
}

export function tabsAt(t: number, v: Vars = {}): Vars {
  for (let i = 0; i < 4; i += 1) v[`--u${i}`] = r(t, i * 0.09, 0.7)
  return v
}

export function phoneAt(t: number, v: Vars = {}): Vars {
  v['--c'] = r(t, 0, 0.6)
  for (let i = 0; i < 5; i += 1) v[`--i${i}`] = r(t, 0.25 + i * 0.1, 0.5)
  return v
}

/* ---------- The home page journey ---------- */

/**
 * One set of cards, four layouts: arriving, the deal, the report draft, the
 * inspection pack. Each layout is `[x, y, scale, opacity]` on a 620 by 600
 * stage (350 by 436 on narrow screens).
 */
type Pose = readonly [number, number, number, number]
type Layout = Record<string, readonly [Pose, Pose, Pose, Pose]>

const JOURNEY_WIDE: Layout = {
  b: [[161, 214, 1.45, 1], [0, 206, 1, 1], [0, 34, 1, 1], [130, 150, 0.5, 0]],
  d: [[0, 40, 0.96, 0], [0, 74, 1, 1], [0, 10, 0.97, 0], [0, 10, 0.97, 0]],
  s: [[322, 246, 0.96, 0], [322, 206, 1, 1], [322, 150, 0.96, 0], [322, 150, 0.96, 0]],
  p: [[0, 398, 0.96, 0], [0, 358, 1, 1], [322, 34, 1, 1], [200, 250, 0.5, 0]],
  o: [[322, 398, 0.96, 0], [322, 358, 1, 1], [322, 300, 0.96, 0], [322, 300, 0.96, 0]],
  r: [[0, 330, 0.96, 0], [0, 330, 0.96, 0], [0, 206, 1, 1], [0, 150, 0.6, 0]],
  k: [[0, 150, 0.94, 0], [0, 150, 0.94, 0], [0, 170, 0.94, 0], [0, 56, 1, 1]],
}
const JOURNEY_NARROW: Layout = {
  b: [[90, 140, 1.4, 1], [0, 136, 1, 1], [0, 14, 1, 1], [60, 110, 0.5, 0]],
  d: [[0, 30, 0.96, 0], [0, 34, 1, 1], [0, 0, 0.97, 0], [0, 0, 0.97, 0]],
  s: [[181, 160, 0.96, 0], [181, 136, 1, 1], [181, 100, 0.96, 0], [181, 100, 0.96, 0]],
  p: [[0, 290, 0.96, 0], [0, 266, 1, 1], [181, 14, 1, 1], [120, 170, 0.5, 0]],
  o: [[181, 290, 0.96, 0], [181, 266, 1, 1], [181, 220, 0.96, 0], [181, 220, 0.96, 0]],
  r: [[0, 220, 0.96, 0], [0, 220, 0.96, 0], [0, 148, 1, 1], [0, 110, 0.6, 0]],
  k: [[0, 90, 0.94, 0], [0, 90, 0.94, 0], [0, 110, 0.94, 0], [0, 24, 1, 1]],
}

function pose(layout: Layout, prefix: string, state: number, f: number, v: Vars): void {
  for (const key in layout) {
    const states = layout[key]
    const from = states?.[state]
    const to = states?.[state + 1]
    if (!from || !to) continue
    /* Cards that leave fade early and cards that arrive fade late, so the move reads as travel. */
    let opacity = lerp(from[3], to[3], f)
    if (from[3] > to[3]) opacity = 1 - Math.min(1, f * 2.2)
    else if (from[3] < to[3]) opacity = Math.max(0, (f - 0.45) / 0.55)
    v[`--${prefix}${key}x`] = lerp(from[0], to[0], f)
    v[`--${prefix}${key}y`] = lerp(from[1], to[1], f)
    v[`--${prefix}${key}s`] = lerp(from[2], to[2], f)
    v[`--${prefix}${key}o`] = opacity
  }
}

/** `t` runs from 0 (arriving) to 3 (the inspection pack). Each state holds, and the travel happens in the middle 56% of the gap. */
export function journeyAt(t: number, v: Vars = {}): Vars {
  const p = Math.max(0, Math.min(3, t))
  const state = Math.min(2, Math.floor(p))
  const f = INOUT(clamp01((p - state - 0.22) / 0.56))
  pose(JOURNEY_WIDE, 'j', state, f, v)
  pose(JOURNEY_NARROW, 'J', state, f, v)
  /* The cash payment is picked out as the cause just before the report draft arrives. */
  v['--sel'] = p < 2 ? INOUT(clamp01((p - 1.55) / 0.3)) : 1 - clamp01((p - 2.2) / 0.25)
  for (let i = 0; i < 4; i += 1) v[`--v${i}`] = OUT(clamp01((p - 1.72 - i * 0.06) / 0.18))
  v['--rp'] = OUT(clamp01((p - 1.8) / 0.16))
  for (let i = 0; i < PACK_ROWS; i += 1) {
    v[`--pv${i}`] = OUT(clamp01((p - 2.6 - i * 0.04) / 0.2))
    v[`--pm${i}`] = OUT(clamp01((p - 2.78 - i * 0.03) / 0.12))
  }
  return v
}

/* ---------- The real estate page ---------- */

/**
 * The four checks, scrubbed by scroll. `p` runs 0 to 4: chapter k (1 to 4) is
 * centred at p = k, where check k has just landed. Between chapters the file
 * holds for the first and last 15% of the gap and plays the next check in
 * the middle, so the reader sees each check happen as its words arrive.
 */
const CHECK_STOPS = [0.95, 2.66, 4.98, 6.9, 8.9] as const
export function checksAt(p: number, v: Vars = {}): Vars {
  const x = Math.max(0, Math.min(4, p))
  const k = Math.min(3, Math.floor(x))
  const f = clamp01((x - k - 0.15) / 0.7)
  const from = CHECK_STOPS[k] ?? 0
  const to = CHECK_STOPS[k + 1] ?? from
  return buyerFileAt(lerp(from, to, f), v)
}

/** The officer's moment: the risk and its reasons, the decision card, the press, "Cleared" and the toast. Ends with the toast showing. */
const DECIDE_FROM = 8.95
export function decideAt(t: number, v: Vars = {}): Vars {
  return buyerFileAt(DECIDE_FROM + t, v)
}

/**
 * Cause and effect for the Real Estate Activity Report: the cash payment is
 * picked out, cash on the deal fills a scale past AED 55,000, the scale marks
 * the report as due, then the draft rises and its fields resolve.
 * Payments read `--pc`, `--ptab`; the draft reads `--rc`, `--rtab`, `--v0..3`, `--rp`.
 */
export function rearAt(t: number, v: Vars = {}): Vars {
  v['--pc'] = r(t, 0, 0.55)
  v['--ptab'] = r(t, 0.25, 0.55)
  v['--mc'] = r(t, 0.2, 0.55)
  v['--sel'] = r(t, 0.9, 0.4, INOUT)
  v['--fillc'] = r(t, 1.2, 0.9, INOUT)
  v['--hit'] = r(t, 1.95, 0.3)
  v['--due'] = r(t, 2.15, 0.4)
  v['--link'] = r(t, 2.4, 0.5, LIN)
  v['--rc'] = r(t, 2.7, 0.6)
  v['--rtab'] = r(t, 2.95, 0.55)
  for (let i = 0; i < 4; i += 1) v[`--v${i}`] = r(t, 3.3 + i * 0.22, 0.3)
  v['--rp'] = r(t, 4.3, 0.4)
  return v
}

/** Three small pictures of the three report triggers, played together when they scroll into view. */
export function triggersAt(t: number, v: Vars = {}): Vars {
  for (let i = 0; i < 3; i += 1) v[`--tg${i}`] = r(t, 0.15 + i * 0.12, 0.9, INOUT)
  v['--tgx'] = r(t, 0.9, 0.35)
  return v
}

/** Where a firm is licensed decides who supervises it. The firm's row is picked out. */
export function licenceAt(t: number, v: Vars = {}): Vars {
  for (let i = 0; i < 3; i += 1) v[`--lr${i}`] = r(t, 0.1 + i * 0.12, 0.5)
  v['--lsel'] = r(t, 0.75, 0.45, INOUT)
  v['--lpk'] = r(t, 1.05, 0.4)
  return v
}

/* ---------- Registry ---------- */

export type Timeline = {
  at: (t: number, v?: Vars) => Vars
  /** Seconds from empty to finished. `progress` 1 is `at(duration)`. */
  duration: number
  /** With reduced motion a scroll-driven graphic snaps to one of this many resting states instead of travelling. */
  rests?: number
}

export const GRAPHICS = {
  documents: { at: documentsAt, duration: 1.75 },
  tree: { at: treeAt, duration: 2.2 },
  funds: { at: fundsAt, duration: 1.4 },
  screening: { at: screeningAt, duration: 1.6 },
  risk: { at: riskAt, duration: 1.1 },
  buyerFile: { at: buyerFileAt, duration: 13.6 },
  deal: { at: dealAt, duration: 1.1 },
  payments: { at: paymentsAt, duration: 1.7 },
  report: { at: reportAt, duration: 2.1 },
  reportFull: { at: reportFullAt, duration: 2.8 },
  spine: { at: spineAt, duration: 6.9 },
  pack: { at: packAt, duration: 4.2 },
  tabs: { at: tabsAt, duration: 1 },
  phone: { at: phoneAt, duration: 1.3 },
  journey: { at: journeyAt, duration: 3, rests: 3 },
  checks: { at: checksAt, duration: 4, rests: 4 },
  decide: { at: decideAt, duration: 3.6 },
  rear: { at: rearAt, duration: 4.7 },
  triggers: { at: triggersAt, duration: 1.25 },
  licence: { at: licenceAt, duration: 1.45 },
  /* Inner pages (./timelines-pages.ts). */
  how: { at: howAt, duration: 3, rests: 3 },
  packSeq: { at: packSeqAt, duration: 7, rests: 7 },
  chain: { at: chainAt, duration: 4.3 },
} satisfies Record<string, Timeline>

export type GraphicName = keyof typeof GRAPHICS

/** The variables for a graphic at `progress` (0 empty, 1 finished). */
export function varsAt(name: GraphicName, progress: number): Vars {
  const timeline: Timeline = GRAPHICS[name]
  return timeline.at(clamp01(progress) * timeline.duration, {})
}
