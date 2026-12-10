'use client'

/**
 * The last error page: shown when the root layout itself fails, so it brings
 * its own <html> and <body>, its own styles and fonts, and its own words
 * (nextjs.org/docs/app/api-reference/file-conventions/error, "global-error").
 * Every other failure lands on src/app/error.tsx inside the layout.
 *
 * Same visual language as error.tsx and the calm 404: the brand, a section
 * heading, the orbit drawing and one action. It shows no detail of what
 * failed: details go to the server log, never to the screen. The home link is
 * a plain anchor, a full reload, because the client router may be what broke.
 */
import { Button, EmptyState, OrbitIllustration } from '@identlayer/ui'
import '@fontsource-variable/readex-pro'
import '@fontsource/ibm-plex-mono/400.css'
import '@fontsource/ibm-plex-mono/500.css'
import { BrandMark } from '@/components/BrandMark'
import system from '@/messages/en/system.json'
import './globals.css'

const words = system.globalError

/*
 * "Try again" calls `retry`, which refreshes the router and then renders
 * again (stable since Next 16.3; error.md, "retry"). `reset` only clears the
 * boundary, so the same failed root layout would render again.
 */
export default function GlobalError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <html lang="en" dir="ltr">
      <head>
        <title>{words.tab}</title>
        <meta name="robots" content="noindex" />
      </head>
      <body>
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
      </body>
    </html>
  )
}
