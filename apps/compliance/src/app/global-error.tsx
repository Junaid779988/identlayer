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
import '@fontsource-variable/readex-pro'
import '@fontsource/ibm-plex-mono/400.css'
import '@fontsource/ibm-plex-mono/500.css'
import { GlobalErrorBody } from '@/components/shell/GlobalErrorBody'
/*
 * Its own file, not a key of system.json: a client component's JSON import is
 * bundled whole, and system.json carried the status page's, the local
 * outbox's and the party link email's words into this chunk, which every
 * page loads (payloads pass; e2e/link-payload.spec.ts reads the chunks).
 */
import fallback from '@/messages/en/fallback.json'
import './globals.css'

const words = fallback.globalError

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
        <GlobalErrorBody retry={retry} words={words} />
      </body>
    </html>
  )
}
