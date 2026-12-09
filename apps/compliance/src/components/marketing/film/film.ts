/**
 * The hero film as a pure function of time (docs/site/v2/DIRECTION.md,
 * section 8). `frame(t)` says where everything is at second `t`; the player
 * writes it to the page, and the export script writes the same frames to
 * hero.mp4. Nothing here reads a clock or the DOM.
 *
 * A sheet arrives every 2.2 s from 1.2 s and takes 0.85 s to land. After the
 * funds sheet lands the cash sliver grows; after the decision sheet lands a
 * cobalt line draws under the officer's name; half a second after the report
 * sheet lands the cover shows the record's fingerprint. The film stops at 16 s
 * on a frame that reads as a still.
 */
import { clamp01, easeInOut, easeOut } from '../motion/ease'

export const FILM = { duration: 16, first: 1.2, step: 2.2, land: 0.85, sheets: 6, grow: 0.9, fingerprintAfter: 0.5 } as const

/** The clock on the cover after each sheet lands; index 0 is before any sheet. */
export const TIMES = ['10:24', '10:31', '10:33', '10:36', '10:37', '10:42', '10:44'] as const

export const arrive = (index: number) => FILM.first + index * FILM.step

export type Frame = {
  /** Per sheet: 0 off the board, 1 landed. */
  sheets: number[]
  /** How many sheets have landed (a sheet counts once it is half way): 0 to 6. */
  landed: number
  /** The cash sliver on the funds sheet, 0 to 1. */
  cash: number
  /** The line under the officer's name, 0 to 1. */
  sign: number
  /** Whether the cover shows the record fingerprint. */
  fingerprint: boolean
  /** Progress of each chapter's rule under the film, 0 to 1. */
  chapters: number[]
}

export function frame(t: number): Frame {
  const sheets = Array.from({ length: FILM.sheets }, (_, index) => easeInOut((t - arrive(index)) / FILM.land))
  const raw = Array.from({ length: FILM.sheets }, (_, index) => clamp01((t - arrive(index)) / FILM.land))
  const landed = raw.filter((x) => x >= 0.5).length
  const last = FILM.sheets - 1
  return {
    sheets,
    landed,
    cash: easeOut((t - arrive(2) - FILM.land) / FILM.grow),
    sign: easeOut((t - arrive(4) - FILM.land) / FILM.grow),
    fingerprint: t >= arrive(last) + FILM.land + FILM.fingerprintAfter,
    chapters: Array.from({ length: FILM.sheets }, (_, index) => clamp01((t - arrive(index)) / (index < last ? FILM.step : FILM.duration - arrive(last)))),
  }
}

/** Where a chapter button jumps to: just after its sheet has landed. */
export const chapterTime = (index: number) => arrive(index) + FILM.land + 0.2
