/** Sector colour families. Cobalt is the neutral family for files with no sector. */
export type Sector = 'lagoon' | 'saffron' | 'iris' | 'rose' | 'cobalt'

/** Status families. In progress borrows cobalt (brief 6.3). */
export type Status = 'cleared' | 'hold' | 'declined' | 'progress'

export const SECTORS: readonly Sector[] = ['lagoon', 'saffron', 'iris', 'rose', 'cobalt']
export const STATUSES: readonly Status[] = ['cleared', 'hold', 'declined', 'progress']

/* Class names are written out in full so Tailwind can find them. */

export const sectorTab: Record<Sector, string> = {
  lagoon: 'bg-lagoon-100 text-lagoon-700',
  saffron: 'bg-saffron-100 text-saffron-700',
  iris: 'bg-iris-100 text-iris-700',
  rose: 'bg-rose-100 text-rose-700',
  cobalt: 'bg-cobalt-100 text-cobalt-700',
}

export const sectorTint: Record<Sector, string> = {
  lagoon: 'bg-lagoon-50 text-lagoon-700',
  saffron: 'bg-saffron-50 text-saffron-700',
  iris: 'bg-iris-50 text-iris-700',
  rose: 'bg-rose-50 text-rose-700',
  cobalt: 'bg-cobalt-50 text-cobalt-700',
}

export const sectorDot: Record<Sector, string> = {
  lagoon: 'bg-lagoon-500',
  saffron: 'bg-saffron-500',
  iris: 'bg-iris-500',
  rose: 'bg-rose-500',
  cobalt: 'bg-cobalt-500',
}

export const statusTint: Record<Status, string> = {
  cleared: 'bg-cleared-50 text-cleared-700',
  hold: 'bg-hold-50 text-hold-700',
  declined: 'bg-declined-50 text-declined-700',
  progress: 'bg-cobalt-50 text-cobalt-700',
}

export const statusDot: Record<Status, string> = {
  cleared: 'bg-cleared-500',
  hold: 'bg-hold-500',
  declined: 'bg-declined-500',
  progress: 'bg-cobalt-500',
}

/** CSS variable pairs for inline SVG illustration fills. */
export const sectorVars: Record<Sector, { tint: string; solid: string }> = {
  lagoon: { tint: 'var(--lagoon-100)', solid: 'var(--lagoon-500)' },
  saffron: { tint: 'var(--saffron-100)', solid: 'var(--saffron-500)' },
  iris: { tint: 'var(--iris-100)', solid: 'var(--iris-500)' },
  rose: { tint: 'var(--rose-100)', solid: 'var(--rose-500)' },
  cobalt: { tint: 'var(--cobalt-100)', solid: 'var(--cobalt-500)' },
}
