/**
 * Claims pass (11 December 2026): the public routes have error pages of their
 * own. The root `app/error.tsx` (`system.error`) ends "tell your
 * administrator", which fits a signed-in team, not a visitor to the marketing
 * site or someone checking a buyer file at /f/[fileNumber] without an account.
 * `error.test.tsx` already holds every error page to one "Try again" that
 * calls `retry`; this holds the words.
 */
import fs from 'node:fs'
import path from 'node:path'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import system from '@/messages/en/system.json'

const lookup = (key: string): string => {
  const value = key.split('.').reduce<unknown>((at, part) => (at as Record<string, unknown> | undefined)?.[part], system)
  if (typeof value !== 'string') throw new Error(`No system message ${key}`)
  return value
}

vi.mock('next-intl', () => ({ useTranslations: (namespace: string) => (key: string) => (namespace === 'system' ? lookup(key) : `${namespace}.${key}`) }))

const PAGES = [
  { name: 'marketing site', file: '(marketing)/error.tsx', words: system.publicError.site },
  { name: 'public file check', file: 'f/[fileNumber]/error.tsx', words: system.publicError.file },
] as const

async function render(file: string): Promise<string> {
  const { default: Page } = (await import(path.join(import.meta.dirname, file))) as { default: (props: { error: unknown; retry: () => void }) => React.ReactElement }
  return renderToStaticMarkup(Page({ error: new Error('Test failure while reading DEMO-FAIL-0001 Demo Failing Buyer'), retry: () => undefined }))
}

describe('error pages of the public routes', () => {
  it('the staff segments\' error pages still speak to a signed-in team, which is why the public routes need their own', () => {
    expect(system.error.body).toMatch(/administrator/)
  })

  /*
   * Claims gate pass: a failure in the marketing layout itself (or the party
   * link's, or the sign-in pages') passes the segment's own error.tsx by and
   * reaches the root app/error.tsx ("does not wrap the layout.js or
   * template.js above it in the same segment",
   * node_modules/next/dist/docs/app/api-reference/file-conventions/error.md).
   * So the root page's words must fit every audience it can reach.
   */
  it('the root error page reads its own words, which fit any audience, and offers the home page by a full reload', async () => {
    const source = fs.readFileSync(path.join(import.meta.dirname, 'error.tsx'), 'utf8')
    expect(source).toContain("t('rootError.body')")
    expect(source).not.toContain("t('error.body')")
    const html = await render('error.tsx')
    for (const text of Object.values(system.rootError)) expect(html).toContain(text.replace(/’/g, '&#x27;').replace(/'/g, '&#x27;'))
    expect(html).not.toMatch(/administrator|DEMO-FAIL|Demo Failing/i)
    expect(html).not.toContain(system.error.body)
    expect(html).toContain('href="/"')
  })

  it.each(PAGES.map((page) => [page.name, page] as const))('%s: has its own error page, in its own words, with no administrator and no detail of the failure', async (_name, page) => {
    expect(fs.existsSync(path.join(import.meta.dirname, page.file))).toBe(true)
    const html = await render(page.file)
    for (const text of [page.words.title, page.words.body, page.words.retry]) expect(html).toContain(text.replace(/’/g, '&#x27;').replace(/'/g, '&#x27;'))
    expect(html).not.toMatch(/administrator|DEMO-FAIL|Demo Failing/i)
    expect(html).not.toContain(system.error.body)
    expect(html).toContain('href="/"')
  })

  it('the words fit a visitor with no account (the root error page\'s too): no administrator, no team, no sign-in, no em dash, and no promise that nothing was lost', () => {
    for (const words of [system.publicError.site, system.publicError.file, system.rootError]) {
      const text = Object.values(words).join(' ')
      expect(text).not.toMatch(/administrator|your team|sign(ed)? in|officer/i)
      expect(text).not.toMatch(/nothing (you \w+ )?(was|has been) (saved|lost)|was not lost/i)
      expect(text.includes(String.fromCharCode(0x2014))).toBe(false)
    }
  })

  it('the file check says the failure says nothing against the file', () => {
    expect(system.publicError.file.body).toMatch(/does not mean the file is wrong/)
    expect(system.publicError.site.body).toMatch(/send it again/)
  })
})
