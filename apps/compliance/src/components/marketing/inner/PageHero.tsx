/**
 * The first screen of an inner page: a centred h1 at 61 px, one subline, and
 * an optional picture under them. Not wrapped in Reveal: like the home hero,
 * it arrives with the CSS entrance (inner.css), which needs no script.
 */
import { cx } from '@identlayer/ui'
import type { ReactNode } from 'react'

export function PageHero({ id, title, sub, className, children }: { id: string; title: string; sub: string; className?: string; children?: ReactNode }) {
  return (
    <section aria-labelledby={id} className={cx('mk-ph', className)}>
      <div className="mk-wrap mk-ph-in">
        <h1 id={id} className="mk-ph-title">
          {title}
        </h1>
        <p className="mk-ph-sub">{sub}</p>
        {children ? <div className="mk-ph-after">{children}</div> : null}
      </div>
    </section>
  )
}
