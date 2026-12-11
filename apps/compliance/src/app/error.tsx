'use client'

import { Button } from '@identlayer/ui'
import { useTranslations } from 'next-intl'
import { BrandMark } from '@/components/BrandMark'

/**
 * The root error page. It shows no detail of what failed: details go to the server log, never to the screen.
 * "Try again" calls Next's `retry`, which re-fetches and renders the segment again; `reset` only clears
 * the boundary and renders the same failed server output (node_modules/next/dist/docs/app/api-reference/file-conventions/error.md,
 * "retry"). Same fix as `global-error.tsx` (copy pass review).
 *
 * Who reaches it (claims gate pass, 11 December 2026): an error.tsx "does not wrap the layout.js or
 * template.js above it in the same segment" (error.md, "Reference"), so a failure in any segment's own
 * layout passes its error page by and lands here: the marketing site's layout (a visitor), the party
 * link's layout (a buyer, seller or owner), the sign-in and sign-up pages (someone with no team yet), as
 * well as a staff surface's layout and the pages with no error page of their own. So its words
 * (`system.rootError`) fit every one of them: no administrator, no team, no sign-in. The staff segments'
 * own error pages keep `system.error`. The home link is a plain anchor, a full reload, because the layout
 * that failed may be what the client router would keep.
 */
export default function ErrorPage({ retry }: { error: unknown; retry: () => void }) {
  const t = useTranslations('system')
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-6 bg-mist px-6 py-16 text-center text-ink" data-testid="error-page">
      <BrandMark />
      <div className="flex max-w-[52ch] flex-col gap-3">
        <h1 className="text-section">{t('rootError.title')}</h1>
        <p className="text-body text-ink-2">{t('rootError.body')}</p>
      </div>
      <div className="flex flex-wrap items-center justify-center gap-4">
        <Button onClick={retry}>{t('rootError.retry')}</Button>
        <Button variant="secondary" asChild>
          <a href="/">{t('rootError.home')}</a>
        </Button>
      </div>
    </main>
  )
}
