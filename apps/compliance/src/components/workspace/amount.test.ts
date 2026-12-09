import { describe, expect, it } from 'vitest'
import { parseAmount } from './amount'

describe('parseAmount', () => {
  it('reads amounts with commas, spaces and an AED prefix', () => {
    expect(parseAmount('1,850,000')).toBe(1_850_000)
    expect(parseAmount(' 60 000 ')).toBe(60_000)
    expect(parseAmount('AED 60000.50')).toBe(60_000.5)
  })

  it('refuses anything that is not a positive amount', () => {
    for (const text of ['', '0', '-5', 'abc', '1.234', '1e5', '10,00x']) expect(parseAmount(text), text).toBeNull()
  })
})
