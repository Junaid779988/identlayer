'use client'

/**
 * The marketing site's error page (claims pass, 11 December 2026). The root
 * `app/error.tsx` tells a person to "tell your administrator", which fits a
 * signed-in team but not a visitor to the public site, who has none. This one
 * sits inside the marketing layout, so the nav and footer stay, and says what
 * a visitor can do: try again, send a form again, or go to the home page. It
 * shows no detail of what failed. A failure in the marketing layout itself
 * passes this page by (error.md: an error.tsx does not wrap the layout above
 * it in the same segment) and reaches the root `app/error.tsx`, whose words
 * fit a visitor too since the claims gate pass. "Try again" calls Next's `retry`, not
 * `reset` (node_modules/next/dist/docs/app/api-reference/file-conventions/error.md,
 * "retry").
 */
import { useTranslations } from 'next-intl'
import { Head, Lede, Section, TextLink } from '@/components/marketing/site/type'
import '@/components/marketing/company/notfound.css'

export default function MarketingError({ retry }: { error: unknown; retry: () => void }) {
  const t = useTranslations('system')
  return (
    <Section className="ed-nf" labelledBy="site-error-head" rule={false}>
      <Head as="h1" id="site-error-head">
        {t('publicError.site.title')}
      </Head>
      <Lede>
        <p data-testid="site-error">{t('publicError.site.body')}</p>
        <div className="ed-error-actions">
          <button type="button" className="ed-btn ed-btn-fill" onClick={retry}>
            {t('publicError.site.retry')}
          </button>
          <TextLink href="/">{t('publicError.site.home')}</TextLink>
        </div>
      </Lede>
    </Section>
  )
}
