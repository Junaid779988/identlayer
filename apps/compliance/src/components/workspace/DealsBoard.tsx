'use client'

import { DataTable, PageHeader, StatusPill, cx, focusRing, type DataTableProps, type Status } from '@identlayer/ui'
import NextLink from 'next/link'
import { useState, useTransition, type ReactNode } from 'react'
import type { DealView } from '@identlayer/core'

/** One deal as the table shows it. Built on the server from the agent's own view of the deal, so it holds nothing the cards do not. */
export interface DealTableRow {
  dealId: string
  href: string
  title: string
  reference: string | null
  parties: string
  next: string
  waiting: string | null
  status: 'with_compliance' | 'cleared' | 'declined'
  statusLabel: string
  /** For sorting. Null for no price. */
  priceAed: number | null
  priceText: string
  startedAt: string
  startedText: string
}

export interface DealsBoardWords {
  title: string
  subtitle: string
  dense: string
  table: { caption: string; deal: string; reference: string; parties: string; next: string; status: string; price: string; started: string; sort: string; sortedAscending: string; sortedDescending: string; noReference: string }
  saveFailed: string
}

const PILL: Record<DealTableRow['status'], Status> = { with_compliance: 'progress', cleared: 'cleared', declined: 'declined' }

/**
 * The deals page header and its two views: cards, and the dense table (brief,
 * section 6.7: "Tables: dense mode only, for officers who prefer it (toggle
 * in the page header), built with TanStack Table, in mono for amounts and
 * IDs"). The choice is saved for this person (setDealViewAction) and the page
 * opens in it next time. The cards and the filters are rendered on the server
 * and passed in; the table is built here from the same deals.
 */
export function DealsBoard({
  words,
  action,
  initialView,
  filters,
  cards,
  rows,
  empty,
  saveView,
}: {
  words: DealsBoardWords
  action?: ReactNode
  initialView: DealView
  filters: ReactNode
  cards: ReactNode
  rows: DealTableRow[]
  /** Shown in place of both views when the filters leave nothing. */
  empty: ReactNode | null
  saveView: (view: DealView) => Promise<{ ok: boolean }>
}) {
  const [view, setView] = useState<DealView>(initialView)
  const [failed, setFailed] = useState(false)
  const [, startTransition] = useTransition()

  const choose = (dense: boolean) => {
    const next: DealView = dense ? 'table' : 'cards'
    setView(next)
    setFailed(false)
    startTransition(async () => {
      const result = await saveView(next).catch(() => ({ ok: false }))
      if (!result.ok) setFailed(true)
    })
  }

  const columns: DataTableProps<DealTableRow>['columns'] = [
    {
      id: 'deal',
      accessorFn: (row: DealTableRow) => row.title,
      header: words.table.deal,
      cell: ({ row }: { row: { original: DealTableRow } }) => (
        <NextLink href={row.original.href} className={cx('inline-flex min-h-8 items-center font-medium text-ink underline-offset-4 hover:underline', focusRing)}>
          {row.original.title}
        </NextLink>
      ),
    },
    {
      id: 'reference',
      accessorFn: (row: DealTableRow) => row.reference ?? '',
      header: words.table.reference,
      meta: { mono: true },
      cell: ({ row }: { row: { original: DealTableRow } }) => row.original.reference ?? <span className="font-sans text-ink-3">{words.table.noReference}</span>,
    },
    { id: 'parties', accessorFn: (row: DealTableRow) => row.parties, header: words.table.parties, enableSorting: false, cell: ({ row }: { row: { original: DealTableRow } }) => <span className="block max-w-64 truncate">{row.original.parties}</span> },
    {
      id: 'next',
      accessorFn: (row: DealTableRow) => row.next,
      header: words.table.next,
      enableSorting: false,
      cell: ({ row }: { row: { original: DealTableRow } }) => (
        <span className="flex flex-col">
          <span>{row.original.next}</span>
          {row.original.waiting !== null ? <span className="text-caption text-ink-2">{row.original.waiting}</span> : null}
        </span>
      ),
    },
    {
      id: 'status',
      accessorFn: (row: DealTableRow) => row.statusLabel,
      header: words.table.status,
      cell: ({ row }: { row: { original: DealTableRow } }) => <StatusPill size="sm" status={PILL[row.original.status]} label={row.original.statusLabel} />,
    },
    {
      id: 'price',
      accessorFn: (row: DealTableRow) => row.priceAed ?? -1,
      header: words.table.price,
      meta: { mono: true, align: 'end' },
      cell: ({ row }: { row: { original: DealTableRow } }) => row.original.priceText,
    },
    {
      id: 'started',
      accessorFn: (row: DealTableRow) => row.startedAt,
      header: words.table.started,
      meta: { mono: true },
      cell: ({ row }: { row: { original: DealTableRow } }) => row.original.startedText,
    },
  ]

  return (
    <div className="flex flex-col gap-12" data-view={view} data-testid="deals-board">
      <div className="flex flex-col gap-3">
        <PageHeader title={words.title} subtitle={words.subtitle} action={action} denseToggle={{ label: words.dense, checked: view === 'table', onCheckedChange: choose }} />
        {failed ? (
          <p role="status" className="text-caption text-ink-2">
            {words.saveFailed}
          </p>
        ) : null}
      </div>
      {filters}
      {empty !== null ? (
        empty
      ) : view === 'table' ? (
        <div data-testid="deal-table">
          <DataTable
            data={rows}
            columns={columns}
            caption={words.table.caption}
            labels={{ sort: words.table.sort, sortedAscending: words.table.sortedAscending, sortedDescending: words.table.sortedDescending }}
            getRowId={(row) => row.dealId}
            /* The scroll box must hold the headers' visually hidden sort words (position: absolute), or they push the whole page sideways on a phone. */
            className="relative"
          />
        </div>
      ) : (
        cards
      )}
    </div>
  )
}
