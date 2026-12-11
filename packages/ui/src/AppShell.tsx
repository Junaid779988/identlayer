'use client'

import * as DialogPrimitive from '@radix-ui/react-dialog'
import { Menu, PanelLeftClose, PanelLeftOpen, X } from 'lucide-react'
import { useState, type ElementType, type ReactNode } from 'react'
import { cx, focusRing } from './cx'
import { IconButton } from './Button'
import { Switch } from './forms'
import { MotionStyles, motionClass } from './motion'
import { sectorDot, type Sector } from './sectors'
import { Tooltip } from './Tooltip'

export type RailItem = {
  id: string
  label: string
  href: string
  /** A 20px Lucide icon. Shown alone when the rail is collapsed. */
  icon: ReactNode
  /** Marks the current page. */
  active?: boolean
  /** A small count, for example items waiting in the queue. */
  count?: ReactNode
}

export type RailSection = {
  id: string
  /** Section name. Leave out for the first, unnamed group. */
  label?: string
  /** Shows the sector as a 3px dot beside the name. */
  sector?: Sector
  items: readonly RailItem[]
}

export type AppShellLabels = {
  /** Names the rail, for example "Main". */
  navigation: string
  /** For example "Collapse sidebar". */
  collapse: string
  /** For example "Expand sidebar". */
  expand: string
  /** Names the menu button on small screens, for example "Open menu". */
  openMenu: string
  /** For example "Close menu". */
  closeMenu: string
  /** The first focusable element on the page, for example "Skip to content". */
  skipToContent: string
}

export type AppShellProps = {
  /** Logo and product name for the expanded rail. */
  brand: ReactNode
  /** Mark alone, for the 72px rail. */
  brandCollapsed?: ReactNode
  sections: readonly RailSection[]
  /** Bottom of the rail: the signed-in person and so on. */
  railFooter?: ReactNode
  /** Same, for the 72px rail. */
  railFooterCollapsed?: ReactNode
  labels: AppShellLabels
  collapsed?: boolean
  defaultCollapsed?: boolean
  onCollapsedChange?: (collapsed: boolean) => void
  /** The element used for rail links, for example a router link. It receives href. */
  linkComponent?: ElementType
  children: ReactNode
  className?: string
}

const MAIN_ID = 'main-content'

