import { Slot } from '@radix-ui/react-slot'
import type { ComponentPropsWithRef } from 'react'
import { cx, focusRing, hitArea } from './cx'

export type LinkProps = ComponentPropsWithRef<'a'> & {
  /** Render the child (for example a router link) with the link look. */
  asChild?: boolean
  /** Quiet links drop the underline until hover. Use only where the context makes them obvious, such as navigation. */
  quiet?: boolean
  /** Set for a link inside a sentence. Links that stand alone get a 44px touch area on coarse pointers. */
  inline?: boolean
}

/** Links are cobalt-700 and underlined, so they never rely on colour alone. */
export function Link({ asChild, quiet, inline, className, ...rest }: LinkProps) {
  const Comp = asChild ? Slot : 'a'
  return (
    <Comp
      className={cx(
        'rounded-[2px] text-cobalt-700 decoration-1 underline-offset-4 hover:decoration-2',
        quiet ? 'hover:underline' : 'underline',
        !inline && hitArea,
        focusRing,
        className,
      )}
      {...rest}
    />
  )
}
