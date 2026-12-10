import { IndexCard, PageHeader } from '@identlayer/ui'
import { ShieldCheck } from 'lucide-react'
import { getTranslations } from 'next-intl/server'
import { Note, Section, StatePill } from '@/components/account/parts'
import { OfficerForm } from '@/components/console/OfficerForm'
import { FormDisclosure } from '@/components/workspace/parts'
import { formatDateTime, plural } from '@/i18n/format'
import { getPageContext } from '@/server/context'
import { developersForPlatform, type DeveloperConfirmationItem } from '@/server/usecases'
import { confirmDeveloperAction } from '@/app/admin/actions'
import { adminErrors } from '@/app/admin/errors'

export const dynamic = 'force-dynamic'

/**
 * Developer checks (open question 144): developers that signed themselves up
 * wait here until the platform team confirms who they are. Until then no
 * brokerage is offered them for a buyer file, and the database refuses a
 * share to them. Platform owners and admins only. What to check them
 * against is for the owner.
 */
export default async function AdminDevelopers() {
  const page = await getPageContext('admin')
  if (page === null) return null
  const items = await developersForPlatform(page.ctx)
  const t = await getTranslations('admin')
  const errors = adminErrors(t)
  const waiting = items.filter((item) => item.confirmed === null)
  const confirmed = items.filter((item) => item.confirmed !== null)

  const card = (item: DeveloperConfirmationItem) => (
    <li key={item.orgId} data-developer={item.orgId}>
      <IndexCard tab={item.confirmed === null ? t('developers.waiting') : t('developers.confirmedState')} sector={item.confirmed === null ? 'cobalt' : 'lagoon'} className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-card text-ink">{item.name}</h3>
          <StatePill status={item.confirmed === null ? 'hold' : 'cleared'} label={item.confirmed === null ? t('developers.waiting') : t('developers.confirmedState')} />
        </div>
        <p className="flex flex-wrap gap-x-6 gap-y-1 text-caption text-ink-2 tabular-nums">
          <span>{t('developers.signedUp', { date: formatDateTime(item.signedUpAt) })}</span>
          <span>{t('developers.members', plural(item.members))}</span>
        </p>
        <p className="flex flex-wrap gap-x-2 text-caption text-ink-2">
          <span>{t('developers.orgId')}</span>
          <span className="font-mono break-all">{item.orgId}</span>
        </p>
        {item.confirmed !== null ? (
          <p className="text-body text-ink" data-testid="developer-confirmed">
            {t('developers.confirmedBy', { date: formatDateTime(item.confirmed.at), name: item.confirmed.byName ?? t('developers.someone') })}
          </p>
        ) : (
          <>
            <p className="text-body text-ink">{t('developers.notShared')}</p>
            <FormDisclosure label={t('developers.confirm')} description={t('developers.confirmDescription')} testId="developer-confirm">
              <OfficerForm
                testId="developer-confirm-form"
                action={confirmDeveloperAction.bind(null, item.orgId)}
                submit={t('developers.confirmSubmit')}
                submitting={t('developers.confirmSubmitting')}
                done={t('developers.confirmDone')}
                errors={errors}
                fields={[{ kind: 'textarea', name: 'reason', label: t('developers.reason'), hint: t('developers.reasonHint'), required: t('developers.reasonRequired'), rows: 3, maxLength: 500 }]}
              />
            </FormDisclosure>
          </>
        )}
      </IndexCard>
    </li>
  )

  return (
    <div className="flex flex-col gap-12">
      <PageHeader title={t('developers.title')} subtitle={t('developers.subtitle', plural(waiting.length))} />
      <Note icon={<ShieldCheck size={20} strokeWidth={1.75} />}>{t('developers.body')}</Note>
      {items.length === 0 ? (
        <p className="rounded-index border border-dashed border-line p-7 text-body text-ink-2" data-testid="developers-empty">
          {t('developers.empty')}
        </p>
      ) : (
        <>
          {waiting.length > 0 ? (
            <Section id="developers-waiting" title={t('developers.waitingTitle')}>
              <ul className="flex flex-col gap-6" data-testid="developers-waiting">
                {waiting.map(card)}
              </ul>
            </Section>
          ) : null}
          {confirmed.length > 0 ? (
            <Section id="developers-confirmed" title={t('developers.confirmedTitle')}>
              <ul className="flex flex-col gap-6" data-testid="developers-confirmed">
                {confirmed.map(card)}
              </ul>
            </Section>
          ) : null}
        </>
      )}
    </div>
  )
}
