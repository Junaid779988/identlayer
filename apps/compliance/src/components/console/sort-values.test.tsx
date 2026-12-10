/**
 * Review of the console pass (10 December 2026): a cell that shows nothing
 * ("None", "Not rated", no deadline) must sort after every value in both
 * directions. Before, the screens gave such cells a stand-in number (-1 for
 * no rating, 2,000,000 for no deadline, 1 for "None"), which put them first
 * one way round.
 */
import { renderToString } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { ConsoleTable, type ConsoleRow } from './DenseMode'
import { deadlineSort, flagSort, ratingSort } from './sort-values'

const words = { caption: 'Demo rows', sort: 'Sort', sortedAscending: 'Sorted ascending', sortedDescending: 'Sorted descending', moreColumns: 'Scroll sideways for more columns' }

function order(rows: ConsoleRow[], desc: boolean): string[] {
  const html = renderToString(<ConsoleTable testId="demo" words={words} columns={[{ id: 'v', header: 'Value' }]} rows={rows} initialSorting={[{ id: 'v', desc }]} />)
  return [...html.matchAll(/cell-(DEMO-[a-z0-9]+)/g)].map((match) => match[1] ?? '')
}
const row = (id: string, sort: string | number | undefined): ConsoleRow => ({ id, cells: { v: { node: `cell-${id}`, ...(sort === undefined ? {} : { sort }) } } })

describe('empty cells sort last both ways', () => {
  it('no rating', () => {
    const rows = [row('DEMO-none', ratingSort(null)), row('DEMO-low', ratingSort('low')), row('DEMO-high', ratingSort('high'))]
    expect(order(rows, false)).toEqual(['DEMO-low', 'DEMO-high', 'DEMO-none'])
    expect(order(rows, true)).toEqual(['DEMO-high', 'DEMO-low', 'DEMO-none'])
  })

  it('no deadline', () => {
    const rows = [
      row('DEMO-none', deadlineSort({ kind: 'none' })),
      row('DEMO-late', deadlineSort({ kind: 'due', dueOn: '2026-12-08', businessDaysRemaining: -2, confirmed: true })),
      row('DEMO-soon', deadlineSort({ kind: 'due', dueOn: '2026-12-14', businessDaysRemaining: 2, confirmed: true })),
      row('DEMO-now', deadlineSort({ kind: 'without_delay' })),
    ]
    expect(order(rows, false)).toEqual(['DEMO-now', 'DEMO-late', 'DEMO-soon', 'DEMO-none'])
    expect(order(rows, true)).toEqual(['DEMO-soon', 'DEMO-late', 'DEMO-now', 'DEMO-none'])
  })

  it('a flag that is not set ("None")', () => {
    const rows = [row('DEMO-off', flagSort(false)), row('DEMO-on', flagSort(true))]
    expect(order(rows, false)).toEqual(['DEMO-on', 'DEMO-off'])
    expect(order(rows, true)).toEqual(['DEMO-on', 'DEMO-off'])
  })
})
