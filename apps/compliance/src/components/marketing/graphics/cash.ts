/**
 * The cash line as a pure function of scroll progress `p`, 0 to 1
 * (DIRECTION.md, section 10.1, item 5). The first payment lands from p 0.1,
 * the second from p 0.38; the draft wipes in from the top from p 0.64, over
 * 14% of the span. A payment joins the total when its bar has landed, so the
 * counter steps 0, 25,000, 60,000 and never shows an amount nobody paid.
 * Nothing here reads the page.
 */
import { easeInOut, easeOut } from '../motion/ease'

export type CashPhase = 'zero' | 'below' | 'over'

export type CashFrame = {
  /** Fill of each payment, 0 to 1. */
  fills: number[]
  /** Cash received so far: only payments that have landed count, so the page never prints a sum that was never paid. */
  total: number
  phase: CashPhase
  /** The officer's draft, 0 hidden to 1 shown. */
  draft: number
}

/* Each payment lands in a short move and then holds, so the page rests on 0, then 25,000, then 60,000, and the bar is never drawn past a total the counter does not show. */
const STARTS = [0.1, 0.38]
const SPANS = [0.08, 0.08]

export function cashAt(p: number, payments: readonly number[], line: number): CashFrame {
  const fills = payments.map((_, index) => easeOut((p - (STARTS[index] ?? 0)) / (SPANS[index] ?? 0.25)))
  const total = payments.reduce((sum, amount, index) => sum + ((fills[index] ?? 0) >= 1 ? amount : 0), 0)
  return {
    fills,
    total,
    phase: total === 0 ? 'zero' : total >= line ? 'over' : 'below',
    draft: easeInOut((p - 0.64) / 0.14),
  }
}

