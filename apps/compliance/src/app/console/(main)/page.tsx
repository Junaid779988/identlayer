import { CONSOLE_QUEUE_VIEWS, consoleGreeting, reportsReady, type ConsoleQueueView } from '@identlayer/core'
import { Button, EmptyState, FilesIllustration, Link, SummaryCard } from '@identlayer/ui'
import { getTranslations } from 'next-intl/server'
import NextLink from 'next/link'
import { Plus } from 'lucide-react'
import { OfficerApprovalNotice } from '@/components/account/OfficerApprovalNotice'
import { FilterLinks, QueueList, Section } from '@/components/console/parts'
import { DenseHeader, DenseModeProvider } from '@/components/console/DenseMode'
import { consoleViewFor, DenseSwitch, saveConsoleView } from '@/components/console/dense'
import { QueueTable } from '@/components/console/queueTable'
import { WaitingList, WaitingTable } from '@/components/console/WaitingOnClient'
import { consoleScope } from '@/app/console/scope'
import { plural } from '@/i18n/format'
import { getPageContext } from '@/server/context'
import { consoleHomeForOfficer, officerApprovalForOrg, type QueueItem } from '@/server/usecases'
import { sectorPage } from '@/app/console/rail'

/** Who sees "New deal" on the console home: the console's people who may start a deal (brief 5). */
const NEW_DEAL_ROLES: ReadonlySet<string> = new Set(['officer', 'deputy_officer', 'owner'])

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
  await sectorPage('/console')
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
  /* Brief 7.1: the third card is "Reports ready", so its figure counts ready reports only; drafts are named under it (core reportsReady, shared with the desk's client console). */
  const reports = reportsReady(queue)
  /* Brief 7.1: "Good morning, Sara", by the clock in Dubai, whatever the server's time zone (core consoleGreeting). */
  const greeting = consoleGreeting(page.ctx.now, page.user.displayName)
  const items: Record<Exclude<View, 'waiting_on_client'>, QueueItem[]> = { all: queue, today: home.today, this_week: home.thisWeek }
  const count = (value: View) => (value === 'waiting_on_client' ? home.waitingOnClient.length : items[value].length)
  const href = (value: View) => (value === 'all' ? '/console#queue' : `/console?view=${value}#queue`)
  const todayKinds = (['report', 'match_review', 'decision_needed', 'identity_failed', 'reassessment_needed'] as const)
    .map((kind) => ({ kind, n: home.today.filter((item) => item.kind === kind).length }))
    .filter((row) => row.n > 0)

  return (
    <DenseModeProvider initialView={listView} saveView={saveConsoleView(scope)}>
      <div className="flex flex-col gap-16">
        <DenseHeader
          title={greeting.name === null ? t(`home.greetingPlain.${greeting.part}`) : t(`home.greeting.${greeting.part}`, { name: greeting.name })}
          /* Brief 7.1: "Four things need you today". The count is the Today view's (reports to file without delay, and anything due today or past its date in Dubai), the figure on the "Due today" card; up to nine is written as a word. */
          subtitle={t('home.subtitle', plural(home.today.length))}
          action={
            /* Brief 7.1 and 6.5: "New deal" is the header's primary action, on the trailing side. Brief 5: officers, deputies and the owner of a brokerage create deals; it opens the workspace's new deal wizard, with its own gates. */
            NEW_DEAL_ROLES.has(page.user.role) && page.user.orgType === 'brokerage' ? (
              <Button asChild data-testid="header-new-deal">
                <NextLink href="/app/deals/new">
                  <Plus aria-hidden size={20} strokeWidth={1.75} className="shrink-0" />
                  {t('home.newDeal')}
                </NextLink>
              </Button>
            ) : undefined
          }
          toggleLabel={t('dense.toggle')}
          saveFailed={t('dense.notSaved')}
        />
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
          <SummaryCard
            className="md:col-span-3 xl:col-span-2"
            tone="lagoon"
            label={t('home.summary.reports')}
            figure={plural(reports.ready).n}
            note={t('home.summary.reportsDrafts', plural(reports.drafts))}
            data-testid="summary-reports"
            data-ready={reports.ready}
            data-drafts={reports.drafts}
          />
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
                  cards={<WaitingList t={t} c={c} items={home.waitingOnClient} base={scope.base} />}
                  table={<WaitingTable t={t} c={c} items={home.waitingOnClient} base={scope.base} />}
                />
              )
            ) : items[view].length === 0 ? (
              <EmptyState illustration={<FilesIllustration />} message={view === 'all' ? t('home.empty') : t(`home.views.${view}.empty`)} />
            ) : (
              <DenseSwitch
                view={listView}
                cards={<QueueList t={t} c={c} returnPath="/console" items={view === 'all' ? queue.slice(0, HOME_QUEUE_LENGTH) : items[view]} />}
                table={<QueueTable t={t} c={c} returnPath="/console" items={view === 'all' ? queue.slice(0, HOME_QUEUE_LENGTH) : items[view]} caption={t(`home.views.${view}.caption`)} />}
              />
            )}
          </div>
        </Section>
      </div>
    </DenseModeProvider>
  )
}
