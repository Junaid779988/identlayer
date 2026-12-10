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
})
