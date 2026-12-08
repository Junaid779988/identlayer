import type { ReactNode } from 'react'
import { sectorVars, type Sector } from './sectors'

/**
 * Abstract geometry only (brief 6.9): overlapping circles, arcs and folder-tab
 * shapes in a sector's 100 and 500 shades. Flat fills, no gradients, no people.
 * Decorative by default; pass a title to give one a name.
 */

export type IllustrationProps = {
  sector?: Sector
  /** Rendered width in px. Height follows the 4:3 frame. */
  size?: number
  title?: string
  className?: string
}

function Frame({
  size = 160,
  title,
  className,
  children,
}: Pick<IllustrationProps, 'size' | 'title' | 'className'> & { children: ReactNode }) {
  return (
    <svg
      viewBox="0 0 160 120"
      width={size}
      height={(size * 3) / 4}
      fill="none"
      role={title ? 'img' : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
      className={className}
    >
      {children}
    </svg>
  )
}

/** A file with its index tab, standing in front of a second one. For empty lists of deals, parties and files. */
export function FilesIllustration({ sector = 'lagoon', ...frame }: IllustrationProps) {
  const c = sectorVars[sector]
  return (
    <Frame {...frame}>
      <path d="M52 30a8 8 0 0 1 8-8h26a8 8 0 0 1 8 8v4H52v-4Z" fill={c.tint} />
      <rect x="40" y="34" width="96" height="62" rx="12" fill={c.tint} />
      <path d="M36 44a8 8 0 0 1 8-8h22a8 8 0 0 1 8 8v4H36v-4Z" fill={c.solid} />
      <rect x="24" y="48" width="96" height="58" rx="12" fill="var(--canvas)" stroke={c.solid} strokeWidth="2" />
      <path d="M40 68h44M40 82h28" stroke={c.tint} strokeWidth="6" strokeLinecap="round" />
    </Frame>
  )
}

/** Two overlapping circles. For matches, screening and comparisons. */
export function OverlapIllustration({ sector = 'iris', ...frame }: IllustrationProps) {
  const c = sectorVars[sector]
  return (
    <Frame {...frame}>
      <circle cx="62" cy="60" r="38" fill={c.tint} />
      <circle cx="102" cy="60" r="38" stroke={c.solid} strokeWidth="2" />
      <path d="M82 27.7a38 38 0 0 1 0 64.6 38 38 0 0 1 0-64.6Z" fill={c.solid} />
    </Frame>
  )
}

/** Concentric arcs rising from a baseline. For queues, deadlines and monitoring. */
export function ArcsIllustration({ sector = 'saffron', ...frame }: IllustrationProps) {
  const c = sectorVars[sector]
  return (
    <Frame {...frame}>
      <path d="M24 98a56 56 0 0 1 112 0" stroke={c.tint} strokeWidth="14" strokeLinecap="round" />
      <path d="M48 98a32 32 0 0 1 64 0" stroke={c.solid} strokeWidth="2" strokeLinecap="round" />
      <circle cx="80" cy="98" r="8" fill={c.solid} />
      <path d="M16 110h128" stroke={c.tint} strokeWidth="2" strokeLinecap="round" />
    </Frame>
  )
}

/** A row of index tabs along one edge. For reports, records and the inspection pack. */
export function TabsIllustration({ sector = 'rose', ...frame }: IllustrationProps) {
  const c = sectorVars[sector]
  return (
    <Frame {...frame}>
      <path d="M32 38a8 8 0 0 1 8-8h20a8 8 0 0 1 8 8v6H32v-6Z" fill={c.solid} />
      <path d="M74 38a8 8 0 0 1 8-8h20a8 8 0 0 1 8 8v6H74v-6Z" fill={c.tint} />
      <rect x="20" y="44" width="120" height="56" rx="12" fill={c.tint} />
      <circle cx="116" cy="72" r="12" fill="var(--canvas)" />
      <path d="M36 64h48M36 80h32" stroke="var(--canvas)" strokeWidth="6" strokeLinecap="round" />
    </Frame>
  )
}

/** A circle held inside an arc. For search with no results and quiet states. */
export function OrbitIllustration({ sector = 'cobalt', ...frame }: IllustrationProps) {
  const c = sectorVars[sector]
  return (
    <Frame {...frame}>
      <circle cx="80" cy="60" r="44" fill={c.tint} />
      <path d="M44 60a36 36 0 0 1 36-36" stroke={c.solid} strokeWidth="2" strokeLinecap="round" />
      <circle cx="96" cy="72" r="20" fill={c.solid} />
      <circle cx="58" cy="42" r="6" fill="var(--canvas)" />
    </Frame>
  )
}

export const illustrations = {
  files: FilesIllustration,
  overlap: OverlapIllustration,
  arcs: ArcsIllustration,
  tabs: TabsIllustration,
  orbit: OrbitIllustration,
} as const

export type IllustrationName = keyof typeof illustrations
