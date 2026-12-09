/**
 * Rich message rendering for the marketing site. Every message may use the
 * demo names and amounts (graphics/demo.ts) and the citations (home/cite.ts)
 * as placeholders, and these tags:
 *
 *   <n>1</n>   a footnote marker; links to the note with the same number
 *   <b>..</b>  the one bold sentence of a standfirst
 *   <u>..</u>  the cobalt rule under the deciding officer's name
 *   <m></m>    a line break on phones only;  <d></d>  on wider screens only
 *
 * `scope` keeps footnote anchors unique when a note is printed twice on one
 * page (note 4 on the home page).
 */
import type { ReactNode } from 'react'
import { CITE } from '../home/cite'
import { DEMO_WORDS } from '../graphics/demo'

export const WORDS = { ...DEMO_WORDS, ...CITE }

export function tags(scope: string) {
  return {
    n: (chunks: ReactNode) => (
      <sup className="ed-sup">
        <a href={`#${scope}-note-${String(chunks)}`} aria-label={`Note ${String(chunks)}`}>
          {chunks}
        </a>
      </sup>
    ),
    b: (chunks: ReactNode) => <b>{chunks}</b>,
    u: (chunks: ReactNode) => <u className="ed-signed-name">{chunks}</u>,
    m: () => <br className="ed-br-phone" />,
    d: () => <br className="ed-br-wide" />,
  }
}

/** Anything with a `rich` method, typed loosely so one helper serves every namespace. */
type Rich = { rich: (key: never, values?: never) => ReactNode }

/** `say(t, 'p1', 'files')`: the message, with every placeholder and tag filled in. `extra` adds a page's own placeholders. */
export function say<T extends Rich>(t: T, key: Parameters<T['rich']>[0], scope = 'page', extra: Record<string, string> = {}): ReactNode {
  const rich = t.rich as unknown as (key: string, values: Record<string, unknown>) => ReactNode
  return rich(key as string, { ...WORDS, ...extra, ...tags(scope) })
}

/** Plain text with placeholders filled in, for accessible names and attributes. */
type Plain = { (key: never, values?: never): string }
export function plain<T extends Plain>(t: T, key: Parameters<T>[0], values: Record<string, string> = {}): string {
  const fn = t as unknown as (key: string, values: Record<string, string>) => string
  return fn(key as string, { ...WORDS, ...values })
}
