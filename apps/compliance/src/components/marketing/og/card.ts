/**
 * What an Open Graph card prints, worked out from the page list: the display
 * head, the label on the index tab, and the address in the footer. Pure, so
 * og.test.ts can check every card without drawing it.
 */
import marketing from '@/messages/en/marketing.json'
import { GUIDE_PAGES, PAGES, shortTitle } from '../site/pages'

export type Card = {
  /** The path segments after /og, as the route receives them. */
  segments: string[]
  head: string
  tab: string
  address: string
  /** Display size in px, stepped down for long heads so three lines fit. */
  size: number
}

function lookup(key: string): unknown {
  return key.split('.').reduce<unknown>((node, part) => (node && typeof node === 'object' ? (node as Record<string, unknown>)[part] : undefined), marketing)
}

const has = (key: string) => typeof lookup(key) === 'string'

function message(key: string): string {
  const value = lookup(key)
  if (typeof value !== 'string') throw new Error(`No message marketing.${key}`)
  return value
}

/** Display size in px, the largest that keeps the head to two lines (three past 60 characters) inside the sheet. */
export function displaySize(head: string): number {
  if (head.length <= 44) return 92
  if (head.length <= 60) return 80
  return 72
}

const address = (path: string) => `identlayer.com${path}`

export function cards(): Card[] {
  const pages = PAGES.filter((entry) => entry.path !== '/').map((entry) => {
    const head = message(entry.head)
    /* The tab carries the page's name as the footer gives it; a page the footer does not list falls back to its crumb or title. */
    const footer = `site.footer.${entry.key}`
    const crumb = `${entry.meta}.meta.crumb`
    const tab = has(footer) ? message(footer) : has(crumb) ? message(crumb) : shortTitle(message(`${entry.meta}.meta.title`))
    return { segments: entry.path.slice(1).split('/'), head, tab, address: address(entry.path), size: displaySize(head) }
  })
  const guides = GUIDE_PAGES.map((entry) => {
    const head = message(entry.head)
    return { segments: entry.path.slice(1).split('/'), head, tab: message('site.footer.guides'), address: address(entry.path), size: displaySize(head) }
  })
  return [...pages, ...guides]
}

export function cardFor(segments: readonly string[]): Card | undefined {
  return cards().find((card) => card.segments.join('/') === segments.join('/'))
}
