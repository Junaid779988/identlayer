import { Link as UiLink, cx, focusRing } from '@identlayer/ui'
import NextLink from 'next/link'
import { BuyerFlowDemo } from './BuyerFlowDemo'
import { CardsSection } from './CardsSection'
import { ColourSection } from './ColourSection'
import { ControlsSection } from './ControlsSection'
import { LayersDemo } from './LayersDemo'
import { dirOf, getMessages, type Lang } from './messages'
import { Providers } from './Providers'
import { RecordDemo } from './RecordDemo'
import { ShellDemo } from './ShellDemo'
import { SpaceSection } from './SpaceSection'
import { StatusSection } from './StatusSection'
import { TypeSection } from './TypeSection'

const NAV = ['colour', 'type', 'space', 'cards', 'controls', 'status', 'record', 'buyer', 'layers', 'shell'] as const

function LanguageSwitch({ lang, label, english, arabic }: { lang: Lang; label: string; english: string; arabic: string }) {
  const item = (target: Lang, text: string, href: string) => (
    <NextLink
      href={href}
      lang={target}
      hrefLang={target}
      aria-current={lang === target ? 'true' : undefined}
      className={cx(
        'inline-flex h-8 items-center rounded-control px-3 text-label transition-colors duration-150',
        '[@media(pointer:coarse)]:min-h-11',
        focusRing,
        lang === target ? 'bg-canvas text-ink' : 'text-ink-2 hover:text-ink',
      )}
    >
      {text}
    </NextLink>
  )
  return (
    <nav aria-label={label} className="flex shrink-0 items-center gap-1 rounded-row border border-line p-1">
      {item('en', english, '/design')}
      {item('ar', arabic, '/design?lang=ar')}
    </nav>
  )
}

export function DesignGuide({ lang }: { lang: Lang }) {
  const t = getMessages(lang)
  const dir = dirOf(lang)
  return (
    /*
     * The measure is set here in em because 68ch of Readex Pro holds about 87 characters:
     * ch is the width of a zero, which is wider than the average letter. 30em keeps
     * every line at or under 68. The same value belongs in tokens.css as --measure.
     */
    <div lang={lang} dir={dir} className="min-h-dvh bg-mist text-ink [--measure:30em]">
      <Providers lang={lang}>
        <div className="mx-auto flex w-full max-w-content flex-col gap-16 px-[var(--page-pad)] pt-8 pb-24 md:pt-12">
          <header className="flex flex-col gap-8">
            <div className="flex items-center justify-between gap-4">
              <span className="text-card text-ink">identlayer</span>
              <LanguageSwitch lang={lang} label={t.meta.language} english={t.meta.english} arabic={t.meta.arabic} />
            </div>
            <div className="flex flex-col gap-3">
              <h1 className="text-section text-ink md:text-page">{t.meta.title}</h1>
              <p className="text-body text-ink-2">{t.meta.subtitle}</p>
              <p className="text-body text-ink">{t.meta.concept}</p>
            </div>
            <nav aria-label={t.meta.contents}>
              <ul className="flex flex-wrap gap-x-6 gap-y-2 [@media(pointer:coarse)]:gap-y-6">
                {NAV.map((id) => (
                  <li key={id}>
                    <UiLink href={`#${id}`} quiet className="text-label">
                      {t.nav[id]}
                    </UiLink>
                  </li>
                ))}
              </ul>
            </nav>
          </header>
          <ColourSection t={t} />
          <TypeSection t={t} />
          <SpaceSection t={t} />
          <CardsSection t={t} />
          <ControlsSection t={t} dir={dir} />
          <StatusSection t={t} />
          <RecordDemo lang={lang} />
          <BuyerFlowDemo lang={lang} />
          <LayersDemo lang={lang} />
          <ShellDemo lang={lang} />
        </div>
      </Providers>
    </div>
  )
}
