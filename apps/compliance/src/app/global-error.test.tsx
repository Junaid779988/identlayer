/**
 * The root error page (copy pass review, 10 December 2026). "Try again" must
 * call Next's `retry`, which refreshes the router before rendering again; the
 * old `reset` only clears the boundary and renders the same failed root
 * layout again (node_modules/next/dist/docs/app/api-reference/file-conventions/error.md,
 * "retry", stable since v16.3.0; next/dist/client/components/error-boundary.js).
 */
import { isValidElement, type ReactElement, type ReactNode } from 'react'
import { describe, expect, it, vi } from 'vitest'
import GlobalError from './global-error'
import { GlobalErrorBody } from '@/components/shell/GlobalErrorBody'

type AnyProps = { onClick?: () => void; children?: ReactNode; action?: ReactNode }

function buttons(node: ReactNode, found: Array<() => void> = []): Array<() => void> {
  if (Array.isArray(node)) {
    for (const child of node) buttons(child, found)
    return found
  }
  if (!isValidElement(node)) return found
  /* The page's body is its own component (catalogue pass), so render it to reach its buttons. */
  if (node.type === GlobalErrorBody) return buttons(GlobalErrorBody(node.props as Parameters<typeof GlobalErrorBody>[0]), found)
  const props = (node as ReactElement<AnyProps>).props
  if (typeof props.onClick === 'function') found.push(props.onClick)
  buttons(props.children, found)
  buttons(props.action, found)
  return found
}

describe('global error page', () => {
  it('"Try again" refreshes through retry, not reset', () => {
    const retry = vi.fn()
    const reset = vi.fn()
    const page = (GlobalError as unknown as (props: Record<string, unknown>) => ReactNode)({ error: new Error('Demo failure'), retry, reset })
    const clicks = buttons(page)
    expect(clicks).toHaveLength(1)
    clicks[0]!()
    expect(retry).toHaveBeenCalledTimes(1)
    expect(reset).not.toHaveBeenCalled()
  })
})
