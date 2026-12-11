import { cx } from '@identlayer/ui'
import { Fragment, type ReactNode } from 'react'

/** A page section. Sections sit 64px apart; the title and intro form a reading column. */
export function Section({ id, title, intro, children }: { id: string; title: string; intro: string; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="flex scroll-mt-8 flex-col gap-8">
      <div className="flex max-w-reading flex-col gap-2">
        <h2 id={`${id}-title`} className="text-section text-ink">
          {title}
        </h2>
        <p className="text-body text-pretty text-ink-2">{intro}</p>
      </div>
      {children}
    </section>
  )
}

/** A named part of a section: a card-title heading, an optional note, then the specimens. */
export function Sub({
  title,
  note,
  children,
  className,
}: {
  title: string
  note?: string
  children: ReactNode
  className?: string
}) {
  return (
    <div className={cx('flex min-w-0 flex-col gap-6', className)}>
      <div className="flex max-w-reading flex-col gap-1">
        <h3 className="text-card text-ink">{title}</h3>
        {note !== undefined ? <p className="text-label font-normal text-pretty text-ink-2">{note}</p> : null}
      </div>
      {children}
    </div>
  )
}

/** A specimen with a caption naming its state. */
export function Specimen({ label, children, className, 'data-testid': testId }: { label: ReactNode; children: ReactNode; className?: string; 'data-testid'?: string }) {
  return (
    <div className={cx('flex min-w-0 flex-col items-start gap-2', className)} data-testid={testId}>
      <div className="text-caption text-ink-2">{label}</div>
      {children}
    </div>
  )
}

/** Identifiers, hashes and amounts: mono with tabular figures. */
export function Mono({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <span className={cx('font-mono tabular-nums', className)}>
      {children}
    </span>
  )
}

/** Like fill(), but a value can be an element, for example a hex code set in mono. */
export function Filled({ template, values }: { template: string; values: Record<string, ReactNode> }) {
  const parts = template.split(/(\{\w+\})/)
  return (
    <>
      {parts.map((part, index) => {
        const key = /^\{(\w+)\}$/.exec(part)?.[1]
        return <Fragment key={index}>{key !== undefined && key in values ? values[key] : part}</Fragment>
      })}
    </>
  )
}

/** The 12 column grid with 24px gutters. Children set their own spans from lg up. */
export function Grid({ children, className, 'data-testid': testId }: { children: ReactNode; className?: string; 'data-testid'?: string }) {
  return (
    <div className={cx('grid grid-cols-1 gap-6 lg:grid-cols-12', className)} data-testid={testId}>
      {children}
    </div>
  )
}
