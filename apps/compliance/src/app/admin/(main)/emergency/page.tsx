import { PageHeader } from '@identlayer/ui'
import { TriangleAlert } from 'lucide-react'
import { getTranslations } from 'next-intl/server'
import { ConfirmAction } from '@/components/account/ConfirmAction'
import { EMERGENCY_STATUS, Note, Section, StatePill } from '@/components/account/parts'
import { formatDateTime } from '@/i18n/format'
import { getPageContext } from '@/server/context'
import { emergencyForPlatform } from '@/server/usecases'
import { setEmergencyAction } from '@/app/admin/actions'
import { adminErrors } from '@/app/admin/errors'

export const dynamic = 'force-dynamic'

export default async function AdminEmergency() {
  const page = await getPageContext('admin')
  if (page === null) return null
  const view = await emergencyForPlatform(page.ctx)
  const t = await getTranslations('admin')
  const errors = adminErrors(t)
  const reason = { kind: 'reason' as const, label: t('emergency.reason'), hint: t('emergency.reasonHint'), required: t('emergency.reasonRequired'), minLength: 10 }
  const common = { working: t('emergency.working'), done: t('emergency.done'), cancel: t('common.cancel'), closeLabel: t('common.close'), errors, input: reason }
  return (
    <div className="flex flex-col gap-12">
      <PageHeader title={t('emergency.title')} subtitle={t('emergency.subtitle')} />
      <Note icon={<TriangleAlert size={20} strokeWidth={1.75} />} tone="hold">
        {t('emergency.body')}
      </Note>
      <ul className="flex flex-col divide-y divide-line rounded-index border border-line bg-canvas" data-testid="emergency-organisations" aria-label={t('emergency.title')}>
        {view.organisations.map((org) => (
          <li key={org.id} className="flex flex-col gap-3 p-4 md:flex-row md:items-center md:justify-between md:gap-6 md:px-6">
            <span className="flex min-w-0 flex-wrap items-center gap-3">
              <span className="text-body text-ink" data-org={org.name}>
                {org.name}
              </span>
              <StatePill status={EMERGENCY_STATUS[org.state]} label={t(`emergencyState.${org.state}`)} />
            </span>
            <div className="flex flex-wrap gap-2" data-org-actions={org.name}>
              {org.state !== 'read_only' ? (
                <ConfirmAction {...common} trigger={t('emergency.readOnly')} title={t('emergency.confirmReadOnlyTitle', { name: org.name })} description={t('emergency.confirmReadOnlyBody')} confirm={t('emergency.readOnly')} action={setEmergencyAction.bind(null, org.id, 'read_only')} testId="set-read-only" />
              ) : null}
              {org.state !== 'suspended' ? (
                <ConfirmAction {...common} trigger={t('emergency.suspend')} title={t('emergency.confirmSuspendTitle', { name: org.name })} description={t('emergency.confirmSuspendBody')} confirm={t('emergency.suspend')} confirmVariant="destructive-quiet" action={setEmergencyAction.bind(null, org.id, 'suspended')} testId="set-suspended" />
              ) : null}
              {org.state !== 'active' ? (
                <ConfirmAction {...common} trigger={t('emergency.reinstate')} title={t('emergency.confirmReinstateTitle', { name: org.name })} description={t('emergency.confirmReinstateBody')} confirm={t('emergency.reinstate')} action={setEmergencyAction.bind(null, org.id, 'active')} testId="set-active" />
              ) : null}
            </div>
          </li>
        ))}
      </ul>
      <Section id="log" title={t('emergency.logTitle')} description={t('emergency.logBody')}>
        {view.log.length === 0 ? (
          <p className="text-body text-ink-2">{t('emergency.logEmpty')}</p>
        ) : (
          <ol className="flex flex-col divide-y divide-line rounded-index border border-line bg-canvas" data-testid="emergency-log">
            {view.log.map((entry) => (
              <li key={entry.id} className="flex flex-col gap-1 p-4">
                <span className="flex flex-wrap items-center gap-3">
                  <span className="text-label text-ink">{entry.orgName ?? t('emergency.unknownOrg')}</span>
                  <StatePill status={EMERGENCY_STATUS[entry.state]} label={t('emergency.logEntry', { state: t(`emergencyState.${entry.state}`), name: entry.actorName ?? t('emergency.someone') })} />
                </span>
                <span className="text-body text-ink-2">{entry.reason}</span>
                <span className="text-caption text-ink-2 tabular-nums">{formatDateTime(entry.at)}</span>
              </li>
            ))}
          </ol>
        )}
      </Section>
    </div>
  )
}
