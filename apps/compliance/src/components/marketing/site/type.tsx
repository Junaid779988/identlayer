/**
 * The site's furniture (docs/site/v2/DIRECTION.md, sections 1, 3 and 4):
 * the section with its ink rule, the display head, the lede, body copy,
 * footnotes, labels and the two kinds of button. Server components. Layout
 * placement (which columns a piece takes) is set by the section's own class
 * in site.css, so these stay plain.
 */
import NextLink from 'next/link'
import type { ReactNode } from 'react'

const cx = (...names: (string | false | undefined)[]) => names.filter(Boolean).join(' ')

/** A section of the page: 96 px above at every width (`--site-section-gap`, brief 6.5 "96 on marketing pages"; question 272), a 12-column grid inside. Pass `rule` to open on the ink rule. */
export function Section({ id, className, labelledBy, rule = true, children }: { id?: string; className?: string; labelledBy?: string; rule?: boolean; children: ReactNode }) {
  return (
    <section id={id} className={cx('ed-sec', className)} aria-labelledby={labelledBy}>
      <div className="ed-wrap ed-grid">
        {rule ? <div className="ed-rule" aria-hidden /> : null}
        {children}
      </div>
    </section>
  )
}

export type HeadSize = '4xl' | '3xl' | '2xl' | 'xl'

/** A display head. `4xl` is the home hero only; `3xl` one statement per page; `2xl` section heads; `xl` closing and inner page heads. */
export function Head({ as: Tag = 'h2', size = '2xl', id, className, children }: { as?: 'h1' | 'h2'; size?: HeadSize; id?: string; className?: string; children: ReactNode }) {
  return (
    <Tag id={id} className={cx('ed-head', `ed-head-${size}`, className)}>
      {children}
    </Tag>
  )
}

/** Lede paragraphs at 25 px (20 on a phone). */
export function Lede({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={cx('ed-lede', className)}>{children}</div>
}

/** Body copy at 20 px (18 on a phone). */
export function Body({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={cx('ed-body', className)}>{children}</div>
}

/** Footnotes, in mono, numbered in cobalt. `scope` matches the scope of the markers that point here. */
export function Notes({ scope, notes, label, className }: { scope: string; notes: readonly { n: string; text: ReactNode }[]; label?: string; className?: string }) {
  return (
    <aside className={cx('ed-notes', className)} aria-label={label}>
      {notes.map((note) => (
        <p key={note.n} id={`${scope}-note-${note.n}`}>
          <b>{note.n}</b>
          {note.text}
        </p>
      ))}
    </aside>
  )
}

/** A label over a drawing: "Sara Demo, compliance officer, sees". */
export function Label({ className, children }: { className?: string; children: ReactNode }) {
  return <p className={cx('ed-label', className)}>{children}</p>
}

/** A pill button. `fill` is cobalt and is the page's main action; `line` is the ink outline. */
export function Button({ href, variant = 'fill', className, children }: { href: string; variant?: 'fill' | 'line'; className?: string; children: ReactNode }) {
  return (
    <NextLink href={href} className={cx('ed-btn', variant === 'fill' ? 'ed-btn-fill' : 'ed-btn-line', className)}>
      {children}
    </NextLink>
  )
}

/** A text link with a 1 px rule under it. */
export function TextLink({ href, className, children, testId }: { href: string; className?: string; children: ReactNode; testId?: string }) {
  return (
    <NextLink href={href} className={cx('ed-textlink', className)} data-testid={testId}>
      {children}
    </NextLink>
  )
}
