/**
 * The body of the root error page (`src/app/global-error.tsx`), kept apart
 * from it so it imports no style sheet: `e2e/catalogue.spec.ts` renders this
 * same element to take the page's screenshot, since no request can make the
 * root layout fail on demand (catalogue pass, 10 December 2026). The page adds
 * its own <html>, <body>, fonts and styles around it.
 */
import { Button, EmptyState, OrbitIllustration } from '@identlayer/ui'
import { BrandMark } from '../BrandMark'
import type fallback from '@/messages/en/fallback.json'

/** The page's words, `fallback.json` `globalError`, passed in so the spec can read them from the file. */
export type GlobalErrorWords = (typeof fallback)['globalError']

export function GlobalErrorBody({ retry, words }: { retry: () => void; words: GlobalErrorWords }) {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-6 bg-mist px-6 py-16 text-center text-ink" data-testid="global-error">
      <BrandMark />
      <h1 className="text-section">{words.title}</h1>
      <EmptyState
        illustration={<OrbitIllustration />}
        message={words.body}
        action={
          <div className="flex flex-wrap items-center justify-center gap-4">
            <Button onClick={retry}>{words.retry}</Button>
            <Button variant="secondary" asChild>
              <a href="/">{words.home}</a>
            </Button>
          </div>
        }
      />
    </main>
  )
}
