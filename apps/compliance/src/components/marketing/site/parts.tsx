/**
 * Building blocks every marketing page uses. See docs/site/SYSTEM.md.
 *
 * - `Section`: one band of the page. `tone` alternates canvas and mist, and
 *   only where the content changes kind (words on canvas, product on mist).
 * - `Heading`: section h2 at the site's sizes (49, 39 on tablets, 32 on phones).
 * - `Lead`: a section's lead paragraph, 20 px, within the measure.
 * - `CtaPair`: "Get started" and "Book a walkthrough", the site's two actions.
 * - `ArrowLink`: "See the real estate pack" style links; the arrow moves 4 px on hover.
 * - `Caption`: the line under a product picture that says whose view it is.
 */
import { cx } from '@identlayer/ui'
import { ArrowRight } from 'lucide-react'
import NextLink from 'next/link'
import type { ReactNode } from 'react'
import { ROUTES } from './links'

export function Section({
  tone = 'canvas',
  id,
  labelledBy,
  className,
  innerClassName,
  children,
}: {
  tone?: 'canvas' | 'mist'
  id?: string
  labelledBy?: string
  className?: string
  innerClassName?: string
  children: ReactNode
}) {
  return (
    <section id={id} aria-labelledby={labelledBy} className={cx('mk-section', tone === 'mist' && 'mk-mist', className)}>
      <div className={cx('mk-wrap', innerClassName)}>{children}</div>
    </section>
  )
}

export function Heading({ id, as: Tag = 'h2', className, children }: { id?: string; as?: 'h2' | 'h3'; className?: string; children: ReactNode }) {
  return (
    <Tag id={id} className={cx('mk-h2', className)}>
      {children}
    </Tag>
  )
}

export function Lead({ className, children }: { className?: string; children: ReactNode }) {
  return <p className={cx('mk-lead', className)}>{children}</p>
}

export function CtaPair({ start, walkthrough, className }: { start: string; walkthrough: string; className?: string }) {
  return (
    <div className={cx('mk-cta', className)}>
      <NextLink href={ROUTES.start} className="mk-btn mk-btn-primary">
        {start}
      </NextLink>
      <NextLink href={ROUTES.walkthrough} className="mk-btn mk-btn-quiet">
        {walkthrough}
      </NextLink>
    </div>
  )
}

export function ArrowLink({ href, className, children }: { href: string; className?: string; children: ReactNode }) {
  return (
    <NextLink href={href} className={cx('mk-arrow', className)}>
      {children}
      <ArrowRight aria-hidden size={18} strokeWidth={1.75} />
    </NextLink>
  )
}

/** The arrow alone, for a card that is itself the link. */
export function Arrow() {
  return <ArrowRight aria-hidden size={18} strokeWidth={1.75} className="mk-arrow-icon" />
}

export function Caption({ className, children }: { className?: string; children: ReactNode }) {
  return <p className={cx('mk-caption', className)}>{children}</p>
}
