/**
 * Privacy (draft). docs/site/DIRECTION.md, section 10.14. Not in force and
 * not reviewed by a lawyer: the page says so first, and carries noindex
 * until a legal review is recorded.
 */
import type { Metadata } from 'next'
import { getTranslations } from 'next-intl/server'
import { LegalPage } from '@/components/marketing/legal/LegalPage'
import '@/components/marketing/pages.css'

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('marketing.legal.privacy.meta')
  return {
    title: { absolute: t('title') },
    description: t('description'),
    alternates: { canonical: '/privacy' },
    robots: { index: false, follow: true },
  }
}

const KEYS = ['who', 'collect', 'why', 'notKept', 'see', 'where', 'howLong', 'choices', 'contact'] as const

export default async function PrivacyPage() {
  const t = await getTranslations('marketing.legal.privacy')
  return <LegalPage title={t('title')} sections={KEYS.map((key) => ({ id: key, title: t(`sections.${key}.title`), body: t(`sections.${key}.body`) }))} />
}
