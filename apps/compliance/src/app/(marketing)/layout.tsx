/**
 * The marketing site's shell: skip link, navigation, the page, the footer,
 * and the one shared motion island. Static: nothing here reads cookies or
 * headers, so every marketing page can be prerendered.
 *
 * Words are rendered here on the server and handed to the client nav as
 * props, so the marketing messages never travel to the browser as a bundle.
 */
import type { Metadata } from 'next'
import { getTranslations } from 'next-intl/server'
import type { ReactNode } from 'react'
import { BrandMark } from '@/components/BrandMark'
import { NAV_LINKS } from '@/components/marketing/site/links'
import { SiteFooter } from '@/components/marketing/site/SiteFooter'
import { SiteNav } from '@/components/marketing/site/SiteNav'
import { MotionRoot } from '@/components/marketing/motion/MotionRoot'
import '@/components/marketing/marketing.css'

export const metadata: Metadata = {
  metadataBase: new URL('https://identlayer.com'),
}

/* Marks the document before first paint, so reveal styles hide only what script will later show. */
const MARK_JS = "document.documentElement.classList.add('mk-js')"

export default async function MarketingLayout({ children }: { children: ReactNode }) {
  const t = await getTranslations('marketing')
  return (
    <div className="mk-site">
      <script dangerouslySetInnerHTML={{ __html: MARK_JS }} />
      <a href="#main" className="mk-skip">
        {t('nav.skip')}
      </a>
      <SiteNav
        logo={<BrandMark size={28} />}
        links={NAV_LINKS.map((link) => ({ href: link.href, label: t(`nav.${link.key}`) }))}
        labels={{
          nav: t('nav.label'),
          home: t('nav.home'),
          signIn: t('nav.signIn'),
          start: t('nav.start'),
          walkthrough: t('nav.walkthrough'),
          open: t('nav.openMenu'),
          close: t('nav.closeMenu'),
          menu: t('nav.menuTitle'),
        }}
      />
      <main id="main" tabIndex={-1} className="mk-main">
        {children}
      </main>
      <SiteFooter />
      <MotionRoot />
    </div>
  )
}