function Rail({
  sections,
  collapsed,
  linkComponent: LinkComponent = 'a',
  onNavigate,
}: Pick<AppShellProps, 'sections' | 'linkComponent'> & { collapsed: boolean; onNavigate?: () => void }) {
  return (
    <div className="flex flex-col gap-6">
      {sections.map((section) => (
        <div key={section.id} role="group" aria-label={section.label} className="flex flex-col gap-1">
          {section.label !== undefined ? (
            <div
              className={cx(
                'flex h-6 items-center gap-2 text-caption text-ink-2',
                collapsed ? 'justify-center' : 'px-3',
              )}
            >
              {/* The sector shows as a 3px dot, never a stripe. */}
              <span
                aria-hidden
                className={cx('size-[3px] shrink-0 rounded-full', section.sector ? sectorDot[section.sector] : 'bg-ink-3')}
              />
              {collapsed ? null : <span className="truncate">{section.label}</span>}
            </div>
          ) : null}
          <ul className="flex flex-col gap-1">
            {section.items.map((item) => (
              <li key={item.id}>
                <Tooltip content={item.label} side="end" disabled={!collapsed}>
                  <LinkComponent
                    href={item.href}
                    aria-current={item.active ? 'page' : undefined}
                    aria-label={collapsed ? item.label : undefined}
                    onClick={onNavigate}
                    className={cx(
                      'flex h-10 items-center gap-3 rounded-control text-label transition-colors duration-150',
                      '[@media(pointer:coarse)]:min-h-11',
                      collapsed ? 'justify-center' : 'px-3',
                      item.active ? 'bg-canvas text-ink' : 'text-ink-2 hover:bg-canvas hover:text-ink',
                      focusRing,
                    )}
                  >
                    <span className={cx('shrink-0', item.active && 'text-cobalt-600')}>{item.icon}</span>
                    {collapsed ? null : <span className="min-w-0 flex-1 truncate">{item.label}</span>}
                    {!collapsed && item.count !== undefined ? (
                      <span className="text-caption text-ink-2 tabular-nums">{item.count}</span>
                    ) : null}
                  </LinkComponent>
                </Tooltip>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  )
}

/**
 * The console frame: a rail on mist, 248px wide and collapsing to 72px, beside
 * the page. Below the md breakpoint the rail moves into a sheet opened from a
 * top bar, so the page keeps the full width.
 */
export function AppShell({
  brand,
  brandCollapsed,
  sections,
  railFooter,
  railFooterCollapsed,
  labels,
  collapsed: controlled,
  defaultCollapsed = false,
  onCollapsedChange,
  linkComponent,
  children,
  className,
}: AppShellProps) {
  const [own, setOwn] = useState(defaultCollapsed)
  const [sheetOpen, setSheetOpen] = useState(false)
  const collapsed = controlled ?? own
  const setCollapsed = (next: boolean) => {
    if (controlled === undefined) setOwn(next)
    onCollapsedChange?.(next)
  }
  const ToggleIcon = collapsed ? PanelLeftOpen : PanelLeftClose

  return (
    <div className={cx('flex min-h-dvh flex-col bg-mist text-ink md:flex-row', className)}>
      <a
        href={`#${MAIN_ID}`}
        className={cx(
          'sr-only rounded-control bg-canvas px-4 py-2 text-label text-cobalt-700 focus:not-sr-only focus:fixed focus:start-4 focus:top-4 focus:z-50',
          focusRing,
        )}
      >
        {labels.skipToContent}
      </a>

      {/* Small screens: a top bar with the menu button. */}
      <header data-app-bar className="sticky top-0 z-30 flex h-16 items-center justify-between gap-4 border-b border-line bg-mist px-4 md:hidden">
        <div className="min-w-0">{brand}</div>
        <DialogPrimitive.Root open={sheetOpen} onOpenChange={setSheetOpen}>
          <DialogPrimitive.Trigger asChild>
            <IconButton label={labels.openMenu}>
              <Menu aria-hidden size={20} strokeWidth={1.75} />
            </IconButton>
          </DialogPrimitive.Trigger>
          <DialogPrimitive.Portal>
            <MotionStyles />
            <DialogPrimitive.Overlay className={cx('fixed inset-0 z-50 flex bg-ink/40', motionClass.fadeIn)}>
              <DialogPrimitive.Content
                aria-describedby={undefined}
                className="flex h-full w-[var(--rail)] max-w-full flex-col gap-6 overflow-y-auto bg-mist p-4 outline-none"
              >
                <div className="flex items-center justify-between gap-2">
                  <DialogPrimitive.Title asChild>
                    <div className="min-w-0">
                      {brand}
                      <span className="sr-only">{labels.navigation}</span>
                    </div>
                  </DialogPrimitive.Title>
                  <DialogPrimitive.Close asChild>
                    <IconButton label={labels.closeMenu}>
                      <X aria-hidden size={20} strokeWidth={1.75} />
                    </IconButton>
                  </DialogPrimitive.Close>
                </div>
                <nav aria-label={labels.navigation} className="flex-1">
                  <Rail
                    sections={sections}
                    collapsed={false}
                    linkComponent={linkComponent}
                    onNavigate={() => setSheetOpen(false)}
                  />
                </nav>
                {railFooter}
              </DialogPrimitive.Content>
            </DialogPrimitive.Overlay>
          </DialogPrimitive.Portal>
        </DialogPrimitive.Root>
      </header>

      {/* md and up: the rail. */}
      <aside
        data-collapsed={collapsed ? '' : undefined}
        className={cx(
          'sticky top-0 hidden h-dvh shrink-0 flex-col gap-6 overflow-hidden border-e border-line bg-mist py-6 md:flex',
          'transition-[width] duration-200 ease-out motion-reduce:transition-none',
          collapsed ? 'w-[var(--rail-collapsed)] px-3' : 'w-[var(--rail)] px-4',
        )}
      >
        {collapsed ? (
          <div className="flex shrink-0 flex-col items-center gap-2">
            {brandCollapsed}
            <IconButton label={labels.expand} aria-expanded={false} onClick={() => setCollapsed(false)}>
              <ToggleIcon aria-hidden size={20} strokeWidth={1.75} />
            </IconButton>
          </div>
        ) : (
          <div className="flex h-10 shrink-0 items-center justify-between gap-2 ps-3">
            <div className="min-w-0">{brand}</div>
            <IconButton label={labels.collapse} aria-expanded onClick={() => setCollapsed(true)}>
              <ToggleIcon aria-hidden size={20} strokeWidth={1.75} />
            </IconButton>
          </div>
        )}
        {/*
          On a short screen only the nav scrolls: the brand above it and the
          footer below it (search, the person, sign out) stay in view. The
          nav's padding, taken back by its negative margin, leaves room for
          the 2px focus ring and its 2px offset inside the scrolling box.
          Its scroll padding (site pass, 11 December 2026) keeps that room
          when Tab scrolls a link into view: without it the browser put the
          link flush with the box's edge and cut its ring ("Inspection pack"
          on the desk's client console rail at 1440 by 900, found by
          e2e/keyboard-sectors.spec.ts; WCAG 2.2 SC 2.4.11, CSS Scroll Snap 1
          "scroll-padding" applies to scrolling an element into view).
        */}
        <nav aria-label={labels.navigation} className="-mx-1 -my-1 min-h-0 flex-1 overflow-y-auto overscroll-contain px-1 py-1 scroll-py-1" data-rail-nav="">
          <Rail sections={sections} collapsed={collapsed} linkComponent={linkComponent} />
        </nav>
        {railFooter !== undefined || railFooterCollapsed !== undefined ? (
          <div className="shrink-0" data-rail-footer="">
            {collapsed ? railFooterCollapsed : railFooter}
          </div>
        ) : null}
      </aside>

      <main id={MAIN_ID} tabIndex={-1} className="min-w-0 flex-1 px-[var(--page-pad)] pt-8 pb-16 outline-none md:pt-12">
        <div className="mx-auto w-full max-w-content">{children}</div>
      </main>
    </div>
  )
}

/* Page header ----------------------------------------------------------- */

export type PageHeaderProps = {
  title: ReactNode
  /** One line in ink-2. */
  subtitle?: ReactNode
  /** The page's one primary action, on the trailing side. */
  action?: ReactNode
  /** Optional switch between cards and the dense table. */
  denseToggle?: { label: string; checked: boolean; onCheckedChange: (checked: boolean) => void }
  className?: string
}

export function PageHeader({ title, subtitle, action, denseToggle, className }: PageHeaderProps) {
  return (
    <header className={cx('flex flex-col gap-4 md:flex-row md:items-start md:justify-between md:gap-8', className)}>
      <div className="flex min-w-0 flex-col gap-2">
        <h1 className="text-section text-ink md:text-page">{title}</h1>
        {subtitle !== undefined ? <p className="text-body text-ink-2 md:truncate">{subtitle}</p> : null}
      </div>
      {action !== undefined || denseToggle ? (
        <div className="flex shrink-0 flex-wrap items-center gap-4 md:justify-end md:pt-1">
          {denseToggle ? (
            <Switch
              labelFirst
              label={denseToggle.label}
              checked={denseToggle.checked}
              onCheckedChange={denseToggle.onCheckedChange}
            />
          ) : null}
          {action}
        </div>
      ) : null}
    </header>
  )
}
