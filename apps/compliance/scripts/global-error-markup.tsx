/**
 * Prints the root error page's body (`GlobalErrorBody`, in the words of
 * `fallback.json` `globalError`) as static HTML, for `e2e/catalogue.spec.ts`.
 * Playwright rewrites the JSX of the modules a spec imports, so the spec runs
 * this through jiti instead:
 *
 *   JITI_JSX=1 node_modules/.bin/jiti scripts/global-error-markup.tsx
 */
import * as React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { GlobalErrorBody } from '../src/components/shell/GlobalErrorBody'
import fallback from '../src/messages/en/fallback.json'

/* jiti compiles JSX to the classic React.createElement calls. */
;(globalThis as { React?: typeof React }).React = React

process.stdout.write(renderToStaticMarkup(React.createElement(GlobalErrorBody, { retry: () => undefined, words: fallback.globalError })))
