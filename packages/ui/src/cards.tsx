import { Slot } from '@radix-ui/react-slot'
import type { ComponentPropsWithRef, ReactNode } from 'react'
import { cx, focusRing } from './cx'
import { sectorTab, sectorTint, statusDot, statusTint, type Sector, type Status } from './sectors'

/**
 * The card family (brief 6.6). Each card has its own radius and treatment so a
 * screen reads as a hierarchy. Cards are never nested more than one level deep.
 * Each card's face carries `data-card` (its kind), so that rule can be checked
 * on the page (apps/compliance src/test/card-nesting.ts and
 * e2e/card-nesting.spec.ts).
 */

type CardBaseProps = {
  /** Render the child element as the card, for links and buttons. */
  asChild?: boolean
  /** Hover deepens the border to ink-3. No lift, no shadow. */
  interactive?: boolean
  /** Adds the 2px cobalt-500 outline. */
  selected?: boolean
}

const hoverEdge = 'transition-colors duration-150 hover:border-ink-3'
const selectedRing = 'outline-2 outline-offset-0 outline-cobalt-500'

/* Index tab ------------------------------------------------------------- */

export type IndexTabProps = {
  sector?: Sector
  children: ReactNode
  className?: string
}

/**
 * The signature element: a folder tab 22px tall with a 10px top radius, filled
 * with the sector 100 shade and labelled in its 700 shade at 12px/500.
 */
export function IndexTab({ sector = 'cobalt', children, className }: IndexTabProps) {
  return (
    <span
      className={cx(
        'inline-flex h-[var(--tab-height)] max-w-full items-center rounded-t-tab px-3 text-caption whitespace-nowrap',
        sectorTab[sector],
        className,
      )}
    >
      <span className="truncate">{children}</span>
    </span>
  )
}

/* Index card ------------------------------------------------------------ */

export type IndexCardProps = Omit<ComponentPropsWithRef<'div'>, 'title'> &
  CardBaseProps & {
    /** Tab label: what the file is, for example "Buyer file". Omit for an untabbed card. */
    tab?: ReactNode
    sector?: Sector
    /** Classes for the outer wrapper, which reserves room for the tab's rise. */
    wrapperClassName?: string
  }

export function IndexCard({
  tab,
  sector = 'cobalt',
  asChild,
  interactive,
  selected,
  className,
  wrapperClassName,
  children,
  ...rest
}: IndexCardProps) {
  const Comp = asChild ? Slot : 'div'
  return (
    <div className={cx('relative pt-[var(--tab-rise)]', wrapperClassName)}>
      <Comp
        data-card="index"
        data-selected={selected ? '' : undefined}
        className={cx(
          'block rounded-index border border-line bg-canvas p-7 text-start text-ink',
          tab !== undefined && tab !== null && 'pt-8',
          (interactive || asChild) && hoverEdge,
          asChild && focusRing,
          selected && selectedRing,
          className,
        )}
        {...rest}
      >
        {children}
      </Comp>
      {tab !== undefined && tab !== null ? (
        <div className="pointer-events-none absolute start-[var(--tab-inset)] end-6 top-0 flex">
          <IndexTab sector={sector}>{tab}</IndexTab>
        </div>
      ) : null}
    </div>
  )
}

/* Summary card ---------------------------------------------------------- */

/** `neutral` is for a fact that has not started yet: canvas on the mist page, so it reads as no status rather than as a hold. */
export type SummaryTone = Sector | Status | 'neutral'

const summaryTint: Record<SummaryTone, string> = { ...sectorTint, ...statusTint, neutral: 'bg-canvas text-ink' }

export type SummaryCardProps = Omit<ComponentPropsWithRef<'div'>, 'title'> & {
  tone?: SummaryTone
  /** What is being counted, in plain words. */
  label: ReactNode
  /** The big number. Rendered at 49px in tabular figures. */
  figure?: ReactNode
  /** One supporting line under the figure. */
  note?: ReactNode
}

export function SummaryCard({ tone = 'cobalt', label, figure, note, className, children, ...rest }: SummaryCardProps) {
  return (
    <div data-card="summary" className={cx('flex flex-col gap-2 rounded-summary p-8', summaryTint[tone], className)} {...rest}>
      <div className="text-label">{label}</div>
      {figure !== undefined ? <div className="text-figure tabular-nums">{figure}</div> : null}
      {note !== undefined ? <div className="text-label font-normal">{note}</div> : null}
      {children}
    </div>
  )
}

/* Decision card --------------------------------------------------------- */

export type DecisionCardProps = Omit<ComponentPropsWithRef<'section'>, 'title'> & {
  title: ReactNode
  /** Why the officer is being asked, in a sentence. */
  description?: ReactNode
  /** Exactly one primary button. */
  primaryAction: ReactNode
  /** At most one secondary button. */
  secondaryAction?: ReactNode
}

export function DecisionCard({
  title,
  description,
  primaryAction,
  secondaryAction,
  className,
  children,
  ...rest
}: DecisionCardProps) {
  return (
    <section data-card="decision" className={cx('rounded-index bg-cobalt-50 p-7 text-ink', className)} {...rest}>
      <h3 className="text-card">{title}</h3>
      {description !== undefined ? <p className="mt-2 text-body text-ink-2">{description}</p> : null}
      {children !== undefined ? <div className="mt-4">{children}</div> : null}
      <div className="mt-6 flex flex-wrap items-center gap-3">
        {primaryAction}
        {secondaryAction}
      </div>
    </section>
  )
}

/* Row card -------------------------------------------------------------- */

export type RowCardProps = ComponentPropsWithRef<'div'> &
  CardBaseProps & {
    /** Colours the 4px dot at the leading edge. */
    status?: Status
    /** Read out with the dot, since colour alone never carries status. */
    statusLabel?: string
  }

export function RowCard({
  status,
  statusLabel,
  asChild,
  interactive,
  selected,
  className,
  children,
  ...rest
}: RowCardProps) {
  const Comp = asChild ? Slot : 'div'
  return (
    <div className="relative">
      <Comp
        data-card="row"
        data-selected={selected ? '' : undefined}
        className={cx(
          'block rounded-row border border-line bg-canvas p-4 ps-6 text-start text-ink',
          (interactive || asChild) && hoverEdge,
          asChild && focusRing,
          selected && selectedRing,
          className,
        )}
        {...rest}
      >
        {children}
      </Comp>
      <span
        aria-hidden={statusLabel ? undefined : true}
        className={cx(
          'pointer-events-none absolute start-3 top-6 size-1 rounded-full',
          status ? statusDot[status] : 'bg-ink-3',
        )}
      >
        {statusLabel ? <span className="sr-only">{statusLabel}</span> : null}
      </span>
    </div>
  )
}

/* Evidence card --------------------------------------------------------- */

export type EvidenceCardProps = ComponentPropsWithRef<'div'>

export function EvidenceCard({ className, ...rest }: EvidenceCardProps) {
  return (
    <div data-card="evidence" className={cx('rounded-evidence border border-line bg-canvas p-4 text-start text-ink', className)} {...rest} />
  )
}

/* Floating layer -------------------------------------------------------- */

export type FloatingLayerProps = ComponentPropsWithRef<'div'> & { asChild?: boolean }

/** Surface for menus, dialogs and toasts. Carries the only shadow in the product. */
export const floatingSurface = 'rounded-floating border border-line bg-canvas text-ink shadow-floating'

export function FloatingLayer({ asChild, className, ...rest }: FloatingLayerProps) {
  const Comp = asChild ? Slot : 'div'
  return <Comp className={cx(floatingSurface, 'p-6', className)} {...rest} />
}
