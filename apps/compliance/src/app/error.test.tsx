/**
 * Every segment error page (integration of the team, flows, console and copy
 * passes). "Try again" must call Next's `retry`, which re-fetches and renders
 * the segment again, not `reset`, which only clears the boundary and renders
 * the same failed output again
 * (node_modules/next/dist/docs/app/api-reference/file-conventions/error.md,
 * "retry"). The root `global-error.tsx` has its own test.
 */
import fs from 'node:fs'
import path from 'node:path'
import { isValidElement, type ReactElement, type ReactNode } from 'react'
import { describe, expect, it, vi } from 'vitest'

vi.mock('next-intl', () => ({ useTranslations: () => (key: string) => key }))

type AnyProps = { onClick?: () => void; children?: ReactNode; action?: ReactNode }

function buttons(node: ReactNode, found: Array<() => void> = []): Array<() => void> {
  if (Array.isArray(node)) {
    for (const child of node) buttons(child, found)
    return found
  }
  if (!isValidElement(node)) return found
  const props = (node as ReactElement<AnyProps>).props
  if (typeof props.onClick === 'function') found.push(props.onClick)
  buttons(props.children, found)
  buttons(props.action, found)
  return found
}

function errorPages(dir: string, found: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) errorPages(full, found)
    else if (entry.name === 'error.tsx') found.push(full)
  }
  return found
}

const PAGES = errorPages(import.meta.dirname)

describe('error pages', () => {
  it('finds the error pages', () => {
    expect(PAGES.length).toBeGreaterThan(10)
  })

  it.each(PAGES.map((file) => [path.relative(import.meta.dirname, file), file]))('%s: "Try again" refreshes through retry, not reset', async (_name, file) => {
    const { default: ErrorPage } = (await import(file)) as { default: (props: Record<string, unknown>) => ReactNode }
    const retry = vi.fn()
    const reset = vi.fn()
    const clicks = buttons(ErrorPage({ error: new Error('Demo failure'), retry, reset }))
    expect(clicks).toHaveLength(1)
    clicks[0]!()
    expect(retry).toHaveBeenCalledTimes(1)
    expect(reset).not.toHaveBeenCalled()
  })

  /*
   * Docs pass: an error can come in the middle of a send, after part of it was
   * written or before any of it was, and the page cannot tell which. So no
   * error copy may promise that nothing was lost (STATUS, "Site and error
   * pages"). The words of every error page and of the forms' catch-all error.
   */
  it('no error copy promises that nothing was lost', () => {
    const messages = path.resolve(import.meta.dirname, '..', 'messages', 'en')
    const read = (file: string) => JSON.parse(fs.readFileSync(path.join(messages, file), 'utf8')) as Record<string, Record<string, unknown>>
    const system = read('system.json')
    const words = [
      system['error']?.['body'],
      system['rootError']?.['body'],
      system['onboardingError']?.['body'],
      read('fallback.json')['globalError']?.['body'],
      read('common.json')['linkError']?.['body'],
      read('console.json')['formError']?.['error'],
      (read('programme.json')['shared']?.['error'] as Record<string, unknown> | undefined)?.['error'],
    ]
    for (const text of words) {
      expect(typeof text).toBe('string')
      expect(text).not.toMatch(/nothing (you (entered|gave) )?was lost|was not lost|progress is saved/i)
    }
  })

  /*
   * Docs review: the forms' catch-all error ("error", shown for an unexpected
   * failure on the server or a request that never answered) is the same case
   * in every area. The desk's, the platform team's and onboarding's said
   * "Nothing was saved", but the desk's "Send a link" writes the link and its
   * events first and emails after (`_links.ts`), so a failed email shows that
   * error over a link that exists. Every message file, every key named
   * "error" or under an "errors" group.
   */
  it('no catch-all error in any message file promises that nothing was saved or lost', () => {
    const messages = path.resolve(import.meta.dirname, '..', 'messages', 'en')
    const found: string[] = []
    const walk = (node: unknown, trail: string[]) => {
      if (typeof node === 'string') {
        const key = trail[trail.length - 1] ?? ''
        const inErrors = trail.some((part) => /errors?$/i.test(part))
        if ((key === 'error' || inErrors) && /nothing (you \w+ )?(was|has been) (saved|lost)|was not lost/i.test(node)) found.push(`${trail.join('.')}: ${node}`)
        return
      }
      if (node !== null && typeof node === 'object') for (const [key, value] of Object.entries(node)) walk(value, [...trail, key])
    }
    for (const file of fs.readdirSync(messages).filter((name) => name.endsWith('.json'))) walk(JSON.parse(fs.readFileSync(path.join(messages, file), 'utf8')), [file])
    expect(found).toEqual([])
  })

  /*
   * Parity pass: the catch-all errors of sign-in, sign-up, the second factor,
   * invitations and billing said "Nothing changed", "Nothing was created",
   * "Nothing was sent" and "Nothing happened". A sign-up that fails after the
   * account is made, a reset request whose answer is lost and a checkout
   * opened at Stripe before the error all prove them wrong. No key named
   * "error" in any message file promises that nothing happened.
   */
  it('no catch-all error in any message file promises that nothing happened', () => {
    const messages = path.resolve(import.meta.dirname, '..', 'messages', 'en')
    const found: string[] = []
    const walk = (node: unknown, trail: string[]) => {
      if (typeof node === 'string') {
        if (trail[trail.length - 1] === 'error' && /\bnothing (changed|happened|was (created|sent|charged|saved|done|written|recorded)|has (changed|happened))\b/i.test(node)) found.push(`${trail.join('.')}: ${node}`)
        return
      }
      if (node !== null && typeof node === 'object') for (const [key, value] of Object.entries(node)) walk(value, [...trail, key])
    }
    for (const file of fs.readdirSync(messages).filter((name) => name.endsWith('.json'))) walk(JSON.parse(fs.readFileSync(path.join(messages, file), 'utf8')), [file])
    expect(found).toEqual([])
  })
})
