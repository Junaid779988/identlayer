import { Link, RowCard, StatusPill } from '@identlayer/ui'
import NextLink from 'next/link'
import { ConsoleTable, type ConsoleRow } from '@/components/console/DenseMode'
import { tableWords } from '@/components/console/dense'
import { dealTitle, type CommonT, type ConsoleT } from '@/components/console/parts'
import { formatDate } from '@/i18n/format'
import type { WaitingOnClientItem } from '@/server/usecases'

/*
 * The "Waiting on client" view of a console home (brief 7.1; definition in
 * core platform/console-views.ts): the brokerage console and the desk's
 * client console. Links start from the surface's base (/console or
 * /desk/console).
 */

function waitingStatus(t: ConsoleT, item: WaitingOnClientItem) {
  return item.started ? t('home.waiting.started') : t('home.waiting.notStarted')
}

/** Buyers and sellers with their link out, as row cards. Nothing here waits on the officer. */
export function WaitingList({ t, c, items, base }: { t: ConsoleT; c: CommonT; items: readonly WaitingOnClientItem[]; base: string }) {
  return (
    <ul className="flex flex-col gap-3" data-testid="waiting-on-client">
      {items.map((item) => (
        <li key={item.id}>
          <RowCard className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between md:gap-6" data-party={item.partyId}>
            <div className="flex min-w-0 flex-col gap-1">
              <p className="text-body font-medium text-ink">{dealTitle(t, c, item)}</p>
              <p className="text-label font-normal text-ink-2">{t(`home.waiting.side.${item.side === 'seller' ? 'seller' : 'buyer'}`, { name: item.partyName })}</p>
              <p className="text-caption font-normal text-ink-2">
                {item.linkSentAt === null ? t('home.waiting.noLink') : t('home.waiting.sent', { date: formatDate(item.linkSentAt) })}
                {item.linkExpiresAt === null ? '' : ` ${t('home.waiting.expires', { date: formatDate(item.linkExpiresAt) })}`}
              </p>
            </div>
            <div className="flex shrink-0 flex-wrap items-center gap-3 md:justify-end">
              <StatusPill size="sm" status="progress" label={waitingStatus(t, item)} />
              <Link asChild className="text-label">
                <NextLink href={`${base}/decisions/${encodeURIComponent(item.dealId)}`}>
                  {t('action.open')}
                  <span className="sr-only">{t('action.about', { what: item.partyName })}</span>
                </NextLink>
              </Link>
            </div>
          </RowCard>
        </li>
      ))}
    </ul>
  )
}

export function WaitingTable({ t, c, items, base }: { t: ConsoleT; c: CommonT; items: readonly WaitingOnClientItem[]; base: string }) {
  const rows: ConsoleRow[] = items.map((item) => ({
    id: item.id,
    cells: {
      deal: { node: <span className="font-medium">{dealTitle(t, c, item)}</span>, sort: dealTitle(t, c, item) },
      party: { node: item.partyName, sort: item.partyName },
      side: { node: t(`home.waiting.sideName.${item.side === 'seller' ? 'seller' : 'buyer'}`), sort: item.side },
      sent: { node: item.linkSentAt === null ? <span className="text-ink-2">{t('dense.none')}</span> : formatDate(item.linkSentAt), sort: item.linkSentAt ?? '' },
      expires: { node: item.linkExpiresAt === null ? <span className="text-ink-2">{t('dense.none')}</span> : formatDate(item.linkExpiresAt), sort: item.linkExpiresAt ?? '' },
      status: { node: <StatusPill size="sm" status="progress" label={waitingStatus(t, item)} />, sort: waitingStatus(t, item) },
      open: {
        node: (
          <Link asChild className="text-label">
            <NextLink href={`${base}/decisions/${encodeURIComponent(item.dealId)}`}>
              {t('action.open')}
              <span className="sr-only">{t('action.about', { what: item.partyName })}</span>
            </NextLink>
          </Link>
        ),
      },
    },
  }))
  return (
    <ConsoleTable
      testId="waiting-table"
      words={tableWords(t, t('home.views.waiting_on_client.caption'))}
      columns={[
        { id: 'deal', header: t('dense.queue.deal') },
        { id: 'party', header: t('home.waiting.columns.party') },
        { id: 'side', header: t('home.waiting.columns.side') },
        { id: 'sent', header: t('home.waiting.columns.sent'), mono: true },
        { id: 'expires', header: t('home.waiting.columns.expires'), mono: true },
        { id: 'status', header: t('home.waiting.columns.status') },
        { id: 'open', header: t('dense.queue.open'), sortable: false },
      ]}
      rows={rows}
    />
  )
}
