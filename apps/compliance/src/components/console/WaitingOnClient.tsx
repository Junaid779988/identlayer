import { Link, RowCard, StatusPill } from '@identlayer/ui'
import NextLink from 'next/link'
import { ConsoleTable, type ConsoleRow } from '@/components/console/DenseMode'
import { tableWords } from '@/components/console/dense'
import { dealTitle, type CommonT, type ConsoleT } from '@/components/console/parts'
import { formatDate } from '@/i18n/format'
import type { WaitingOnClientItem } from '@/server/usecases'
import type { SectorNouns } from './sectorNouns'

/*
 * The "Waiting on client" view of a console home (brief 7.1; definition in
 * core platform/console-views.ts): the brokerage console and the desk's
 * client console. Links start from the surface's base (/console or
 * /desk/console). With `nouns` (sectorNouns, desk pass) a dealer or provider
 * client reads its own words: customers or clients on sales or engagements,
 * never buyers and sellers on deals. Without, the brokerage's words.
 */

function words(t: ConsoleT, c: CommonT, nouns: SectorNouns | undefined) {
  return {
    title: (item: WaitingOnClientItem) => (nouns === undefined ? dealTitle(t, c, item) : nouns.title(item)),
    party: (item: WaitingOnClientItem) => (nouns === undefined ? t(`home.waiting.side.${item.side === 'seller' ? 'seller' : 'buyer'}`, { name: item.partyName }) : nouns.waiting.party(item.side, item.partyName)),
    role: (item: WaitingOnClientItem) => (nouns === undefined ? t(`home.waiting.sideName.${item.side === 'seller' ? 'seller' : 'buyer'}`) : nouns.waiting.role(item.side)),
    roleColumn: nouns === undefined ? t('home.waiting.columns.side') : nouns.waiting.roleColumn,
    recordColumn: nouns === undefined ? t('dense.queue.deal') : nouns.record,
    caption: nouns === undefined ? t('home.views.waiting_on_client.caption') : nouns.waiting.caption,
  }
}

function waitingStatus(t: ConsoleT, item: WaitingOnClientItem) {
  return item.started ? t('home.waiting.started') : t('home.waiting.notStarted')
}

/** Buyers and sellers with their link out, as row cards. Nothing here waits on the officer. */
export function WaitingList({ t, c, items, base, nouns }: { t: ConsoleT; c: CommonT; items: readonly WaitingOnClientItem[]; base: string; nouns?: SectorNouns }) {
  const w = words(t, c, nouns)
  return (
    <ul className="flex flex-col gap-6" data-testid="waiting-on-client">
      {items.map((item) => (
        <li key={item.id}>
          <RowCard className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between md:gap-6" data-party={item.partyId}>
            <div className="flex min-w-0 flex-col gap-1">
              <p className="text-body font-medium text-ink">{w.title(item)}</p>
              <p className="text-label font-normal text-ink-2">{w.party(item)}</p>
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

export function WaitingTable({ t, c, items, base, nouns }: { t: ConsoleT; c: CommonT; items: readonly WaitingOnClientItem[]; base: string; nouns?: SectorNouns }) {
  const w = words(t, c, nouns)
  const rows: ConsoleRow[] = items.map((item) => ({
    id: item.id,
    cells: {
      deal: { node: <span className="font-medium">{w.title(item)}</span>, sort: w.title(item) },
      party: { node: item.partyName, sort: item.partyName },
      side: { node: w.role(item), sort: item.side },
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
      words={tableWords(t, w.caption)}
      columns={[
        { id: 'deal', header: w.recordColumn },
        { id: 'party', header: t('home.waiting.columns.party') },
        { id: 'side', header: w.roleColumn },
        { id: 'sent', header: t('home.waiting.columns.sent'), mono: true },
        { id: 'expires', header: t('home.waiting.columns.expires'), mono: true },
        { id: 'status', header: t('home.waiting.columns.status') },
        { id: 'open', header: t('dense.queue.open'), sortable: false },
      ]}
      rows={rows}
    />
  )
}
