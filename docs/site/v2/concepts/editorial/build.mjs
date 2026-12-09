// Builds index.html from src.html: inlines the fonts (base64) and the logo.
// Run from the repository root: node docs/site/v2/concepts/editorial/build.mjs
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
const here = dirname(fileURLToPath(import.meta.url))
const root = join(here, '../../../../..')
const pn = join(root, 'node_modules/.pnpm')
const b64 = (p) => readFileSync(p).toString('base64')
const readex = join(pn, '@fontsource-variable+readex-pro@5.3.1/node_modules/@fontsource-variable/readex-pro/files/readex-pro-latin-full-normal.woff2')
const mono = (w, s = 'normal') => join(pn, `@fontsource+ibm-plex-mono@5.3.2/node_modules/@fontsource/ibm-plex-mono/files/ibm-plex-mono-latin-${w}-${s}.woff2`)
const lockup = readFileSync(join(root, 'apps/compliance/public/brand/logo-lockup.svg'), 'utf8')
const d = lockup.match(/ d="([^"]+)"/)[1]
const logo = `<svg viewBox="0 0 356 80" role="img" aria-label="identlayer"><path fill="currentColor" d="${d}"/></svg>`
const logoSmall = `<svg class="lg" viewBox="0 0 356 80" aria-hidden="true"><path fill="#15203A" d="${d}"/></svg>`
let html = readFileSync(join(here, 'src.html'), 'utf8')
html = html
  .replace('{{READEX}}', b64(readex))
  .replace('{{MONO400}}', b64(mono(400)))
  .replace('{{MONO500}}', b64(mono(500)))
  .replace('{{MONO400I}}', b64(mono(400, 'italic')))
  .replaceAll('{{LOGO}}', logo)
  .replaceAll('{{LOGO_SMALL}}', logoSmall)
writeFileSync(join(here, 'index.html'), html)
console.log('index.html', html.length, 'bytes')
