'use client'

import {
  flexRender,
  getCoreRowModel,
  getSortedRowModel,
  useReactTable,
  type ColumnDef,
  type SortingState,
} from '@tanstack/react-table'
import { ArrowDown, ArrowRight, ArrowUp, ChevronsUpDown } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { cx, focusRing } from './cx'
import { ICON_SIZE } from './icons'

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
  /**
   * Shown above the table while some of its columns are out of view and the
   * box scrolls sideways (on a phone), for example "Scroll sideways for more
   * columns". Without it no hint is shown.
   */
  moreColumns?: string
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

/**
 * True while a sideways scroll box hides columns at its trailing edge: it is
 * wider inside than out, and not scrolled to the end. `scrollStart` is the
 * distance scrolled from the leading edge (negative in right-to-left, so its
 * size is used). A pixel of rounding is allowed either way.
 */
export function hidesColumns(box: { scrollWidth: number; clientWidth: number; scrollStart: number }): boolean {
  return box.scrollWidth - box.clientWidth > 1 && Math.abs(box.scrollStart) + box.clientWidth < box.scrollWidth - 1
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

  /* Whether columns are out of view, measured in the browser (none on the server's first render). */
  const box = useRef<HTMLDivElement>(null)
  const [overflows, setOverflows] = useState(false)
  const [hidden, setHidden] = useState(false)
  useEffect(() => {
    const element = box.current
    if (element === null || labels.moreColumns === undefined) return
    const measure = () => {
      setOverflows(element.scrollWidth - element.clientWidth > 1)
      setHidden(hidesColumns({ scrollWidth: element.scrollWidth, clientWidth: element.clientWidth, scrollStart: element.scrollLeft }))
    }
    measure()
    element.addEventListener('scroll', measure, { passive: true })
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure)
    observer?.observe(element)
    return () => {
      element.removeEventListener('scroll', measure)
      observer?.disconnect()
    }
  }, [labels.moreColumns, rows.length])

  const scroller = (
    <div
      ref={box}
      /* A box that scrolls must be reachable by keyboard to scroll it (WCAG 2.1.1); it is named by the table's caption. */
      {...(overflows ? { tabIndex: 0, role: 'region', 'aria-label': caption } : {})}
      data-overflows={overflows ? 'true' : 'false'}
      className={cx('overflow-x-auto rounded-row border border-line bg-canvas', focusRing, className)}
    >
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
                        <Icon aria-hidden size={ICON_SIZE.inline} strokeWidth={1.75} className={sorted ? 'text-cobalt-600' : 'text-ink-3'} />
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
                      {flexRender(cell.column.columnDef.cell, cell.getContext())}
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

  if (labels.moreColumns === undefined) return scroller
  return (
    <div className="flex flex-col gap-2">
      {/* Kept in the layout while the box overflows, so scrolling to the end does not move the table. */}
      {overflows ? (
        <p data-testid="more-columns" className={cx('flex items-center gap-2 text-caption text-ink-2', !hidden && 'invisible')} aria-hidden={!hidden}>
          <ArrowRight aria-hidden size={ICON_SIZE.inline} strokeWidth={1.75} className="text-cobalt-600" />
          {labels.moreColumns}
        </p>
      ) : null}
      {scroller}
    </div>
  )
}
