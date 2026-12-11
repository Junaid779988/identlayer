import { PageHeader, RowCard, StatusPill } from '@identlayer/ui'
import { getTranslations } from 'next-intl/server'
import { BrandMark } from '@/components/BrandMark'
import { statusRows } from '@/components/status/rows'
import { getHealth, getSystemStatus } from '@/server/context'

export const dynamic = 'force-dynamic'

export default async function StatusPage() {
  const t = await getTranslations('system')
  const health = await getHealth().catch(() => null)
  const status = getSystemStatus()
  const rows = statusRows(t, health, status)
  return (
    /* Brief 6.5: "Page padding: 48 on desktop, 32 on tablet, 20 on mobile" and "forms and reading columns up to 680px" (max-w-reading). */
    <main className="min-h-dvh bg-canvas px-5 py-12 text-ink md:px-8 lg:px-12">
      <div className="mx-auto flex w-full max-w-reading flex-col gap-8">
        <BrandMark />
        <PageHeader title={t('status.title')} subtitle={t('status.subtitle')} />
        {/* Brief 6.5: 24 between cards. */}
        <ul className="flex flex-col gap-6" data-testid="status-rows">
          {rows.map((row) => (
            <li key={row.id}>
              <RowCard className="flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
                <div>
                  <p className="text-label text-ink">{t(`status.${row.id}`)}</p>
                  <p className="text-caption text-ink-2">{row.detail}</p>
                </div>
                <StatusPill status={row.ok ? 'cleared' : 'hold'} label={row.ok ? t('status.ok') : t('status.problem')} size="sm" className="self-start md:self-center" />
              </RowCard>
            </li>
          ))}
        </ul>
        <p className="text-caption text-ink-2">{t('status.mode', { mode: status.mode })}</p>
      </div>
    </main>
  )
}
