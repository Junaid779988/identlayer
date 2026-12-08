'use client'

import {
  flexRender,
  getCoreRowModel,
  getSortedRowModel,
  useReactTable,
  type ColumnDef,
  type SortingState,
} from '@tanstack/react-table'
import { ArrowDown, ArrowUp, ChevronsUpDown } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { cx, focusRing } from './cx'

/** Put this in a column's meta to control its look. */
export type DataTableColumnMeta = {
  /** Mono face with tabular figures, for amounts, ids and hashes. */
  mono?: boolean
  /** Amounts sit at the trailing edge. */
  align?: 'start' | 'end'
}

export type DataTableLabels = {
  /** Read out on a sortable header that is not sorted, for example "Sort". */
  sort: string
  /** For example "Sorted ascending. Sort descending." */
  sortedAscending: string
  /** For example "Sorted descending. Clear sorting." */
  sortedDescending: string
}

export type DataTableProps<T> = {
  data: readonly T[]
  // TanStack columns carry their own value type, so the second parameter stays open.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  columns: ColumnDef<T, any>[]
  /** Names the table. Rendered as a visually hidden caption. */
  caption: string
  labels: DataTableLabels
  getRowId?: (row: T, index: number) => string
  /** Shown in place of rows when there are none. */
  empty?: ReactNode
  sorting?: SortingState
  onSortingChange?: (sorting: SortingState) => void
  initialSorting?: SortingState
  className?: string
}

function metaOf(meta: unknown): DataTableColumnMeta {
  return (meta ?? {}) as DataTableColumnMeta
}

/**
 * Dense mode only (brief 6.7): the table officers can switch to from the page
 * header. Sortable headers are real buttons and report their state.
 */
export function DataTable<T>({
  data,
  columns,
  caption,
  labels,
  getRowId,
  empty,
  sorting: controlled,
  onSortingChange,
  initialSorting = [],
  className,
}: DataTableProps<T>) {
  const [own, setOwn] = useState<SortingState>(initialSorting)
  const sorting = controlled ?? own

  const table = useReactTable<T>({
    data: data as T[],
    columns,
    state: { sorting },
    onSortingChange: (updater) => {
      const next = typeof updater === 'function' ? updater(sorting) : updater
      if (controlled === undefined) setOwn(next)
      onSortingChange?.(next)
    },
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    ...(getRowId ? { getRowId: (row: T, index: number) => getRowId(row, index) } : {}),
  })

  const rows = table.getRowModel().rows
  const columnCount = table.getVisibleLeafColumns().length

  return (
    <div className={cx('overflow-x-auto rounded-row border border-line bg-canvas', className)}>
      <table className="w-full border-collapse text-label font-normal text-ink">
        <caption className="sr-only">{caption}</caption>
        <thead>
          {table.getHeaderGroups().map((group) => (
            <tr key={group.id} className="border-b border-line">
              {group.headers.map((header) => {
                const meta = metaOf(header.column.columnDef.meta)
                const sorted = header.column.getIsSorted()
                const canSort = header.column.getCanSort()
                const content = header.isPlaceholder
                  ? null
                  : flexRender(header.column.columnDef.header, header.getContext())
                const Icon = sorted === 'asc' ? ArrowUp : sorted === 'desc' ? ArrowDown : ChevronsUpDown
                return (
                  <th
                    key={header.id}
                    scope="col"
                    colSpan={header.colSpan}
                    aria-sort={sorted === 'asc' ? 'ascending' : sorted === 'desc' ? 'descending' : canSort ? 'none' : undefined}
                    className={cx(
                      'h-10 px-3 text-caption whitespace-nowrap text-ink-2',
                      meta.align === 'end' ? 'text-end' : 'text-start',
                    )}
                  >
                    {canSort ? (
                      <button
                        type="button"
                        onClick={header.column.getToggleSortingHandler()}
                        title={sorted === 'asc' ? labels.sortedAscending : sorted === 'desc' ? labels.sortedDescending : labels.sort}
                        className={cx(
                          'inline-flex h-8 items-center gap-1 rounded-[6px] transition-colors duration-150 hover:text-ink',
                          meta.align === 'end' && 'flex-row-reverse',
                          sorted && 'text-ink',
                          focusRing,
                        )}
                      >
                        {content}
                        <Icon aria-hidden size={16} strokeWidth={1.75} className={sorted ? 'text-cobalt-600' : 'text-ink-3'} />
                        <span className="sr-only">
                          {sorted === 'asc' ? labels.sortedAscending : sorted === 'desc' ? labels.sortedDescending : labels.sort}
                        </span>
                      </button>
                    ) : (
                      content
                    )}
                  </th>
                )
              })}
            </tr>
          ))}
        </thead>
        <tbody>
          {rows.length === 0 ? (
            <tr>
              <td colSpan={columnCount} className="px-3 py-8 text-center text-ink-2">
                {empty}
              </td>
            </tr>
          ) : (
            rows.map((row) => (
              <tr
                key={row.id}
                className="border-b border-line transition-colors duration-150 last:border-b-0 hover:bg-mist"
              >
                {row.getVisibleCells().map((cell) => {
                  const meta = metaOf(cell.column.columnDef.meta)
                  return (
                    <td
                      key={cell.id}
                      className={cx(
                        'h-10 px-3 py-1 align-middle',
                        meta.align === 'end' ? 'text-end' : 'text-start',
                        meta.mono && 'font-mono whitespace-nowrap tabular-nums',
                      )}
                    >
                      {/* Mono identifiers and amounts keep their reading order in both scripts. */}
                      {meta.mono ? (
                        <span dir="ltr" className="inline-block">
                          {flexRender(cell.column.columnDef.cell, cell.getContext())}
                        </span>
                      ) : (
                        flexRender(cell.column.columnDef.cell, cell.getContext())
                      )}
                    </td>
                  )
                })}
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  )
}
