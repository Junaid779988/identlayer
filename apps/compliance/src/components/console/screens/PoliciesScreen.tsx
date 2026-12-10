import { Link, RowCard, SummaryCard, type Status } from '@identlayer/ui'
import type { DealView } from '@identlayer/core'
import { getTranslations } from 'next-intl/server'
import NextLink from 'next/link'
import { Section, type ConsoleT } from '@/components/console/parts'
import { ConsoleTable, DenseHeader, DenseModeProvider, type ConsoleColumn, type ConsoleRow } from '@/components/console/DenseMode'
import { consoleViewFor, DenseSwitch, saveConsoleView, tableWords } from '@/components/console/dense'
import { personName, PolicyStatus, Sources, type ProgrammeT } from '@/components/programme/parts'
import { formatDate, plural } from '@/i18n/format'
import { policiesForOfficer, type PolicyRowView } from '@/server/usecases'
import type { ConsoleScope } from '@/components/console/scope'

const ROW_STATUS: Record<PolicyRowView['status'], Status> = {
  missing: 'declined',
  review_overdue: 'declined',
  awaiting_approval: 'progress',
  review_due_soon: 'hold',
  approved: 'cleared',
}

function PolicyRow({ t, base, row }: { t: ProgrammeT; base: string; row: PolicyRowView }) {
  const topic = t(`policies.topic.${row.topicId}.title`)
  const days = row.daysToReview
  const details: string[] = []
  if (row.approvedVersion !== null) details.push(t('policies.row.version', { version: String(row.approvedVersion) }))
  if (row.owner !== null) details.push(t('policies.row.owner', { name: personName(t, row.owner) }))
  if (row.reviewDue !== null) details.push(days !== null && days < 0 ? `${t('policies.row.review', { date: formatDate(row.reviewDue) })}, ${t('policies.row.overdueDays', plural(-days))}` : t('policies.row.review', { date: formatDate(row.reviewDue) }))
  if (row.pendingVersion !== null && row.status !== 'awaiting_approval') details.push(t('policies.row.pending', { version: String(row.pendingVersion) }))
  return (
    <RowCard status={ROW_STATUS[row.status]} statusLabel={t(`policies.status.${row.status}`)} className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between md:gap-6" data-topic={row.topicId}>
      <div className="flex min-w-0 flex-col gap-1">
        <p className="text-label text-ink">{topic}</p>
        <p className="text-body text-ink-2">{row.title ?? t(`policies.topic.${row.topicId}.body`)}</p>
        {details.length > 0 ? <p className="text-caption font-normal text-ink-2">{details.join('. ')}</p> : null}
        {!row.always ? <p className="text-caption font-normal text-ink-2">{t('policies.ifUsed')}</p> : null}
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-4">
        <PolicyStatus t={t} status={row.status} />
        <Link asChild>
          <NextLink href={`${base}/policies/${row.topicId}`}>
            {row.status === 'missing' ? t('policies.row.start') : t('policies.row.open')}
            <span className="sr-only"> {t('policies.row.about', { topic })}</span>
          </NextLink>
        </Link>
      </div>
    </RowCard>
  )
}

/* The order a status sorts in: what needs the officer first. */
const STATUS_ORDER: Record<PolicyRowView['status'], number> = { missing: 0, review_overdue: 1, awaiting_approval: 2, review_due_soon: 3, approved: 4 }

function PolicyCards({ t, base, rows }: { t: ProgrammeT; base: string; rows: readonly PolicyRowView[] }) {
  return (
    <ul className="flex flex-col gap-3" data-testid="policy-register">
      {rows.map((row) => (
        <li key={row.topicId}>
          <PolicyRow t={t} base={base} row={row} />
        </li>
      ))}
    </ul>
  )
}

