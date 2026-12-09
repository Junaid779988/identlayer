/**
 * Timelines for the inner pages: "How it works" (`howAt`), "What an inspector
 * sees" (`packSeqAt`, `chainAt`). Registered in GRAPHICS in ./timelines.
 *
 * Same contract as every other timeline: a pure function of one number that
 * fills custom properties with values from 0 to 1. Function declarations only,
 * because ./timelines imports this file and this file imports ./timelines.
 *
 * `howAt` drives several graphics at once from one scroll position. Their
 * variable names overlap (`--c`, `--tab`), so each one's variables are written
 * under a prefix (`--bf-tab`) and the graphic's slot maps them back
 * (`--tab: var(--bf-tab)`). See `slotStyle` in ../inner/slot.ts.
 */
import { clamp01, INOUT, lerp, LIN, r, type Vars } from '../motion/ease'
import { buyerFileAt, PACK_ROWS, phoneAt, spineAt } from './timelines'

/** Copy a graphic's variables into `v` under a prefix: `--tab` becomes `--bf-tab`. */
export function prefixInto(prefix: string, from: Vars, v: Vars): Vars {
  for (const key in from) v[`--${prefix}-${key.slice(2)}`] = from[key] ?? 0
  return v
}

/* ---------- How it works ---------- */

/** Where the buyer file is at a point of the sequence: the four checks from 1.35 to 2.1, the decision from 2.3 to 2.9. */
function howFileTime(p: number): number {
  if (p < 2.2) return lerp(0, 9.3, clamp01((p - 1.35) / 0.75))
  return lerp(9.3, 12.6, clamp01((p - 2.3) / 0.6))
}

/** The spine's entries arrive as the checks they record land: link, identity, owners, funds, screening, decision, report. */
const HOW_SPINE = [1.42, 1.56, 1.75, 1.89, 2.05, 2.7, 2.83] as const

/**
 * "How it works", three chapters. `p` runs 0 to 3; chapter k is centred at p = k.
 *
 * Scene one (the agent and the buyer) holds the deal card from the start; the
 * agent presses "Send buyer link", a link travels to the phone, the phone fills.
 * Scene two (the officer's view) replaces it: the buyer file runs its checks
 * while the file spine records each one. In chapter three the decision card
 * rises, is pressed, the file clears, and the decision and the report draft
 * join the spine.
 */
export function howAt(p: number, v: Vars = {}): Vars {
  const x = Math.max(0, Math.min(3, p))
  v['--sa'] = 1 - r(x, 1.15, 0.25, INOUT)
  v['--sb'] = r(x, 1.25, 0.25, INOUT)
  v['--hpress'] = r(x, 0.3, 0.06) - r(x, 0.38, 0.12)
  v['--hsent'] = r(x, 0.42, 0.18)
  v['--hlink'] = r(x, 0.45, 0.3, LIN)
  v['--hdot'] = x > 0.45 && x < 0.78 ? 1 : 0
  prefixInto('ph', phoneAt(lerp(0, 1.3, clamp01((x - 0.62) / 0.32))), v)
  prefixInto('bf', buyerFileAt(howFileTime(x)), v)
  prefixInto('sp', spineAt(x, {}, HOW_SPINE, 99), v)
  return v
}

/* ---------- What an inspector sees ---------- */

function typedColumns(typed: number): number {
  return typed <= 0 ? 0 : typed + Math.floor((typed - 1) / 8)
}

/**
 * The inspection pack, assembled by scroll. `p` runs 0 to 7: chapters 1 to 6
 * are the pack's six parts, and each part's row lands and is matched as its
 * words are centred; chapter 7 is the record hash, which types itself.
 * `--hl0..5` picks out the row being read.
 */
export function packSeqAt(p: number, v: Vars = {}): Vars {
  const x = Math.max(0, Math.min(7, p))
  v['--c'] = 1
  v['--tab'] = 1
  v['--pk'] = 1
  for (let i = 0; i < PACK_ROWS; i += 1) {
    v[`--v${i}`] = r(x, i + 0.45, 0.4)
    v[`--m${i}`] = r(x, i + 0.78, 0.22)
    v[`--hl${i}`] = clamp01(1.5 - Math.abs(x - (i + 1)) * 2.2)
  }
  v['--side'] = r(x, 6.15, 0.35)
  const typed = Math.round(r(x, 6.3, 0.55, LIN) * 64)
  v['--h0'] = typedColumns(Math.min(24, typed))
  v['--h1'] = typedColumns(Math.min(24, Math.max(0, typed - 24)))
  v['--h2'] = typedColumns(Math.min(16, Math.max(0, typed - 48)))
  v['--btn'] = r(x, 6.85, 0.15)
  v['--hlh'] = clamp01(1.5 - Math.abs(x - 7) * 2.2)
  return v
}

export const CHAIN_ROWS = 5

/**
 * The record, checked. Five entries arrive, each linked to the one before by
 * its hash. Then the fourth entry's time is changed after the fact, its hash
 * is recomputed and no longer matches, and the check stops there.
 */
export function chainAt(t: number, v: Vars = {}): Vars {
  for (let i = 0; i < CHAIN_ROWS; i += 1) v[`--ca${i}`] = r(t, 0.1 + i * 0.16, 0.5)
  for (let i = 0; i < CHAIN_ROWS - 1; i += 1) v[`--cl${i}`] = r(t, 0.55 + i * 0.16, 0.45, INOUT)
  for (let i = 0; i < CHAIN_ROWS; i += 1) v[`--ok${i}`] = i < 3 ? r(t, 3.5 + i * 0.1, 0.3) : 0
  v['--chg'] = r(t, 1.9, 0.5)
  v['--rec'] = r(t, 2.55, 0.45)
  v['--brk'] = r(t, 3.0, 0.35)
  v['--ver'] = r(t, 3.75, 0.5)
  return v
}
