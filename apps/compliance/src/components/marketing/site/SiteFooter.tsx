/**
 * The marketing footer (docs/site/DIRECTION.md, section 6): the logo, four
 * columns of links, and the one line every page must carry. Sector links come
 * from the sector packs, so a pack is listed under its true status.
 */
import { builtSectorPacks, SECTOR_PACK_IDS } from '@identlayer/core'
import { getTranslations } from 'next-intl/server'
import NextLink from 'next/link'
import { BrandMark } from '@/components/BrandMark'
import { NAV_LINKS, ROUTES, SECTOR_LINKS } from './links'
import { sectorKey } from './sectors'

export async function SiteFooter() {
  const t = await getTranslations('marketing')
  const built = new Set(builtSectorPacks().map((pack) => pack.id))
  const columns = [
    {
      title: t('footer.product'),
      links: NAV_LINKS.filter((link) => link.key !== 'guides').map((link) => ({ href: link.href, label: t(`nav.${link.key}`) })),
    },
    {
      title: t('footer.sectors'),
      links: SECTOR_PACK_IDS.map((id) => ({
        href: SECTOR_LINKS[id],
        label: t(`sectors.${sectorKey(id)}.name`),
        note: built.has(id) ? undefined : t('sectors.comingNext'),
      })),
    },
    {
      title: t('footer.learn'),
      links: [
        { href: '/guides', label: t('nav.guides') },
        { href: ROUTES.about, label: t('footer.about') },
        { href: ROUTES.contact, label: t('footer.contact') },
      ],
    },
    {
      title: t('footer.legal'),
      links: [
        { href: ROUTES.privacy, label: t('footer.privacy') },
        { href: ROUTES.terms, label: t('footer.terms') },
        { href: ROUTES.status, label: t('footer.status') },
      ],
    },
  ]
  return (
    <footer className="mk-footer">
      <div className="mk-wrap">
        <div className="mk-footer-grid">
          <NextLink href="/" className="mk-logo mk-footer-logo" aria-label={t('nav.home')}>
            <BrandMark size={24} />
          </NextLink>
          <nav aria-label={t('footer.label')} className="mk-footer-cols">
            {columns.map((column) => (
              <div key={column.title}>
                <h2 className="mk-footer-title">{column.title}</h2>
                <ul>
                  {column.links.map((link) => (
                    <li key={link.href}>
                      <NextLink href={link.href}>{link.label}</NextLink>
                      {'note' in link && link.note ? <span className="mk-footer-note">{link.note}</span> : null}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </nav>
        </div>
        <div className="mk-footer-base">
          <p>{t('footer.note')}</p>
          <p>{t('footer.demo')}</p>
        </div>
      </div>
    </footer>
  )
}
