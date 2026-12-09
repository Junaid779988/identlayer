import { getTranslations } from 'next-intl/server'
import type { ReactNode } from 'react'
import { AccountProviders } from '@/components/account/AccountProviders'
import { SurfaceFrame } from '@/components/shell/SurfaceFrame'
import { NAV } from '@/config/nav'

export default async function Layout({ children }: { children: ReactNode }) {
  const t = await getTranslations('admin')
  const sections = NAV.admin.map((group) => ({
    id: group.id,
    ...(group.labelled ? { label: t(`nav.${group.id}` as never) } : {}),
    ...('sector' in group && group.sector ? { sector: group.sector } : {}),
    items: group.items.map((item) => ({ ...item, label: t(`nav.${item.id}`) })),
  }))
  return (
    <SurfaceFrame surface="admin" sections={sections}>
      <AccountProviders closeLabel={t('common.toastClose')} regionLabel={t('common.toastRegion')}>
        {children}
      </AccountProviders>
    </SurfaceFrame>
  )
}
