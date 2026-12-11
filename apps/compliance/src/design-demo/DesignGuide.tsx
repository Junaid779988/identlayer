import { Logo, Link as UiLink } from '@identlayer/ui'
import { BuyerFlowDemo } from './BuyerFlowDemo'
import { CardsSection } from './CardsSection'
import { ColourSection } from './ColourSection'
import { ControlsSection } from './ControlsSection'
import { LayersDemo } from './LayersDemo'
import { LogoSection } from './LogoSection'
import { messages as t } from './messages'
import { Providers } from './Providers'
import { RecordDemo } from './RecordDemo'
import { RecordKinds } from './RecordKinds'
import { ShellDemo } from './ShellDemo'
import { SpaceSection } from './SpaceSection'
import { StatusSection } from './StatusSection'
import { TypeSection } from './TypeSection'

const NAV = ['logo', 'colour', 'type', 'space', 'cards', 'controls', 'status', 'record', 'buyer', 'layers', 'shell'] as const

export function DesignGuide() {
  return (
    /*
     * The measure is set here in em because 68ch of Readex Pro holds about 87 characters:
     * ch is the width of a zero, which is wider than the average letter. 30em keeps
     * every line at or under 68. The same value belongs in tokens.css as --measure.
     */
    <div lang="en" dir="ltr" className="min-h-dvh bg-mist text-ink [--measure:30em]">
      <Providers>
        <div className="mx-auto flex w-full max-w-content flex-col gap-16 px-[var(--page-pad)] pt-8 pb-24 md:pt-12">
          <header className="flex flex-col gap-8">
            <Logo size={28} />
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
          <LogoSection t={t} />
          <ColourSection t={t} />
          <TypeSection t={t} />
          <SpaceSection t={t} />
          <CardsSection t={t} />
          <ControlsSection t={t} />
          <StatusSection t={t} />
          <RecordDemo>
            <RecordKinds t={t} />
          </RecordDemo>
          <BuyerFlowDemo />
          <LayersDemo />
          <ShellDemo />
        </div>
      </Providers>
    </div>
  )
}
