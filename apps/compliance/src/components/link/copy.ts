
import type { Sector } from '@identlayer/ui'

/**
 * The link surface's own words, handed from the server page to the flow as a
 * prop. Only the shared and system words are sent to every browser, so a
 * client component takes its surface's copy this way. It is the copy for the
 * organisation's sector (./sector-copy.ts), with no other sector's words.
 */
export type { LinkCopy } from './sector-copy'

/** What the flow draws from the organisation's sector pack: its colour token (the steps card's tab) and whether the developer share choice is offered (real estate only). */
export interface LinkSector {
  colour: Sector
  developerShare: boolean
}

/** Put values into a message: "Hello {name}" with { name: "Demo" } gives "Hello Demo". */
export function fill(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (whole, key: string) => (key in values ? String(values[key]) : whole))
}
