'use client'

import { Slot, Slottable } from '@radix-ui/react-slot'
import { LoaderCircle } from 'lucide-react'
import type { ComponentPropsWithRef, ReactNode } from 'react'
import { cx, focusRing, smallHitArea, smallHitAreaSquare, touchTarget } from './cx'

export type ButtonVariant = 'primary' | 'brand' | 'secondary' | 'quiet' | 'destructive-quiet'
export type ButtonSize = 'sm' | 'md' | 'lg'

const variants: Record<ButtonVariant, string> = {
  primary: 'bg-cobalt-600 text-white hover:bg-cobalt-700 active:bg-cobalt-700',
  /* Buyer flow: the brokerage accent, already checked for contrast by BrandScope. */
  brand: 'bg-accent text-white hover:opacity-90 active:opacity-90',
  secondary: 'border border-line bg-canvas text-ink hover:border-ink-3 active:bg-mist',
  quiet: 'text-cobalt-700 hover:bg-cobalt-50 active:bg-cobalt-100',
  'destructive-quiet': 'text-declined-700 hover:bg-declined-50 active:bg-declined-50',
}

const disabledLook: Record<ButtonVariant, string> = {
  primary: 'data-[disabled]:bg-line data-[disabled]:text-ink-3',
  brand: 'data-[disabled]:bg-line data-[disabled]:text-ink-3 data-[disabled]:opacity-100',
  secondary: 'data-[disabled]:border-line data-[disabled]:bg-mist data-[disabled]:text-ink-3',
  quiet: 'data-[disabled]:bg-transparent data-[disabled]:text-ink-3',
  'destructive-quiet': 'data-[disabled]:bg-transparent data-[disabled]:text-ink-3',
}

/**
 * sm is drawn 32px tall and takes touches on a 44px area (smallHitArea), so
 * it meets the touch target without looking heavier. md and lg grow to 44px
 * on coarse pointers (touchTarget).
 */
const sizes: Record<ButtonSize, string> = {
  sm: cx('h-8 gap-1 px-3 text-label', smallHitArea),
  md: 'h-10 gap-2 px-4 text-label',
  lg: 'h-12 gap-2 px-6 text-body font-medium',
}

export type ButtonProps = ComponentPropsWithRef<'button'> & {
  variant?: ButtonVariant
  size?: ButtonSize
  /** Shows a spinner and blocks repeat presses. The label stays so the width holds. */
  loading?: boolean
  /** Announced while loading, for example "Recording decision". */
  loadingLabel?: string
  /** Icon before the label. Use a 20px Lucide icon. */
  icon?: ReactNode
  /** Icon after the label. */
  trailingIcon?: ReactNode
  fullWidth?: boolean
  /** Render the child (for example a router link) with the button look. */
  asChild?: boolean
}

export function Button({
  variant = 'primary',
  size = 'md',
  loading = false,
  loadingLabel,
  icon,
  trailingIcon,
  fullWidth,
  asChild,
  disabled,
  className,
  children,
  type,
  onClick,
  ...rest
}: ButtonProps) {
  const Comp = asChild ? Slot : 'button'
  const inactive = Boolean(disabled) || loading
  return (
    <Comp
      {...(asChild ? {} : { type: type ?? 'button', disabled: Boolean(disabled) })}
      aria-disabled={inactive || undefined}
      aria-busy={loading || undefined}
      data-disabled={disabled ? '' : undefined}
      data-variant={variant}
      data-size={size}
      onClick={inactive ? (event) => event.preventDefault() : onClick}
      className={cx(
        'relative inline-flex shrink-0 items-center justify-center rounded-control whitespace-nowrap select-none',
        'transition-colors duration-150 data-[disabled]:cursor-not-allowed aria-busy:cursor-progress',
        variants[variant],
        disabledLook[variant],
        sizes[size],
        size !== 'sm' && touchTarget,
        focusRing,
        fullWidth && 'w-full',
        className,
      )}
      {...rest}
    >
      {loading ? (
        <LoaderCircle aria-hidden size={20} strokeWidth={1.75} className="shrink-0 animate-spin motion-reduce:animate-none" />
      ) : (
        icon
      )}
      <Slottable>{children}</Slottable>
      {trailingIcon}
      {loading && loadingLabel ? (
        <span className="sr-only" role="status">
          {loadingLabel}
        </span>
      ) : null}
    </Comp>
  )
}

/* Icon button ----------------------------------------------------------- */

export type IconButtonProps = Omit<ComponentPropsWithRef<'button'>, 'aria-label'> & {
  /** Required: an icon alone needs a name. */
  label: string
  variant?: 'secondary' | 'quiet'
  size?: 'sm' | 'md'
}

export function IconButton({ label, variant = 'quiet', size = 'md', className, type, children, ...rest }: IconButtonProps) {
  return (
    <button
      type={type ?? 'button'}
      aria-label={label}
      title={label}
      data-size={size}
      className={cx(
        'inline-flex shrink-0 items-center justify-center rounded-control transition-colors duration-150',
        'disabled:cursor-not-allowed disabled:text-ink-3',
        variant === 'secondary'
          ? 'border border-line bg-canvas text-ink hover:border-ink-3'
          : 'text-ink-2 hover:bg-mist hover:text-ink',
        /* sm is drawn 32px square and takes touches on 44 by 44; md grows to 44 on coarse pointers. */
        size === 'sm' ? cx('relative size-8', smallHitAreaSquare) : 'size-10 [@media(pointer:coarse)]:min-h-11 [@media(pointer:coarse)]:min-w-11',
        focusRing,
        className,
      )}
      {...rest}
    >
      {children}
    </button>
  )
}
