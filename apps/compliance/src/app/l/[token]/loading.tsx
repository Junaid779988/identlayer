import { getTranslations } from 'next-intl/server'

/** Shown while the link is checked. The shape of the first screen, with nothing in it that could be read as an answer. */
export default async function LinkLoading() {
  const t = await getTranslations('link')
  return (
    <div className="min-h-dvh bg-canvas text-ink">
      <main className="mx-auto flex min-h-dvh w-full max-w-[560px] flex-col gap-8 px-5 pt-8 pb-12 sm:pt-12" aria-busy="true" data-testid="link-loading">
        <p role="status" className="sr-only">
          {t('loading')}
        </p>
        <div aria-hidden className="flex flex-col gap-8">
          <div className="flex items-center gap-3">
            <span className="size-8 rounded-control bg-mist" />
            <span className="h-4 w-32 rounded-full bg-mist" />
          </div>
          <div className="flex flex-col gap-3">
            <span className="h-8 w-48 rounded-full bg-mist" />
            <span className="h-4 w-full rounded-full bg-mist" />
            <span className="h-4 w-full rounded-full bg-mist" />
            <span className="h-4 w-32 rounded-full bg-mist" />
          </div>
          <span className="h-48 w-full rounded-index bg-mist" />
          <span className="h-12 w-full rounded-control bg-mist" />
        </div>
      </main>
    </div>
  )
}
