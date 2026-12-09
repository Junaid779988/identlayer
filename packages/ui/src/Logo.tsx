import { useId } from 'react'
import {
  LOGO_LOCKUP_HEIGHT,
  LOGO_LOCKUP_MARK,
  LOGO_LOCKUP_WIDTH,
  LOGO_LOCKUP_WORD,
  LOGO_MARK,
  LOGO_MARK_SMALL,
} from './logo-paths'

export type LogoVariant = 'lockup' | 'mark'
export type LogoTone = 'brand' | 'ink' | 'white'

export type LogoProps = {
  /** `lockup` is the mark with the wordmark; `mark` is the mark alone in a square box. */
  variant?: LogoVariant
  /** `brand`: cobalt mark, ink wordmark. `ink` and `white`: one colour, for print and for cobalt or ink surfaces. */
  tone?: LogoTone
  /** Height of the box in px. The mark fills the full height; in the lockup the mark takes 64 of every 80 units. */
  size?: number
  /** Accessible name. Pass an empty string when the logo sits beside the same words and should be skipped. */
  title?: string
  className?: string
}

const COBALT = 'var(--cobalt-600, #2e48d6)'
const INK = 'var(--ink, #15203a)'
const WHITE = '#ffffff'

/** Under this height the mark switches to the drawing made on a 16 px grid. */
const SMALL_MARK_BELOW = 24

/**
 * The identlayer logo as inline paths, so it never depends on a font.
 * A logo is never mirrored: it keeps one direction in English and Arabic.
 * Geometry comes from docs/brand/src/build.mjs. See docs/brand/BRAND.md for use.
 */
export function Logo({ variant = 'lockup', tone = 'brand', size = 32, title = 'identlayer', className }: LogoProps) {
  const titleId = useId()
  const markFill = tone === 'brand' ? COBALT : tone === 'ink' ? INK : WHITE
  const wordFill = tone === 'white' ? WHITE : INK
  const named = title !== ''
  const a11y = named ? ({ role: 'img', 'aria-labelledby': titleId } as const) : ({ 'aria-hidden': true } as const)
  // `dir` is not in React's SVG attribute types; it is a valid global attribute and keeps the logo out of any mirroring rule.
  const ltr = { dir: 'ltr' }
  const style = { flexShrink: 0, direction: 'ltr' } as const

  if (variant === 'mark') {
    const small = size < SMALL_MARK_BELOW
    return (
      <svg {...a11y} {...ltr} viewBox={small ? '0 0 16 16' : '0 0 64 64'} width={size} height={size} className={className} style={style}>
        {named ? <title id={titleId}>{title}</title> : null}
        <path fill={markFill} d={small ? LOGO_MARK_SMALL : LOGO_MARK} />
      </svg>
    )
  }

  const width = Math.round(((size * LOGO_LOCKUP_WIDTH) / LOGO_LOCKUP_HEIGHT) * 100) / 100
  return (
    <svg
      {...a11y}
      {...ltr}
      viewBox={`0 0 ${LOGO_LOCKUP_WIDTH} ${LOGO_LOCKUP_HEIGHT}`}
      width={width}
      height={size}
      className={className}
      style={style}
    >
      {named ? <title id={titleId}>{title}</title> : null}
      <path fill={markFill} d={LOGO_LOCKUP_MARK} />
      <path fill={wordFill} d={LOGO_LOCKUP_WORD} />
    </svg>
  )
}
