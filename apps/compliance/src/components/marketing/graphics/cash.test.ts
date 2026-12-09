import { describe, expect, it } from 'vitest'
import { cashAt } from './cash'
import { DEMO } from './demo'

describe('the cash line', () => {
  const at = (p: number) => cashAt(p, DEMO.cashPayments, 55_000)

  it('starts at nothing and ends over the line with the draft shown', () => {
    expect(at(0)).toMatchObject({ total: 0, phase: 'zero', draft: 0 })
    expect(at(1)).toMatchObject({ total: DEMO.cash, phase: 'over', draft: 1 })
  })

  it('sits below the line after the first payment alone', () => {
    expect(at(0.3)).toMatchObject({ total: DEMO.cashPayments[0], phase: 'below', draft: 0 })
  })

  it('prints only totals that were paid', () => {
    const paid = new Set([0, DEMO.cashPayments[0], DEMO.cash])
    for (let p = 0; p <= 1; p += 0.01) expect(paid.has(at(p).total)).toBe(true)
  })

  it('opens the draft only once the total is over the line', () => {
    for (let p = 0; p <= 1; p += 0.01) {
      const f = at(p)
      if (f.draft > 0) expect(f.phase).toBe('over')
    }
  })
})
