/**
 * The console's dense table (console pass, 10 December 2026): empty values
 * sort last in both directions, and the switch renders one view only, so a
 * list's rows are sent to the browser once.
 */
import { renderToString } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { ConsoleTable, consoleSortValue, type ConsoleRow } from './DenseMode'
import fs from 'node:fs'
import path from 'node:path'

const words = { caption: 'Demo rows', sort: 'Sort', sortedAscending: 'Sorted ascending', sortedDescending: 'Sorted descending', moreColumns: 'Scroll sideways for more columns' }
const row = (id: string, name: string | undefined, amount: number | undefined): ConsoleRow => ({
  id,
  cells: { name: { node: `name-${id}`, ...(name === undefined ? {} : { sort: name }) }, amount: { node: `amount-${id}`, ...(amount === undefined ? {} : { sort: amount }) } },
})
const rows = [row('a', 'Demo Bravo', 3), row('b', '', undefined), row('c', 'Demo Alpha', 1), row('d', undefined, 2), row('e', 'Demo Charlie', undefined)]
const order = (html: string) => [...html.matchAll(/name-([a-e])/g)].map((match) => match[1])

function render(id: string, desc: boolean): string {
  return renderToString(<ConsoleTable testId="demo" words={words} columns={[{ id: 'name', header: 'Name' }, { id: 'amount', header: 'Amount', mono: true }]} rows={rows} initialSorting={[{ id, desc }]} />)
}

describe('dense table', () => {
  it('treats no sort value and an empty string as empty', () => {
    expect(consoleSortValue(undefined)).toBeUndefined()
    expect(consoleSortValue({ node: null, sort: '' })).toBeUndefined()
    expect(consoleSortValue({ node: null })).toBeUndefined()
    expect(consoleSortValue({ node: null, sort: 0 })).toBe(0)
  })

  it('sorts empty values last, ascending and descending', () => {
    expect(order(render('name', false)).slice(0, 3)).toEqual(['c', 'a', 'e'])
    expect(order(render('name', false)).slice(3).sort()).toEqual(['b', 'd'])
    expect(order(render('name', true)).slice(0, 3)).toEqual(['e', 'a', 'c'])
    expect(order(render('name', true)).slice(3).sort()).toEqual(['b', 'd'])
    expect(order(render('amount', false)).slice(0, 3)).toEqual(['c', 'd', 'a'])
    expect(order(render('amount', true)).slice(0, 3)).toEqual(['a', 'd', 'c'])
    expect(order(render('amount', true)).slice(3).sort()).toEqual(['b', 'e'])
  })

  it('renders each list once: the switch is a server component that renders only the chosen view', () => {
    const source = fs.readFileSync(path.join(import.meta.dirname, 'dense.tsx'), 'utf8')
    expect(source).toMatch(/export async function DenseSwitch\(\{ view, cards, table \}/)
    expect(source).toContain("{view === 'table' ? table : cards}")
    /* No client component takes both views any more. */
    const client = fs.readFileSync(path.join(import.meta.dirname, 'DenseMode.tsx'), 'utf8')
    expect(client).not.toMatch(/function DenseSwitch/)
  })
})
