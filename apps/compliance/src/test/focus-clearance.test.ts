/**
 * Brief 6.11 (visible focus rings) and WCAG 2.2 SC 2.4.11 (Focus Not
 * Obscured, Minimum): a control reached by keyboard is not scrolled under the
 * app shell's sticky top bar or under a toast (motion pass, 11 December 2026).
 * The behaviour is checked in a browser by e2e/motion.spec.ts, which failed
 * at 390 without these rules; this holds the pieces together so one cannot
 * be dropped without the other.
 */
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

const ui = path.resolve(import.meta.dirname, '..', '..', '..', '..', 'packages', 'ui')
const read = (file: string) => fs.readFileSync(path.join(ui, file), 'utf8')

describe('focus kept clear of sticky and floating layers', () => {
  it('keeps the top bar height clear above a focused control below md, where the bar is sticky', () => {
    expect(read('src/AppShell.tsx')).toMatch(/<header data-app-bar className="sticky top-0[^"]*\bh-16\b[^"]*\bmd:hidden\b/)
    expect(read('theme.css')).toMatch(/@media \(width < 48rem\) \{\s*html:has\(\[data-app-bar\]\) \{\s*scroll-padding-top: calc\(var\(--spacing\) \* 22\);/)
  })

  it('keeps a toast clear of a focused control while one shows, and leaves room for the last controls', () => {
    const toast = read('src/Toast.tsx')
    expect(toast).toContain("root.style.setProperty('--toast-clearance'")
    expect(toast).toContain("root.style.removeProperty('--toast-clearance')")
    expect(toast).toMatch(/<ToastPrimitive\.Viewport className="[^"]*" ref=\{viewport\} \/>/)
    const theme = read('theme.css')
    /* Checks pass: 8px more at both edges, so the whole ring of a control scrolled into view stays in the window. */
    expect(theme).toMatch(/html \{\s*scroll-padding-top: calc\(var\(--spacing\) \* 6\);\s*scroll-padding-bottom: calc\(var\(--toast-clearance, 0px\) \+ var\(--spacing\) \* 6\);\s*\}/)
    expect(theme).toMatch(/body \{\s*padding-block-end: var\(--toast-clearance, 0px\);\s*\}/)
  })

  it('rests every outline on the ring colour, so a colour transition does not fade the ring in (motion review)', () => {
    expect(read('theme.css')).toMatch(/\*, ::before, ::after \{\s*outline-color: var\(--focus-ring\);\s*\}/)
  })
})
