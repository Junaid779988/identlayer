import { CONSOLE_QUEUE_VIEWS, type ConsoleQueueView } from '@identlayer/core'
import { EmptyState, FilesIllustration, Link, RowCard, StatusPill, SummaryCard } from '@identlayer/ui'
import { getTranslations } from 'next-intl/server'
import NextLink from 'next/link'
import { OfficerApprovalNotice } from '@/components/account/OfficerApprovalNotice'
import { dealTitle, FilterLinks, QueueList, Section, type CommonT, type ConsoleT } from '@/components/console/parts'
import { ConsoleTable, DenseHeader, DenseModeProvider, type ConsoleRow } from '@/components/console/DenseMode'
import { consoleViewFor, DenseSwitch, saveConsoleView, tableWords } from '@/components/console/dense'
import { QueueTable } from '@/components/console/queueTable'
import { consoleScope } from '@/app/console/scope'
import { formatDate, plural } from '@/i18n/format'
import { getPageContext } from '@/server/context'
import { consoleHomeForOfficer, officerApprovalForOrg, type QueueItem, type WaitingOnClientItem } from '@/server/usecases'

/** How many queue items the home page shows before it points to the full queue. */
const HOME_QUEUE_LENGTH = 6

type View = 'all' | ConsoleQueueView

/**
 * The console home (brief 7.1). The queue's views, Today, This week and
 * Waiting on client, and "Cleared this week" are defined in
 * packages/core/src/platform/console-views.ts; each view's definition is
 * also the line under the view links.
 */
export default async function ConsoleHome({ searchParams }: { searchParams: Promise<{ view?: string | string[] }> }) {
  const page = await getPageContext('console')
  if (page === null) return null
  const home = await consoleHomeForOfficer(page.ctx)
  const approval = await officerApprovalForOrg(page.ctx).catch(() => null)
  const scope = await consoleScope(page.ctx)
  const listView = await consoleViewFor(scope)
  const t = await getTranslations('console')
  const c = await getTranslations('common')

  const asked = (await searchParams).view
  const view: View = (CONSOLE_QUEUE_VIEWS as readonly string[]).includes(String(asked)) ? (asked as ConsoleQueueView) : 'all'
  const { queue } = home
  const reports = queue.filter((item) => item.kind === 'report').length
  const items: Record<Exclude<View, 'waiting_on_client'>, QueueItem[]> = { all: queue, today: home.today, this_week: home.thisWeek }
  const count = (value: View) => (value === 'waiting_on_client' ? home.waitingOnClient.length : items[value].length)
  const href = (value: View) => (value === 'all' ? '/console#queue' : `/console?view=${value}#queue`)
  const todayKinds = (['report', 'match_review', 'decision_needed', 'identity_failed'] as const)
    .map((kind) => ({ kind, n: home.today.filter((item) => item.kind === kind).length }))
    .filter((row) => row.n > 0)

  return (
    <DenseModeProvider initialView={listView} saveView={saveConsoleView(scope)}>
      <div className="flex flex-col gap-8">
        <DenseHeader title={t('home.greeting', { name: page.user.displayName })} subtitle={t('home.subtitle', plural(queue.length))} toggleLabel={t('dense.toggle')} saveFailed={t('dense.notSaved')} />
        <OfficerApprovalNotice status={approval?.status ?? null} />
        {page.user.role === 'owner' ? <p className="text-body text-ink-2">{t('home.readOnly')}</p> : null}
        {/* 8 + 2 + 2 of twelve columns on a wide screen (brief 7.1), 6 + 3 + 3 below it: never identical tiles (brief 6.5). */}
        <div className="grid gap-6 md:grid-cols-12">
          <SummaryCard className="md:col-span-6 xl:col-span-8" tone="hold" label={t('home.summary.urgent')} figure={plural(home.today.length).n} data-testid="summary-urgent">
            {todayKinds.length > 0 ? (
              <ul className="flex flex-col gap-1 text-body" data-testid="summary-urgent-lines">
                {todayKinds.map((row) => (
                  <li key={row.kind}>{t(`home.todayLine.${row.kind}`, plural(row.n))}</li>
                ))}
              </ul>
            ) : null}
          </SummaryCard>
          <SummaryCard className="md:col-span-3 xl:col-span-2" tone="cleared" label={t('home.summary.cleared')} figure={plural(home.clearedThisWeek).n} data-testid="summary-cleared" />
          <SummaryCard className="md:col-span-3 xl:col-span-2" tone="lagoon" label={t('home.summary.reports')} figure={plural(reports).n} data-testid="summary-reports" />
        </div>
        <Section
          id="queue"
          title={t('home.queue')}
          description={t(`home.views.${view}.definition`)}
          action={
            view === 'all' && queue.length > HOME_QUEUE_LENGTH ? (
              <Link asChild className="text-label">
                <NextLink href="/console/queue">{t('home.seeAll', plural(queue.length))}</NextLink>
              </Link>
            ) : undefined
          }
        >
          <FilterLinks
            label={t('home.views.label')}
            items={(['all', ...CONSOLE_QUEUE_VIEWS] as const).map((value) => ({ href: href(value), label: t(`home.views.${value}.label`), count: count(value), current: view === value }))}
          />
          <div data-testid="home-view" data-view={view}>
            {view === 'waiting_on_client' ? (
              home.waitingOnClient.length === 0 ? (
                <EmptyState illustration={<FilesIllustration />} message={t('home.views.waiting_on_client.empty')} />
              ) : (
                <DenseSwitch
                  view={listView}
                  cards={<WaitingList t={t} c={c} items={home.waitingOnClient} />}
                  table={<WaitingTable t={t} c={c} items={home.waitingOnClient} />}
                />
              )
            ) : items[view].length === 0 ? (
              <EmptyState illustration={<FilesIllustration />} message={view === 'all' ? t('home.empty') : t(`home.views.${view}.empty`)} />
            ) : (
              <DenseSwitch
                view={listView}
                cards={<QueueList t={t} c={c} items={view === 'all' ? queue.slice(0, HOME_QUEUE_LENGTH) : items[view]} />}
                table={<QueueTable t={t} c={c} items={view === 'all' ? queue.slice(0, HOME_QUEUE_LENGTH) : items[view]} caption={t(`home.views.${view}.caption`)} />}
              />
            )}
          </div>
        </Section>
      </div>
    </DenseModeProvider>
  )
}

function waitingStatus(t: ConsoleT, item: WaitingOnClientItem) {
  return item.started ? t('home.waiting.started') : t('home.waiting.notStarted')
}

/** Buyers and sellers with their link out, as row cards. Nothing here waits on the officer. */
function WaitingList({ t, c, items }: { t: ConsoleT; c: CommonT; items: readonly WaitingOnClientItem[] }) {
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
                <NextLink href={`/console/decisions/${encodeURIComponent(item.dealId)}`}>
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

function WaitingTable({ t, c, items }: { t: ConsoleT; c: CommonT; items: readonly WaitingOnClientItem[] }) {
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
            <NextLink href={`/console/decisions/${encodeURIComponent(item.dealId)}`}>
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
