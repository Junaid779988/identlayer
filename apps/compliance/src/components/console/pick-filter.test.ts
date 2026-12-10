import { describe, expect, it } from 'vitest'
import { filterOptions, searchWords } from './pick-filter'

const options = [
  { value: 'a', label: 'The customer refuses to name the beneficial owner', group: 'Customer' },
  { value: 'b', label: 'Payment in cash above the threshold', group: 'Transactions' },
  { value: 'c', label: 'Nominee shareholders with no clear reason', group: 'Ownership' },
]

describe('the red flag search', () => {
  it('shows every option for an empty search', () => {
    expect(filterOptions(options, '   ')).toHaveLength(3)
  })

  it('needs every word, in any order, in the label or the group, ignoring case and accents', () => {
    expect(filterOptions(options, 'OWNER beneficial').map((item) => item.value)).toEqual(['a'])
    expect(filterOptions(options, 'transactions cash').map((item) => item.value)).toEqual(['b'])
    expect(filterOptions(options, 'nomineé').map((item) => item.value)).toEqual(['c'])
    expect(filterOptions(options, 'cash nominee')).toEqual([])
  })

  it('keeps the chosen option in the list whatever is typed', () => {
    expect(filterOptions(options, 'cash', 'c').map((item) => item.value)).toEqual(['b', 'c'])
  })

  it('splits on anything that is not a letter or a digit', () => {
    expect(searchWords('Cash, above-threshold!')).toEqual(['cash', 'above', 'threshold'])
  })
})
