import { useTranslations } from 'next-intl'
import { Suspense, type ReactNode } from 'react'

/**
 * The route-level skeleton of a page for one record.
 *
 * A record page has no loading.tsx above it, because a loading state starts
 * the response with status 200 before the page can call notFound(). So the
 * page gates itself, reads the record and calls notFound() first, and only
 * then hands the rest of its work to this boundary: the response is still
 * decided before anything streams, and the body streams in under the
 * skeleton. src/test/boundaries.test.ts checks every record page does this.
 *
 *   const view = await orNotFound(partyForAgent(page.ctx, { partyId }))
 *   if (view === null) notFound()
 *   return <RecordSuspense>{async () => { ...; return <div>...</div> }}</RecordSuspense>
 *
 * Never call notFound() inside the render function: by then the response has
 * started, and the answer would be a 200.
 */
export function RecordSuspense({ children }: { children: () => Promise<ReactNode> }) {
  return (
    <Suspense fallback={<RecordSkeleton />}>
      <Deferred render={children} />
    </Suspense>
  )
}

async function Deferred({ render }: { render: () => Promise<ReactNode> }) {
  return <>{await render()}</>
}

/** Shared words only and no shape of the record: the same skeleton for every record page. */
export function RecordSkeleton() {
  const t = useTranslations('common')
  return (
    <div className="flex flex-col gap-16" role="status" aria-busy="true" data-testid="record-loading">
      <span className="sr-only">{t('loading')}</span>
      <div aria-hidden className="flex flex-col gap-3">
        <div className="h-4 w-24 rounded-control bg-line motion-safe:animate-pulse" />
        <div className="h-8 w-2/3 max-w-reading rounded-control bg-line motion-safe:animate-pulse" />
        <div className="h-4 w-1/3 rounded-control bg-line motion-safe:animate-pulse" />
      </div>
      <div aria-hidden className="grid gap-16 lg:grid-cols-12 lg:gap-6">
        <div className="flex flex-col gap-16 lg:col-span-8">
          <div className="h-40 rounded-index bg-line motion-safe:animate-pulse" />
          <div className="h-16 rounded-row bg-line motion-safe:animate-pulse" />
          <div className="h-16 rounded-row bg-line motion-safe:animate-pulse" />
        </div>
        <div className="h-64 rounded-index bg-line motion-safe:animate-pulse lg:col-span-4" />
      </div>
    </div>
  )
}
