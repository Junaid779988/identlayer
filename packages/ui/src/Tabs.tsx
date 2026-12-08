'use client'

import * as TabsPrimitive from '@radix-ui/react-tabs'
import type { ReactNode } from 'react'
import { cx, focusRing } from './cx'

export type TabItem = {
  value: string
  label: ReactNode
  /** A small count after the label, for example the number of items waiting. */
  count?: ReactNode
  /** Panel content. Leave out when the tabs only filter a list rendered elsewhere. */
  content?: ReactNode
  disabled?: boolean
}

export type TabsProps = {
  tabs: readonly TabItem[]
  /** Names the tab list, for example "Queue filter". */
  label: string
  value?: string
  defaultValue?: string
  onValueChange?: (value: string) => void
  dir?: 'ltr' | 'rtl'
  className?: string
}

export function Tabs({ tabs, label, value, defaultValue, onValueChange, dir, className }: TabsProps) {
  const first = tabs[0]?.value
  return (
    <TabsPrimitive.Root
      value={value}
      defaultValue={value === undefined ? (defaultValue ?? first) : undefined}
      onValueChange={onValueChange}
      dir={dir}
      className={className}
    >
      <TabsPrimitive.List aria-label={label} className="flex gap-6 overflow-x-auto border-b border-line">
        {tabs.map((tab) => (
          <TabsPrimitive.Trigger
            key={tab.value}
            value={tab.value}
            disabled={tab.disabled}
            className={cx(
              '-mb-px inline-flex h-10 shrink-0 items-center gap-2 border-b-2 border-transparent text-label whitespace-nowrap text-ink-2',
              'transition-colors duration-150 hover:text-ink disabled:cursor-not-allowed disabled:text-ink-3',
              'data-[state=active]:border-cobalt-600 data-[state=active]:text-ink',
              '[@media(pointer:coarse)]:min-h-11',
              focusRing,
              'focus-visible:-outline-offset-2',
            )}
          >
            {tab.label}
            {tab.count !== undefined ? (
              <span className="rounded-full bg-mist px-2 text-caption text-ink-2 tabular-nums">{tab.count}</span>
            ) : null}
          </TabsPrimitive.Trigger>
        ))}
      </TabsPrimitive.List>
      {tabs.map((tab) =>
        tab.content !== undefined ? (
          <TabsPrimitive.Content key={tab.value} value={tab.value} className={cx('pt-6', focusRing)}>
            {tab.content}
          </TabsPrimitive.Content>
        ) : null,
      )}
    </TabsPrimitive.Root>
  )
}
