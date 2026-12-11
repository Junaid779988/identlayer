import type { Sector } from '@identlayer/ui'
import { sectorColourOf } from '@/config/console-sector'

/** The sectors whose names `desk.home.sectorTab` holds: the four built packs, by the colour each pack's own `colourToken` gives (checked in sector-review.test.ts). */
const NAMED: Record<string, `home.sectorTab.${'lagoon' | 'saffron' | 'iris' | 'rose'}`> = {
  'ae.real_estate': 'home.sectorTab.lagoon',
  'ae.dpms': 'home.sectorTab.saffron',
  'ae.csp': 'home.sectorTab.iris',
  'ae.auditors': 'home.sectorTab.rose',
}

/**
 * A desk client card's colour and tab (sector pass, brief 6.3 and 6.6): the
 * client's own sector colour, read from its pack (sectorColourOf), and the
 * sector's name on the tab (`desk.home.sectorTab`). A client with no pack, or
 * with a pack id this build does not know, keeps lagoon with the tab "Client"
 * (`home.tab`): sectorColourOf falls back to lagoon for an unknown id, and
 * naming that fallback "Real estate" would put the client in a sector it is
 * not in (sector pass review).
 */
export function deskClientCard(packId: string | null): { colour: Sector; tab: 'home.tab' | (typeof NAMED)[string] } {
  const tab = packId === null || !Object.hasOwn(NAMED, packId) ? undefined : NAMED[packId]
  if (packId === null || tab === undefined) return { colour: 'lagoon', tab: 'home.tab' }
  return { colour: sectorColourOf(packId), tab }
}
