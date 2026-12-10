/**
 * The site footer (docs/site/v2/DIRECTION.md, section 9): the logo, four
 * columns of links (sectors, product, company, legal) and the one line every
 * page carries.
 */
import { Logo } from '@identlayer/ui'
import { getTranslations } from 'next-intl/server'
import NextLink from 'next/link'
import { FOOTER } from './links'

export async function Footer() {
  const t = await getTranslations('marketing.site')
  const columns = [
    { title: t('footer.sectors'), links: FOOTER.sectors },
    { title: t('footer.product'), links: FOOTER.product },
    { title: t('footer.company'), links: FOOTER.company },
    { title: t('footer.legal'), links: FOOTER.legal },
  ]
  return (
    <footer className="ed-footer">
      <div className="ed-wrap ed-grid">
        <div className="ed-footer-logo">
          <NextLink href="/" aria-label={t('home')}>
            <Logo size={24} title="" />
          </NextLink>
        </div>
        {columns.map((column) => (
          <nav key={column.title} className="ed-footer-col" aria-label={column.title}>
            <h2>{column.title}</h2>
            {column.links.map((link) => (
              <NextLink key={link.href} href={link.href}>
                {t(`footer.${link.key}`)}
              </NextLink>
            ))}
          </nav>
        ))}
        <p className="ed-footer-note">{t('footer.note')}</p>
      </div>
    </footer>
  )
}
