import { IndexCard, PageHeader } from '@identlayer/ui'
import { FileQuestion } from 'lucide-react'
import { getTranslations } from 'next-intl/server'
import { Note, Section, StatePill } from '@/components/account/parts'
import { formatDateTime, plural } from '@/i18n/format'
import { getPageContext } from '@/server/context'
import { unclaimedOfficerDocumentsForPlatform, type UnclaimedDocument } from '@/server/usecases'

export const dynamic = 'force-dynamic'

/**
 * Stored officer approval documents that no approval names (shares leftovers
 * pass, 11 December 2026; question 369). Platform owners and admins only.
 * Read-only: what to do with a document is the owner's call (369), so the
 * page offers no action, opens no document and removes nothing.
 */
export default async function AdminUnclaimedDocuments() {
  const page = await getPageContext('admin')
  if (page === null) return null
  const view = await unclaimedOfficerDocumentsForPlatform(page.ctx)
  const t = await getTranslations('admin')

  const card = (item: UnclaimedDocument) => (
    <li key={item.path} data-path={item.path} data-org={item.orgId}>
      <IndexCard tab={t('unclaimed.tab')} sector="cobalt" className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-card text-ink" data-testid="unclaimed-organisation">
            {item.organisation}
          </h3>
          <StatePill status="hold" label={t('unclaimed.state')} />
        </div>
        <div className="flex flex-col gap-1">
          <p className="text-caption text-ink-2">{t('unclaimed.fileName')}</p>
          <p className="font-mono text-label break-all text-ink" data-testid="unclaimed-file">
            {item.fileName}
          </p>
        </div>
        <p className="flex flex-wrap gap-x-6 gap-y-1 text-caption text-ink-2 tabular-nums">
          <span data-testid="unclaimed-age">{item.ageDays === null ? t('unclaimed.ageUnknown') : t('unclaimed.age', plural(item.ageDays))}</span>
          {item.storedAt !== null ? <span>{t('unclaimed.storedAt', { date: formatDateTime(item.storedAt) })}</span> : null}
          <span>{t('unclaimed.size', { kb: Math.max(1, Math.ceil(item.size / 1024)) })}</span>
        </p>
      </IndexCard>
    </li>
  )

  return (
    <div className="flex flex-col gap-16">
      <PageHeader title={t('unclaimed.title')} subtitle={t('unclaimed.subtitle', plural(view.documents.length))} />
      <Note icon={<FileQuestion size={20} strokeWidth={1.75} />}>{t('unclaimed.body')}</Note>
      {!view.listable ? (
        <p className="rounded-index border border-dashed border-line p-7 text-body text-ink-2" data-testid="unclaimed-not-listable">
          {t('unclaimed.notListable')}
        </p>
      ) : view.documents.length === 0 ? (
        <p className="rounded-index border border-dashed border-line p-7 text-body text-ink-2" data-testid="unclaimed-empty">
          {t('unclaimed.empty')}
        </p>
      ) : (
        <Section id="unclaimed-list" title={t('unclaimed.listTitle')} description={t('unclaimed.listBody')}>
          <ul className="flex flex-col gap-6" data-testid="unclaimed-documents">
            {view.documents.map(card)}
          </ul>
        </Section>
      )}
      {view.unread.length > 0 ? (
        <p className="text-body text-ink-2" data-testid="unclaimed-unread">
          {t('unclaimed.unread', { names: view.unread.join(', ') })}
        </p>
      ) : null}
    </div>
  )
}
