'use client'

import { AppShell, Button, CommandPalette, IconButton, type AppShellLabels, type CommandGroup, type RailSection, type Sector } from '@identlayer/ui'
import {
  Activity, BadgeCheck, BookOpen, Briefcase, Building2, ClipboardCheck, CreditCard, FileText, FolderOpen, Gauge, GraduationCap, House,
  KeyRound, LayoutGrid, ListChecks, LogOut, Network, Package, ScrollText, Search, Settings, ShieldCheck, SlidersHorizontal, UserCheck, Users,
  type LucideIcon,
} from 'lucide-react'
import NextLink from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { useMemo, useState, type ReactNode } from 'react'
import type { NavIcon } from '../../config/nav'

const ICONS: Record<NavIcon, LucideIcon> = {
  home: House, deals: Briefcase, parties: Users, team: UserCheck, settings: Settings, billing: CreditCard, console: ShieldCheck,
  matches: ListChecks, decisions: ClipboardCheck, reports: FileText, monitoring: Activity, risk: SlidersHorizontal, policies: BookOpen,
  training: GraduationCap, inspection: Package, audit: ScrollText, files: FolderOpen, projects: Building2, brokers: Network,
  clients: Building2, queue: ListChecks, organisations: Building2, approvals: BadgeCheck, plans: CreditCard, usage: Gauge,
  packs: LayoutGrid, lists: ListChecks, emergency: KeyRound, workspace: Briefcase,
}

export interface ShellNavItem { id: string; label: string; href: string; icon: NavIcon }
export interface ShellNavSection { id: string; label?: string; sector?: Sector; items: ShellNavItem[] }
export interface SurfaceShellLabels extends AppShellLabels {
  signOut: string
  signedInAs: string
  search: string
  paletteTitle: string
  palettePlaceholder: string
  paletteEmpty: string
  paletteGoTo: string
  paletteAccount: string
}

/** True for the item whose href is the longest prefix of the current path. */
function activeHref(pathname: string, hrefs: string[]): string | null {
  let best: string | null = null
  for (const href of hrefs) {
    if (pathname === href || pathname.startsWith(`${href}/`)) if (best === null || href.length > best.length) best = href
  }
  return best
}

/**
 * The frame of every signed-in surface: the rail, the person in its footer,
 * and the command palette (Cmd or Ctrl + K). All words arrive as props from
 * the server layout, so this component holds no copy.
 */
export function SurfaceShell({
  brand,
  brandCollapsed,
  sections,
  labels,
  person,
  signOut,
  children,
}: {
  brand: ReactNode
  brandCollapsed: ReactNode
  sections: ShellNavSection[]
  labels: SurfaceShellLabels
  person: { name: string; detail: string }
  signOut: () => Promise<void>
  children: ReactNode
}) {
  const pathname = usePathname()
  const router = useRouter()
  const [paletteOpen, setPaletteOpen] = useState(false)
  const active = activeHref(pathname, sections.flatMap((group) => group.items.map((item) => item.href)))

  const rail: RailSection[] = sections.map((group) => ({
    id: group.id,
    ...(group.label !== undefined ? { label: group.label } : {}),
    ...(group.sector !== undefined ? { sector: group.sector } : {}),
    items: group.items.map((item) => {
      const Icon = ICONS[item.icon]
      return { id: item.id, label: item.label, href: item.href, active: item.href === active, icon: <Icon aria-hidden size={20} strokeWidth={1.75} /> }
    }),
  }))

  const groups: CommandGroup[] = useMemo(
    () => [
      {
        id: 'go',
        heading: labels.paletteGoTo,
        items: sections.flatMap((group) =>
          group.items.map((item) => {
            const Icon = ICONS[item.icon]
            return { id: item.id, label: item.label, icon: <Icon aria-hidden size={20} strokeWidth={1.75} />, onSelect: () => router.push(item.href) }
          }),
        ),
      },
      {
        id: 'account',
        heading: labels.paletteAccount,
        items: [{ id: 'sign-out', label: labels.signOut, icon: <LogOut aria-hidden size={20} strokeWidth={1.75} />, onSelect: () => void signOut() }],
      },
    ],
    [labels, router, sections, signOut],
  )

  const footer = (
    <div className="flex flex-col gap-3 border-t border-line pt-4">
      <Button variant="secondary" size="sm" fullWidth icon={<Search aria-hidden size={20} strokeWidth={1.75} />} onClick={() => setPaletteOpen(true)}>
        {labels.search}
      </Button>
      <div className="min-w-0 px-3">
        <p className="truncate text-label text-ink" aria-label={labels.signedInAs}>
          {person.name}
        </p>
        <p className="truncate text-caption text-ink-2">{person.detail}</p>
      </div>
      <form action={signOut}>
        <Button type="submit" variant="quiet" size="sm" fullWidth icon={<LogOut aria-hidden size={20} strokeWidth={1.75} />}>
          {labels.signOut}
        </Button>
      </form>
    </div>
  )

  /* The 72px rail keeps search and sign out, as icons with their names for screen readers and tooltips. */
  const footerCollapsed = (
    <div className="flex flex-col items-center gap-2 border-t border-line pt-4">
      <IconButton label={labels.search} onClick={() => setPaletteOpen(true)}>
        <Search aria-hidden size={20} strokeWidth={1.75} />
      </IconButton>
      <form action={signOut}>
        <IconButton type="submit" label={labels.signOut}>
          <LogOut aria-hidden size={20} strokeWidth={1.75} />
        </IconButton>
      </form>
    </div>
  )

  return (
    <>
      <AppShell brand={brand} brandCollapsed={brandCollapsed} sections={rail} labels={labels} linkComponent={NextLink} railFooter={footer} railFooterCollapsed={footerCollapsed}>
        {children}
      </AppShell>
      <CommandPalette
        groups={groups}
        title={labels.paletteTitle}
        placeholder={labels.palettePlaceholder}
        emptyMessage={labels.paletteEmpty}
        open={paletteOpen}
        onOpenChange={setPaletteOpen}
      />
    </>
  )
}
