import { PageHeader, RowCard, StatusPill } from '@identlayer/ui'
import { getTranslations } from 'next-intl/server'
import { BrandMark } from '@/components/BrandMark'
import { plural } from '@/i18n/format'
import { getHealth, getSystemStatus } from '@/server/context'

export const dynamic = 'force-dynamic'

export default async function StatusPage() {
  const t = await getTranslations('system')
  const health = await getHealth().catch(() => null)
  const status = getSystemStatus()
  const rows = [
    { id: 'dataStore', ok: health !== null, detail: health === null ? t('status.problem') : t('status.dataStoreLocal', plural(health.organisations)) },
    { id: 'eventChains', ok: health?.eventChainsOk === true, detail: health?.eventChainsOk === true ? t('status.eventChainsOk') : t('status.eventChainsBroken') },
    { id: 'identity', ok: true, detail: status.identitySimulated ? t('status.identitySimulated') : t('status.identityLive') },
    { id: 'email', ok: true, detail: status.emailOutbox ? t('status.emailOutbox') : t('status.emailLive') },
  ] as const
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-[720px] flex-col gap-8 bg-canvas px-6 py-12 text-ink">
      <BrandMark />
      <PageHeader title={t('status.title')} subtitle={t('status.subtitle')} />
      <ul className="flex flex-col gap-3" data-testid="status-rows">
        {rows.map((row) => (
          <li key={row.id}>
            <RowCard className="flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
              <div>
                <p className="text-label text-ink">{t(`status.${row.id}`)}</p>
                <p className="text-caption text-ink-2">{row.detail}</p>
              </div>
              <StatusPill status={row.ok ? 'cleared' : 'hold'} label={row.ok ? t('status.ok') : t('status.problem')} size="sm" />
            </RowCard>
          </li>
        ))}
      </ul>
      <p className="text-caption text-ink-2">{t('status.mode', { mode: status.mode })}</p>
    </main>
  )
}
