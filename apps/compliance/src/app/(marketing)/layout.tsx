/**
 * The marketing site's shell (docs/site/v2/DIRECTION.md, section 9): skip
 * link, nav, the page, footer. Static: nothing here reads cookies or headers,
 * so every marketing page can be prerendered. Words are rendered on the
 * server and handed to the client nav as props, so the marketing messages
 * never travel to the browser as a bundle.
 */
import { Logo } from '@identlayer/ui'
import type { Metadata } from 'next'
import { getTranslations } from 'next-intl/server'
import type { ReactNode } from 'react'
import { Footer } from '@/components/marketing/site/Footer'
import { MENU, NAV, ROUTES, SECTORS } from '@/components/marketing/site/links'
import { Nav } from '@/components/marketing/site/Nav'
import { failIfArmed } from '@/server/test-failure'
import '@/components/marketing/site/site.css'

export const metadata: Metadata = {
  metadataBase: new URL('https://identlayer.com'),
}

export default async function MarketingLayout({ children }: { children: ReactNode }) {
  /* Test only (IDENTLAYER_TEST_ERROR_PAGES, src/server/test-failure.ts): a failure in this layout passes (marketing)/error.tsx by and reaches the root app/error.tsx. Off, nothing is read. */
  failIfArmed('site-layout')
  const t = await getTranslations('marketing.site')
  return (
    <div className="ed-site">
      <a href="#main" className="ed-skip">
        {t('skip')}
      </a>
      <Nav
        logo={<Logo size={26} title="" />}
        sectors={{
          label: t('nav.sectors'),
          items: SECTORS.map((link) => ({ href: link.href, name: t(`sectorsMenu.${link.key}.name`), state: t(`sectorsMenu.${link.key}.state`) })),
          all: { href: ROUTES.comingNext, label: t('sectorsMenu.all') },
        }}
        links={NAV.map((link) => ({ href: link.href, label: t(`nav.${link.key}`) }))}
        menu={MENU.map((link) => ({ href: link.href, label: t(`menu.${link.key}`) }))}
        words={{
          home: t('home'),
          label: t('navLabel'),
          signIn: t('signIn'),
          walkthrough: t('walkthrough'),
          open: t('menu.open'),
          close: t('menu.close'),
          menu: t('menu.label'),
          signInHref: ROUTES.signIn,
          walkthroughHref: ROUTES.walkthrough,
        }}
      />
      <main id="main" tabIndex={-1} className="ed-main">
        {children}
      </main>
      <Footer />
    </div>
  )
}
