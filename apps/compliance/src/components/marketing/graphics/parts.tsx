/**
 * Shared pieces for the marketing graphics.
 *
 * A graphic is plain server-rendered markup whose motion is bound to CSS
 * custom properties. `Graphic` writes those properties for a given `progress`
 * as an inline style, so the finished state needs no script. A client driver
 * (the hero film, ScrollSequence, or play-on-view in MotionRoot) overwrites
 * the same properties from the same timeline in ./timelines.
 */
import { cx, IndexTab, type Sector } from '@identlayer/ui'
import type { CSSProperties, ReactNode } from 'react'
import { styleOf } from '../motion/ease'
import { varsAt, type GraphicName } from './timelines'

export type GraphicProps = {
  /** 0 is empty, 1 is finished. Default 1. */
  progress?: number
  /** Play once, from empty to finished, when the graphic scrolls into view. A number sets how many seconds it takes. */
  play?: boolean | number
  /** Inside a ScrollSequence: the part of the sequence's progress (0 to 1) over which this graphic runs. */
  drive?: readonly [from: number, to: number]
  /** Read the variables from an enclosing graphic instead of writing them here. */
  inherit?: boolean
  /** A name the hero film uses to find this graphic. */
  slot?: string
  className?: string
}

type GraphicFrameProps = GraphicProps & {
  name: GraphicName
  /** One or two sentences that say what the picture shows. Everything inside is hidden from assistive technology. */
  label: string
  style?: CSSProperties
  children: ReactNode
}

export function Graphic({ name, label, progress = 1, play, drive, inherit, slot, className, style, children }: GraphicFrameProps) {
  const vars = inherit ? undefined : styleOf(varsAt(name, progress))
  return (
    <div
      role="img"
      aria-label={label}
      data-g={inherit ? undefined : name}
      data-g-play={play === undefined || play === false ? undefined : play === true ? '' : String(play)}
      data-g-range={drive ? drive.join(',') : undefined}
      data-slot={slot}
      className={cx('mk-g', className)}
      style={{ ...vars, ...style }}
    >
      <div aria-hidden className="h-full">
        {children}
      </div>
    </div>
  )
}

/** Binds an element's behaviour class (mk-rise, mk-fade, mk-draw and so on) to one timeline variable. */
export function bind(name: string, extra?: Record<string, string>): CSSProperties {
  return { '--o': `var(--${name})`, ...extra } as CSSProperties
}

/** Sets custom properties with no behaviour attached. */
export function vars(values: Record<string, string>): CSSProperties {
  return values as CSSProperties
}

/**
 * The signature element: a card with an index tab that rises out of it.
 * The tab reads `--tab` (0 hidden inside the card, 1 risen).
 */
export function FileCard({
  tab,
  sector = 'cobalt',
  className,
  faceClassName,
  children,
}: {
  tab: ReactNode
  sector?: Sector
  className?: string
  faceClassName?: string
  children: ReactNode
}) {
  return (
    <div className={cx('mk-card relative', className)}>
      <span className="mk-card-tab mk-tab">
        <IndexTab sector={sector}>{tab}</IndexTab>
      </span>
      <div className={cx('relative h-full rounded-index border border-line bg-canvas text-start text-ink', faceClassName)}>{children}</div>
    </div>
  )
}

/** Identifiers, hashes and amounts. */
export function Mono({ className, children }: { className?: string; children: ReactNode }) {
  return <span className={cx('font-mono tabular-nums', className)}>{children}</span>
}

/** An amount in dirhams: the currency in the text face, the figure in mono. */
export function Aed({ amount, className }: { amount: string; className?: string }) {
  return <Mono className={cx('font-normal', className)}>AED {amount}</Mono>
}

/** The 8 character hash chip on an evidence card. Turns cobalt when `--sealed` reaches 1. */
export function HashChip({ children, className }: { children: ReactNode; className?: string }) {
  return <span className={cx('mk-hash rounded-[5px] px-1.5 font-mono text-caption font-normal', className)}>{children}</span>
}

/** A check mark that draws itself. `--o` 0 is not drawn, 1 is drawn. */
export function DrawnCheck({ className, size = 18, strokeWidth = 2 }: { className?: string; size?: number; strokeWidth?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" className={cx('shrink-0', className)}>
      <path className="mk-draw" pathLength={1} d="m5 12.5 4.5 4.5L19 7.5" />
    </svg>
  )
}

/** A filled green disc with a white check: a result that has landed. */
export function LandedCheck({ size = 22, className }: { size?: number; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} className={cx('shrink-0', className)}>
      <circle cx="12" cy="12" r="11" fill="var(--cleared-500)" />
      <path d="m7 12.5 3.4 3.4L17 9" fill="none" stroke="var(--canvas)" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

/** Three lines of a 64 character hash that type themselves. Reads `--h0`, `--h1`, `--h2`. */
export function TypedHash({ lines, className }: { lines: readonly string[]; className?: string }) {
  return (
    <code className={cx('block font-mono text-caption font-normal text-ink', className)}>
      {lines.map((line, index) => (
        <span key={line} className="mk-typed" style={vars({ '--n': `var(--h${index}, 99)` })}>
          <span className="mk-typed-ghost">{line.replace(/[0-9a-f]/g, '0')}</span>
          <span className="mk-typed-ink">{line}</span>
        </span>
      ))}
    </code>
  )
}
