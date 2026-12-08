'use client'

import * as DialogPrimitive from '@radix-ui/react-dialog'
import { Command } from 'cmdk'
import { Search } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { cx } from './cx'
import { floatingSurface } from './cards'
import { MotionStyles, motionClass } from './motion'

export type CommandItem = {
  id: string
  label: string
  /** A 20px Lucide icon. */
  icon?: ReactNode
  /** Trailing hint such as a shortcut or a reference in mono. */
  hint?: ReactNode
  /** Extra words that should find this item. */
  keywords?: string[]
  onSelect: () => void
  disabled?: boolean
}

export type CommandGroup = { id: string; heading?: string; items: readonly CommandItem[] }

/** True for Cmd+K on macOS and Ctrl+K elsewhere. */
export function isPaletteShortcut(event: { key: string; metaKey: boolean; ctrlKey: boolean; altKey?: boolean }): boolean {
  return event.key.toLowerCase() === 'k' && (event.metaKey || event.ctrlKey) && !event.altKey
}

/** Calls toggle on Cmd/Ctrl+K anywhere in the document. Always uses the latest toggle. */
export function useCommandPaletteShortcut(toggle: () => void, enabled = true) {
  const latest = useRef(toggle)
  useEffect(() => {
    latest.current = toggle
  })
  useEffect(() => {
    if (!enabled) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (!isPaletteShortcut(event)) return
      event.preventDefault()
      latest.current()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [enabled])
}

export type CommandPaletteProps = {
  groups: readonly CommandGroup[]
  /** Names the dialog, for example "Command palette". Visually hidden. */
  title: string
  /** For example "Search deals, parties and actions". */
  placeholder: string
  /** Shown when nothing matches, for example "Nothing matches. Try a deal name or a reference." */
  emptyMessage: ReactNode
  open?: boolean
  onOpenChange?: (open: boolean) => void
  /** Listen for Cmd/Ctrl+K. On by default. */
  shortcut?: boolean
  /** Keep the palette open after an item is chosen. */
  keepOpenOnSelect?: boolean
}

export function CommandPalette({
  groups,
  title,
  placeholder,
  emptyMessage,
  open: controlled,
  onOpenChange,
  shortcut = true,
  keepOpenOnSelect = false,
}: CommandPaletteProps) {
  const [own, setOwn] = useState(false)
  const open = controlled ?? own
  const setOpen = (next: boolean) => {
    if (controlled === undefined) setOwn(next)
    onOpenChange?.(next)
  }
  useCommandPaletteShortcut(() => setOpen(!open), shortcut)

  return (
    <DialogPrimitive.Root open={open} onOpenChange={setOpen}>
      <DialogPrimitive.Portal>
        <MotionStyles />
        <DialogPrimitive.Overlay
          className={cx('fixed inset-0 z-50 flex items-start justify-center bg-ink/40 p-4 pt-24', motionClass.fadeIn)}
        >
          <DialogPrimitive.Content
            aria-describedby={undefined}
            className={cx(floatingSurface, motionClass.layerIn, 'w-full max-w-[560px] overflow-hidden outline-none')}
          >
            <DialogPrimitive.Title className="sr-only">{title}</DialogPrimitive.Title>
            <Command label={title} loop>
              <div className="flex items-center gap-3 border-b border-line px-4">
                <Search aria-hidden size={20} strokeWidth={1.75} className="shrink-0 text-ink-2" />
                <Command.Input
                  placeholder={placeholder}
                  className="h-12 w-full bg-transparent text-body text-ink outline-none placeholder:text-ink-3"
                />
              </div>
              <Command.List className="max-h-80 overflow-y-auto p-2">
                <Command.Empty className="px-3 py-6 text-center text-label font-normal text-ink-2">
                  {emptyMessage}
                </Command.Empty>
                {groups.map((group) => (
                  <Command.Group
                    key={group.id}
                    heading={group.heading}
                    className="[&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:py-2 [&_[cmdk-group-heading]]:text-caption [&_[cmdk-group-heading]]:text-ink-2"
                  >
                    {group.items.map((item) => (
                      <Command.Item
                        key={item.id}
                        value={`${item.label} ${item.id}`}
                        keywords={item.keywords}
                        disabled={item.disabled}
                        onSelect={() => {
                          item.onSelect()
                          if (!keepOpenOnSelect) setOpen(false)
                        }}
                        className={cx(
                          'flex min-h-10 cursor-default items-center gap-3 rounded-control px-3 text-label text-ink select-none',
                          'data-[selected=true]:bg-cobalt-50 data-[selected=true]:text-cobalt-700',
                          'data-[disabled=true]:text-ink-3 [@media(pointer:coarse)]:min-h-11',
                        )}
                      >
                        {item.icon}
                        <span className="min-w-0 flex-1 truncate">{item.label}</span>
                        {item.hint !== undefined ? (
                          <span className="text-caption font-normal text-ink-2">{item.hint}</span>
                        ) : null}
                      </Command.Item>
                    ))}
                  </Command.Group>
                ))}
              </Command.List>
            </Command>
          </DialogPrimitive.Content>
        </DialogPrimitive.Overlay>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  )
}
