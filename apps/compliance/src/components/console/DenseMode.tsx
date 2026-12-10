'use client'

import { DataTable, PageHeader, type DataTableProps } from '@identlayer/ui'
import type { DealView } from '@identlayer/core'
import { createContext, useContext, useState, useTransition, type ReactNode } from 'react'

/**
 * Dense mode for the console's lists (brief 6.2: "The console is
 * keyboard-friendly and has a dense mode"; 6.7: "Tables: dense mode only, for
 * officers who prefer it (toggle in the page header), built with TanStack
 * Table, in mono for amounts and IDs").
 *
 * A screen wraps itself in DenseModeProvider, puts DenseHeader where its
 * PageHeader was, and gives each list a DenseSwitch with the row cards it
 * already had and a ConsoleTable built from the same rows. The cards and the
 * cells are rendered on the server, so the table holds nothing the cards do
 * not. The choice is saved for the person signed in (setConsoleViewAction)
 * and the screens open in it next time, on the console and the desk's client
 * console alike.
 */

type Mode = { dense: boolean; choose: (dense: boolean) => void; failed: boolean }

const DenseContext = createContext<Mode>({ dense: false, choose: () => undefined, failed: false })

export function DenseModeProvider({
  initialView,
  saveView,
  children,
}: {
  initialView: DealView
  /** Bound on the server to the surface; refuses anyone the surface's gate refuses. */
  saveView: (view: DealView) => Promise<{ ok: boolean }>
  children: ReactNode
}) {
  const [dense, setDense] = useState(initialView === 'table')
  const [failed, setFailed] = useState(false)
  const [, startTransition] = useTransition()
  const choose = (next: boolean) => {
    setDense(next)
    setFailed(false)
    startTransition(async () => {
      const result = await saveView(next ? 'table' : 'cards').catch(() => ({ ok: false }))
      if (!result.ok) setFailed(true)
    })
  }
  return <DenseContext.Provider value={{ dense, choose, failed }}>{children}</DenseContext.Provider>
}

/** The page header with the dense switch on its trailing side. */
export function DenseHeader({ title, subtitle, action, toggleLabel, saveFailed }: { title: ReactNode; subtitle?: ReactNode; action?: ReactNode; toggleLabel: string; saveFailed: string }) {
  const mode = useContext(DenseContext)
  return (
    <div className="flex flex-col gap-3" data-dense={mode.dense ? 'on' : 'off'}>
      <PageHeader title={title} subtitle={subtitle} action={action} denseToggle={{ label: toggleLabel, checked: mode.dense, onCheckedChange: mode.choose }} />
      {mode.failed ? (
        <p role="status" className="text-caption text-ink-2">
          {saveFailed}
        </p>
      ) : null}
    </div>
  )
}

/** The row cards, or the dense table, as the person chose. */
export function DenseSwitch({ cards, table }: { cards: ReactNode; table: ReactNode }) {
  return <>{useContext(DenseContext).dense ? table : cards}</>
}

/** One cell: what it shows (rendered on the server) and the value it sorts by. */
export type ConsoleCell = { node: ReactNode; sort?: string | number }

export type ConsoleColumn = {
  id: string
  header: string
  /** Mono face with tabular figures, for amounts, ids and dates (brief 6.7). */
  mono?: boolean
  align?: 'start' | 'end'
  /** False for cells whose order means nothing, such as a link. */
  sortable?: boolean
}

export type ConsoleRow = { id: string; cells: Record<string, ConsoleCell> }

export type ConsoleTableWords = { caption: string; sort: string; sortedAscending: string; sortedDescending: string }

/** The console's dense table: TanStack Table through the design system's DataTable. */
export function ConsoleTable({ columns, rows, words, testId }: { columns: readonly ConsoleColumn[]; rows: readonly ConsoleRow[]; words: ConsoleTableWords; testId: string }) {
  const defs: DataTableProps<ConsoleRow>['columns'] = columns.map((column) => ({
    id: column.id,
    header: column.header,
    accessorFn: (row: ConsoleRow) => row.cells[column.id]?.sort ?? '',
    enableSorting: column.sortable !== false,
    sortUndefined: 'last' as const,
    meta: { mono: column.mono === true, align: column.align ?? 'start' },
    cell: ({ row }: { row: { original: ConsoleRow } }) => row.original.cells[column.id]?.node ?? null,
  }))
  return (
    <div data-testid={testId} data-view="table">
      <DataTable
        data={rows}
        columns={defs}
        caption={words.caption}
        labels={{ sort: words.sort, sortedAscending: words.sortedAscending, sortedDescending: words.sortedDescending }}
        getRowId={(row) => row.id}
        /* The scroll box must hold the headers' visually hidden sort words (position: absolute), or they push the page sideways on a phone. */
        className="relative"
      />
    </div>
  )
}