/** The register as a dense table: the same facts as the row cards (brief 6.7). */
function PolicyTable({ t, ct, base, rows }: { t: ProgrammeT; ct: ConsoleT; base: string; rows: readonly PolicyRowView[] }) {
  const none = <span className="text-ink-2">{ct('dense.none')}</span>
  const tableRows: ConsoleRow[] = rows.map((row) => {
    const topic = t(`policies.topic.${row.topicId}.title`)
    const owner = row.owner !== null ? personName(t, row.owner) : null
    const overdue = row.daysToReview !== null && row.daysToReview < 0 ? `, ${t('policies.row.overdueDays', plural(-row.daysToReview))}` : ''
    return {
      id: row.topicId,
      cells: {
        topic: { node: <span className="font-medium">{topic}</span>, sort: topic },
        title: { node: row.title ?? none, sort: row.title ?? '' },
        needed: { node: row.always ? ct('dense.policies.always') : ct('dense.policies.ifUsed'), sort: row.always ? 0 : 1 },
        version: { node: row.approvedVersion !== null ? String(row.approvedVersion) : none, sort: row.approvedVersion ?? '' },
        owner: { node: owner ?? none, sort: owner ?? '' },
        review: { node: row.reviewDue !== null ? `${formatDate(row.reviewDue)}${overdue}` : none, sort: row.reviewDue ?? '' },
        status: { node: <PolicyStatus t={t} status={row.status} />, sort: STATUS_ORDER[row.status] },
        open: {
          node: (
            <Link asChild className="text-label">
              <NextLink href={`${base}/policies/${row.topicId}`}>
                {row.status === 'missing' ? t('policies.row.start') : t('policies.row.open')}
                <span className="sr-only"> {t('policies.row.about', { topic })}</span>
              </NextLink>
            </Link>
          ),
        },
      },
    }
  })
  const columns: ConsoleColumn[] = (['topic', 'title', 'needed', 'version', 'owner', 'review', 'status', 'open'] as const).map((id) => ({
    id,
    header: ct(`dense.policies.${id}`),
    sortable: id !== 'open',
    ...(id === 'version' ? { mono: true, align: 'end' as const } : id === 'review' ? { mono: true } : {}),
  }))
  return <ConsoleTable testId="policy-register-table" words={tableWords(ct, ct('dense.policies.caption'))} columns={columns} rows={tableRows} />
}

export async function PoliciesScreen({ scope }: { scope: ConsoleScope }) {
  const view = await policiesForOfficer(scope.ctx)
  const t = await getTranslations('programme')
  const ct = await getTranslations('console')
  const attention = view.counts.missing + view.counts.overdue + view.counts.awaiting
  const listView: DealView = await consoleViewFor(scope)

  return (
    <DenseModeProvider initialView={listView} saveView={saveConsoleView(scope)}>
    <div className="flex flex-col gap-12">
      <div className="flex flex-col gap-6">
        {scope.banner}
        <DenseHeader title={t('policies.title')} subtitle={t('policies.subtitle')} toggleLabel={ct('dense.toggle')} saveFailed={ct('dense.notSaved')} />
      </div>

      {/* 6 + 3 + 3 of twelve columns (brief 6.5). */}
      <div className="grid gap-6 md:grid-cols-12">
        <SummaryCard className="md:col-span-6" tone={attention > 0 ? 'hold' : 'cleared'} label={t('policies.summary.attention')} figure={String(attention)} note={t('policies.summary.attentionNote')} data-testid="policies-attention" />
        <SummaryCard className="md:col-span-3" tone="lagoon" label={t('policies.summary.approved')} figure={String(view.counts.approved)} />
        <SummaryCard className="md:col-span-3" tone={view.counts.overdue > 0 ? 'declined' : 'lagoon'} label={t('policies.summary.overdue')} figure={String(view.counts.overdue)} data-testid="policies-overdue" />
      </div>

      <div className="flex max-w-reading flex-col gap-3">
        <p className="text-body text-ink">{t('policies.why')}</p>
        <Sources t={t} ct={ct} sources={[...view.rules.approval, ...view.rules.review]} />
      </div>

      <Section id="register" title={t('policies.register')} description={t('policies.registerBody')}>
        <DenseSwitch view={listView} cards={<PolicyCards t={t} base={scope.base} rows={view.rows} />} table={<PolicyTable t={t} ct={ct} base={scope.base} rows={view.rows} />} />
      </Section>
    </div>
    </DenseModeProvider>
  )
}
