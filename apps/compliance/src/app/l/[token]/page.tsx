import type { SectorPackId } from '@identlayer/core'
import { BrandScope } from '@identlayer/ui'
import type { Metadata } from 'next'
import { getMessages, getTranslations } from 'next-intl/server'
import type { ReactNode } from 'react'
import { BrandMark } from '@/components/BrandMark'
import { LinkFlow } from '@/components/link/LinkFlow'
import { countryChoices } from '@/components/workspace/countryFields'
import { StatusPanel } from '@/components/link/StatusPanel'
import { fill, type LinkSector } from '@/components/link/copy'
import { developerShareFor, linkCopyFor, type LinkMessages } from '@/components/link/sector-copy'
import { sectorColourOf } from '@/config/console-sector'
import { ReuseStep } from '@/components/reuse/ReuseStep'
import { formatDate, formatDateTime } from '@/i18n/format'
import { openLinkPage } from '@/server/context'
import { failIfArmed } from '@/server/test-failure'
import { brandingLogo, linkFlowView, linkSectorOf, reuseOfferForLink } from '@/server/usecases'

export const dynamic = 'force-dynamic'

/* A private link: keep it out of search engines and out of the Referer header of anything the page loads. */
export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('link')
  /* Its own description: left out, the root layout's ("Compliance for UAE real estate brokers") is inherited, and a dealer's customer would read it in the page and in a messaging app's link preview (sector pass review). */
  return { title: t('meta.title'), description: t('meta.description'), robots: { index: false, follow: false }, referrer: 'no-referrer' }
}

/** The one column every link screen sits in: canvas, 560 wide at most, the product's name quiet at the foot. */
function Sheet({ testId, header, footer, children }: { testId: string; header: ReactNode; footer: ReactNode; children: ReactNode }) {
  return (
    <div className="min-h-dvh bg-canvas text-ink">
      <main id="main-content" className="mx-auto flex min-h-dvh w-full max-w-[560px] flex-col gap-8 px-5 pt-8 pb-12 sm:pt-12" data-testid={testId}>
        {header}
        <div className="flex-1">{children}</div>
        {footer}
      </main>
    </div>
  )
}

/**
 * The words and colour of the link holder's sector (sector pass): the sector
 * pack's own keys laid over link.json, with no other sector's words, and its
 * colour token. Real estate's words are the base.
 */
function sectorCopy(packId: SectorPackId, messages: LinkMessages) {
  const sector: LinkSector = { colour: sectorColourOf(packId), developerShare: developerShareFor(packId) }
  return { copy: linkCopyFor(packId, messages), sector }
}

export default async function PartyLinkPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  const t = await getTranslations('link')
  const page = await openLinkPage(token)

  if (page.kind === 'closed') {
    /* One page for every reason a link does not open: expired, wrong or never issued. Only "slow down" differs. A used link opens the status page until it expires (open question 164). */
    const key = page.reason === 'rate_limited' ? 'rateLimited' : 'unavailable'
    return (
      <Sheet testId="link-unavailable" header={<BrandMark />} footer={null}>
        <div className="flex flex-col gap-3">
          <h1 className="text-section">{t(`${key}.title`)}</h1>
          <p className="text-body text-ink-2">{t(`${key}.body`)}</p>
        </div>
      </Sheet>
    )
  }

  if (page.kind === 'status') {
    /* A used link: the person's own progress and nothing else, no action, no step to go back to. */
    const { link: messages } = await getMessages()
    const { copy } = sectorCopy(page.packId, messages as LinkMessages)
    const status = page.status
    return (
      <Sheet testId="link-status-page" header={<BrandMark />} footer={null}>
        <div className="flex flex-col gap-8">
          <div className="flex flex-col gap-3">
            <h1 className="text-section">{copy.status.revisitTitle}</h1>
            <p className="text-body text-ink-2">{fill(copy.status.revisitBody, { organisation: status.organisation, date: formatDate(status.sentAt) })}</p>
          </div>
          <StatusPanel status={status} copy={copy} />
        </div>
      </Sheet>
    )
  }

  const opened = page
  /* Test only (IDENTLAYER_TEST_ERROR_PAGES, src/server/test-failure.ts): reaches this segment's error.tsx, and so the link layout's words, through a real failed request (payloads pass). Off, nothing is read. */
  failIfArmed('link')
  const view = await linkFlowView(opened.ctx)
  const { link: messages, reuse: reuseMessages } = await getMessages()
  const { copy, sector } = sectorCopy(await linkSectorOf(opened.ctx), messages as LinkMessages)
  /* M10, behind the reusableIdentity flag: the reuse step in front of the flow. `none` leaves the page as it was. */
  const reuse = await reuseOfferForLink(opened.ctx)
  const organisation = view.organisation.name
  /* The brokerage's logo, checked again as it is read, inlined as a data: address so the page loads nothing else (and the token never travels in a Referer). */
  const logo = await brandingLogo(opened.ctx)
  return (
    <BrandScope accent={view.organisation.accentColour}>
      <Sheet
        testId="link-open"
        header={
          <header className="flex min-w-0 items-center gap-3" data-testid="link-brand">
            {logo !== null ? (
              // eslint-disable-next-line @next/next/no-img-element -- a data: address checked on the server.
              <img src={logo.src} alt={organisation} width={logo.width} height={logo.height} className="h-10 w-auto max-w-[200px] object-contain" data-testid="link-logo" />
            ) : (
              <>
                <span aria-hidden className="flex size-8 shrink-0 items-center justify-center rounded-control bg-accent text-label text-white">
                  {organisation.trim().charAt(0).toUpperCase()}
                </span>
                <span className="truncate text-label text-ink">{organisation}</span>
              </>
            )}
          </header>
        }
        footer={
          <footer className="flex items-center justify-center gap-2 text-caption font-normal text-ink-2">
            <span>{t('shell.footer')}</span>
            <BrandMark size={16} tone="ink" />
          </footer>
        }
      >
        {reuse.state === 'none' ? (
          <LinkFlow initial={view} copy={copy} sector={sector} expires={formatDateTime(opened.expiresAt)} countries={countryChoices()} />
        ) : (
          <ReuseStep
            view={reuse}
            copy={{ offer: reuseMessages.offer, consent: reuseMessages.consent, done: reuseMessages.done, shared: reuseMessages.shared, errors: reuseMessages.errors }}
            dates={{ verified: formatDate(reuse.verifiedAt), shared: reuse.state === 'shared' ? formatDate(reuse.sharedAt) : null, withdrawn: reuse.state === 'shared' && reuse.withdrawnAt !== null ? formatDate(reuse.withdrawnAt) : null }}
          >
            <LinkFlow initial={view} copy={copy} sector={sector} expires={formatDateTime(opened.expiresAt)} countries={countryChoices()} />
          </ReuseStep>
        )}
      </Sheet>
    </BrandScope>
  )
}
