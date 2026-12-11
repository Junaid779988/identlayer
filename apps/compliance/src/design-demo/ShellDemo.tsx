'use client'

import {
  AppShell,
  ArcsIllustration,
  Button,
  DataTable,
  DeadlineChip,
  EmptyState,
  FilesIllustration,
  OrbitIllustration,
  OverlapIllustration,
  PageHeader,
  StatusPill,
  SummaryCard,
  Tabs,
  TabsIllustration,
  type DataTableProps,
  type RailSection,
} from '@identlayer/ui'
import { Briefcase, Building2, FileText, Gavel, House, Plus, ScrollText, Users } from 'lucide-react'
import { useState } from 'react'
import { QUEUE, type QueueItem } from './data'
import { messages as t } from './messages'
import { Grid, Section, Specimen, Sub } from './parts'
import { QueueRow } from './QueueRow'

const icon = { size: 20, strokeWidth: 1.75, 'aria-hidden': true } as const

export function ShellDemo() {
  const s = t.shell
  const [dense, setDense] = useState(false)

  const sections: RailSection[] = [
    {
      id: 'console',
      items: [
        { id: 'home', label: s.rail.home, href: '#shell', icon: <House {...icon} />, active: true },
        { id: 'decisions', label: s.rail.decisions, href: '#shell', icon: <Gavel {...icon} />, count: 4 },
        { id: 'reports', label: s.rail.reports, href: '#shell', icon: <FileText {...icon} />, count: 3 },
        { id: 'audit', label: s.rail.audit, href: '#shell', icon: <ScrollText {...icon} /> },
      ],
    },
    {
      id: 'real-estate',
      label: t.sector.lagoon,
      sector: 'lagoon',
      items: [
        { id: 'deals', label: s.rail.deals, href: '#shell', icon: <Briefcase {...icon} /> },
        { id: 'parties', label: s.rail.parties, href: '#shell', icon: <Users {...icon} /> },
      ],
    },
    {
      id: 'corporate',
      label: t.sector.iris,
      sector: 'iris',
      items: [{ id: 'clients', label: s.rail.clients, href: '#shell', icon: <Building2 {...icon} /> }],
    },
  ]

  const columns: DataTableProps<QueueItem>['columns'] = [
    { accessorKey: 'ref', header: s.table.ref, meta: { mono: true } },
    { id: 'deal', accessorFn: (row: QueueItem) => t.queue[row.key].title, header: s.table.deal },
    { accessorKey: 'party', header: s.table.party },
    {
      accessorKey: 'status',
      header: s.table.status,
      cell: ({ row }: { row: { original: QueueItem } }) => (
        <StatusPill size="sm" status={row.original.status} label={t.statusName[row.original.status]} />
      ),
    },
    { accessorKey: 'amount', header: s.table.amount, meta: { mono: true, align: 'end' }, enableSorting: false },
    {
      accessorKey: 'days',
      header: s.table.due,
      cell: ({ row }: { row: { original: QueueItem } }) => (
        <DeadlineChip businessDaysRemaining={row.original.days} label={t.queue[row.original.key].due} />
      ),
    },
  ]

  const today = QUEUE.slice(0, 4)
  const queue = dense ? (
    <DataTable
      data={today}
      columns={columns}
      caption={s.table.caption}
      labels={{ sort: s.table.sort, sortedAscending: s.table.sortedAscending, sortedDescending: s.table.sortedDescending }}
      getRowId={(row) => row.ref}
      initialSorting={[{ id: 'days', desc: false }]}
    />
  ) : (
    <div className="flex flex-col gap-3">
      {today.map((item) => (
        <QueueRow key={item.key} t={t} item={item} />
      ))}
    </div>
  )

  return (
    <Section id="shell" title={s.title} intro={s.intro}>
      {/* The shell is built to fill the window. Here it is held in a frame, so its full-height rules are relaxed. */}
      <div className="overflow-hidden rounded-index border border-line [&_aside]:h-auto [&>div]:min-h-0">
        <AppShell
          brand={<span className="text-card text-ink">{s.brand}</span>}
          brandCollapsed={<span className="text-card text-ink">i</span>}
          sections={sections}
          labels={s.labels}
          railFooter={
            <div className="flex flex-col px-3">
              <span className="text-label text-ink">{s.user}</span>
              <span className="text-caption font-normal text-ink-2">{s.role}</span>
            </div>
          }
        >
          <div className="flex flex-col gap-12">
            <PageHeader
              title={s.greeting}
              subtitle={s.subtitle}
              action={<Button icon={<Plus {...icon} />}>{t.action.newDeal}</Button>}
              denseToggle={{ label: s.dense, checked: dense, onCheckedChange: setDense }}
            />
            {/* The console home's row (brief 7.1): Due today, Cleared this week and Reports ready, 8 + 2 + 2 on a wide screen and 6 + 3 + 3 below it, as on /console. */}
            <div className="grid grid-cols-1 gap-6 md:grid-cols-12" data-testid="shell-summary">
              <SummaryCard tone="hold" label={t.cards.summary.due.label} className="md:col-span-6 xl:col-span-8">
                <ul className="flex flex-col gap-1 text-card">
                  {t.cards.summary.due.lines.map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
              </SummaryCard>
              <SummaryCard tone="cleared" label={t.cards.summary.cleared.label} figure="18" className="md:col-span-3 xl:col-span-2" />
              <SummaryCard tone="lagoon" label={t.cards.summary.reports.label} figure="3" note={t.cards.summary.drafts} className="md:col-span-3 xl:col-span-2" />
            </div>
            <div className="flex flex-col gap-4">
              <h3 className="text-section text-ink">{s.queue}</h3>
              <Tabs
                label={t.layers.tabsLabel}
                tabs={[
                  { value: 'today', label: t.layers.tabToday, count: 4, content: queue },
                  {
                    value: 'week',
                    label: t.layers.tabWeek,
                    count: 5,
                    content: (
                      <div className="flex flex-col gap-3">
                        {QUEUE.map((item) => (
                          <QueueRow key={item.key} t={t} item={item} />
                        ))}
                      </div>
                    ),
                  },
                  {
                    value: 'waiting',
                    label: t.layers.tabWaiting,
                    count: 0,
                    content: <EmptyState illustration={<ArcsIllustration />} message={s.empty.waiting} />,
                  },
                  { value: 'archived', label: t.layers.tabArchived, disabled: true },
                ]}
              />
            </div>
          </div>
        </AppShell>
      </div>

      <Sub title={s.emptyHeading} note={s.emptyNote}>
        <Grid className="gap-y-8">
          <Specimen label={s.emptyRegular} className="items-stretch lg:col-span-7">
            <div className="rounded-index border border-line bg-canvas" data-testid="empty-regular">
              <EmptyState
                illustration={<FilesIllustration />}
                message={s.empty.deals}
                action={<Button icon={<Plus {...icon} />}>{t.action.newDeal}</Button>}
              />
            </div>
          </Specimen>
          <Specimen label={s.emptyCompact} className="items-stretch lg:col-span-5">
            {/* Compact sits under a section's own heading, so the button stays close to it. */}
            <section className="flex flex-col gap-2 rounded-index border border-line bg-canvas p-7" aria-labelledby="design-empty-compact" data-testid="empty-compact">
              <h4 id="design-empty-compact" className="text-card text-ink">
                {s.compactSection.title}
              </h4>
              <p className="text-label font-normal text-ink-2">{s.compactSection.note}</p>
              <EmptyState
                density="compact"
                illustration={<ArcsIllustration size={120} />}
                message={s.empty.endpoints}
                action={
                  <Button variant="secondary" icon={<Plus {...icon} />}>
                    {s.compactSection.action}
                  </Button>
                }
              />
            </section>
          </Specimen>
        </Grid>
      </Sub>

      <Grid className="gap-y-12">
        <Sub title={s.illustrations} note={s.illustrationsNote} className="lg:col-span-12">
          <div className="flex flex-wrap items-end gap-4">
            {(
              [
                ['files', <FilesIllustration key="files" size={80} />],
                ['overlap', <OverlapIllustration key="overlap" size={80} />],
                ['arcs', <ArcsIllustration key="arcs" size={80} />],
                ['tabs', <TabsIllustration key="tabs" size={80} />],
                ['orbit', <OrbitIllustration key="orbit" size={80} />],
              ] as const
            ).map(([name, art]) => (
              <figure key={name} className="flex flex-col gap-1">
                {art}
                <figcaption className="text-caption font-normal text-ink-2">{s.illustration[name]}</figcaption>
              </figure>
            ))}
          </div>
        </Sub>
      </Grid>
    </Section>
  )
}
