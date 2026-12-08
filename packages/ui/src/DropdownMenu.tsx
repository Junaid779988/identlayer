'use client'

import * as Menu from '@radix-ui/react-dropdown-menu'
import { Check } from 'lucide-react'
import type { ReactNode } from 'react'
import { cx } from './cx'
import { floatingSurface } from './cards'
import { MotionStyles, motionClass } from './motion'

export type DropdownMenuItem =
  | {
      type?: 'item'
      id: string
      label: ReactNode
      /** A 20px Lucide icon. */
      icon?: ReactNode
      /** Trailing hint such as a keyboard shortcut. */
      hint?: ReactNode
      onSelect?: () => void
      disabled?: boolean
      /** Uses the declined colour. Keep for actions that remove or revoke. */
      destructive?: boolean
      /** Shows a check mark at the trailing edge. */
      checked?: boolean
    }
  | { type: 'separator'; id: string }
  | { type: 'label'; id: string; label: ReactNode }

export type DropdownMenuProps = {
  /** The element that opens the menu, usually a Button or IconButton. */
  trigger: ReactNode
  items: readonly DropdownMenuItem[]
  align?: 'start' | 'center' | 'end'
  side?: 'top' | 'bottom'
  dir?: 'ltr' | 'rtl'
  open?: boolean
  onOpenChange?: (open: boolean) => void
  className?: string
}

export const menuItemClass = cx(
  'flex min-h-10 cursor-default items-center gap-3 rounded-control px-3 text-label text-ink outline-none select-none',
  'data-[highlighted]:bg-cobalt-50 data-[highlighted]:text-cobalt-700 data-[disabled]:text-ink-3',
  '[@media(pointer:coarse)]:min-h-11',
)

export function DropdownMenu({ trigger, items, align = 'end', side = 'bottom', dir, open, onOpenChange, className }: DropdownMenuProps) {
  return (
    <Menu.Root dir={dir} open={open} onOpenChange={onOpenChange}>
      <Menu.Trigger asChild>{trigger}</Menu.Trigger>
      <Menu.Portal>
        <Menu.Content
          align={align}
          side={side}
          sideOffset={8}
          collisionPadding={8}
          className={cx(floatingSurface, motionClass.layerIn, 'z-50 min-w-48 p-3', className)}
        >
          <MotionStyles />
          {items.map((item) => {
            if (item.type === 'separator') {
              return <Menu.Separator key={item.id} className="-mx-3 my-3 border-t border-line" />
            }
            if (item.type === 'label') {
              return (
                <Menu.Label key={item.id} className="px-3 py-2 text-caption text-ink-2">
                  {item.label}
                </Menu.Label>
              )
            }
            return (
              <Menu.Item
                key={item.id}
                disabled={item.disabled}
                onSelect={item.onSelect}
                className={cx(
                  menuItemClass,
                  item.destructive &&
                    'text-declined-700 data-[highlighted]:bg-declined-50 data-[highlighted]:text-declined-700',
                )}
              >
                {item.icon}
                <span className="min-w-0 flex-1 truncate">{item.label}</span>
                {item.hint !== undefined ? <span className="text-caption font-normal text-ink-2">{item.hint}</span> : null}
                {item.checked ? <Check aria-hidden size={20} strokeWidth={1.75} className="shrink-0" /> : null}
              </Menu.Item>
            )
          })}
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  )
}
