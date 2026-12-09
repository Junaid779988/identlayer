import type { Messages } from '@/i18n/messages'

/**
 * The link surface's own words, handed from the server page to the flow as a
 * prop. Only the shared and system words are sent to every browser, so a
 * client component takes its surface's copy this way.
 */
export type LinkCopy = Messages['link']

/** Put values into a message: "Hello {name}" with { name: "Demo" } gives "Hello Demo". */
export function fill(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (whole, key: string) => (key in values ? String(values[key]) : whole))
}
