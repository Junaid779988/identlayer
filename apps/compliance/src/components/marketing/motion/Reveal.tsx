/**
 * Reveal: a staged entrance, once, when the element is a quarter visible.
 *
 * Server component. It only marks the element; MotionRoot (one small client
 * island in the marketing layout) watches every mark on the page. Without
 * script, and with reduced motion, the element is simply there.
 *
 * `step` staggers siblings: 0 for the text, 1 for the graphic 90 ms later, and
 * so on. At most four steps (DIRECTION.md section 5). Index cards inside a
 * Reveal arrive the site's one way: the card rises, then its tab rises out.
 */
import { cx } from '@identlayer/ui'
import type { CSSProperties, ElementType, ReactNode } from 'react'

export type RevealProps = {
  as?: ElementType
  step?: 0 | 1 | 2 | 3
  className?: string
  style?: CSSProperties
  id?: string
  role?: string
  children: ReactNode
} & Record<`aria-${string}` | `data-${string}`, string | undefined>

export function Reveal({ as: Tag = 'div', step = 0, className, style, children, ...rest }: RevealProps) {
  return (
    <Tag data-rv="" className={cx('mk-rv', className)} style={{ '--rv-step': step, ...style } as CSSProperties} {...rest}>
      {children}
    </Tag>
  )
}
