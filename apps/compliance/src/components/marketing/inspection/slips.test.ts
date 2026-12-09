import { describe, expect, it } from 'vitest'
import { slipsAt } from './slips'

describe('the slips moment', () => {
  const at = (p: number) => slipsAt(p, 7, 3)

  it('starts with nothing checked and the chain closed', () => {
    expect(at(0)).toEqual({ checked: 0, open: 0, phase: 'checking' })
  })

  it('ends with each slip checked and the chain fully apart', () => {
    expect(at(1)).toEqual({ checked: 7, open: 1, phase: 'broken' })
  })

  it('checks slips one at a time, never going back', () => {
    let last = 0
    for (let p = 0; p <= 1; p += 0.01) {
      const { checked } = at(p)
      expect(checked).toBeGreaterThanOrEqual(last)
      expect(checked - last).toBeLessThanOrEqual(1)
      last = checked
    }
  })

  it('opens the chain only after the check has passed the changed slip', () => {
    for (let p = 0; p <= 1; p += 0.01) {
      const frame = at(p)
      if (frame.open > 0) expect(frame.checked).toBeGreaterThan(3)
      expect(frame.phase === 'broken').toBe(frame.checked > 3)
    }
  })
})
