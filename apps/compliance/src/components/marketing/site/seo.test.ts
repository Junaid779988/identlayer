/**
 * Every marketing route has metadata, is in the sitemap (or is a draft that
 * says noindex), has an Open Graph card, and its words have no em dash and no
 * Title Case heading. The list of routes is read from the folders under
 * src/app/(marketing), so a new page that is not wired fails here.
 */
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import marketing from '@/messages/en/marketing.json'
import robots, { DISALLOW } from '@/app/robots'
import sitemap from '@/app/sitemap'
import { cards, displaySize } from '../og/card'
import { OG_TOKEN_SOURCE, OG_TOKENS } from '../og/tokens'
import { GUIDES } from '../guides/guides'
import { abs, article, breadcrumbs, serialise, software } from './ld'
import { OG_SIZE } from './seo'
import { GUIDE_PAGES, ogPath, PAGES } from './pages'

const APP = path.resolve(import.meta.dirname, '../../../app')
const MARKETING = path.join(APP, '(marketing)')

/** Every page.tsx under (marketing), as its folder ('' for home), skipping the catch-all 404. */
function routeFolders(dir = MARKETING, prefix = ''): string[] {
  const found: string[] = []
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (!entry.isDirectory()) {
      if (entry.name === 'page.tsx') found.push(prefix)
      continue
    }
    if (entry.name.startsWith('[...')) continue
    found.push(...routeFolders(path.join(dir, entry.name), prefix === '' ? entry.name : `${prefix}/${entry.name}`))
  }
  return found.sort()
}

const source = (folder: string) => fs.readFileSync(path.join(MARKETING, folder, 'page.tsx'), 'utf8')

function lookup(key: string): unknown {
  return key.split('.').reduce<unknown>((node, part) => (node && typeof node === 'object' ? (node as Record<string, unknown>)[part] : undefined), marketing)
}
const text = (key: string): string => {
  const value = lookup(key)
  if (typeof value !== 'string') throw new Error(`No message marketing.${key}`)
  return value
}
function leaves(value: unknown, prefix: string): [string, string][] {
  if (typeof value === 'string') return [[prefix, value]]
  if (typeof value !== 'object' || value === null) return []
  return Object.entries(value).flatMap(([key, child]) => leaves(child, `${prefix}.${key}`))
}

/** The message namespaces a route prints. Home prints the site furniture too. */
function namespaces(meta: string): string[] {
  return meta === '' ? ['meta', 'home', 'site'] : [meta.split('.')[0]!]
}

const HEADING = /(^|\.)(title|head|heading|h1|h2)$/
/** Proper nouns a heading may carry after its first word. Acronyms (UAE, DFSA) pass on their own. */
const PROPER = new Set(['Ministry', 'Economy', 'Tourism', 'Dubai', 'Abu', 'Dhabi', 'Marina', 'Gate', 'Demo'])

/** Words after the first that start with a capital and are not a proper noun or an acronym. */
function titleCase(heading: string): string[] {
  const words = heading
    .replace(/<[^>]+>/g, '')
    .replace(/\{[^}]+\}/g, 'x')
    .replace(/\s*\|\s*identlayer$/, '')
    .split(/\s+/)
    .slice(1)
    .map((word) => word.replace(/[^A-Za-z0-9’']/g, ''))
  return words.filter((word) => /^[A-Z]([a-z]|$)/.test(word) && word !== 'I' && !PROPER.has(word))
}

describe('marketing routes', () => {
  const folders = routeFolders()
  const registered = [...PAGES.map((entry) => entry.folder), 'guides/[slug]'].sort()

  it('lists every page under (marketing) in pages.ts, and nothing that does not exist', () => {
    expect(folders).toEqual(registered)
  })

  it('gives every page its metadata and structured data through the helper', () => {
    for (const entry of PAGES) {
      const code = source(entry.folder)
      expect(code, entry.folder || 'home').toMatch(new RegExp(`generateMetadata[^\\n]*pageMetadata\\('${entry.key}'\\)`))
      expect(code, entry.folder || 'home').toContain(`<PageLd page="${entry.key}" />`)
      expect(code, `${entry.folder || 'home'} types its own JSON-LD`).not.toContain('application/ld+json')
    }
    const guide = source('guides/[slug]')
    expect(guide).toMatch(/generateMetadata[\s\S]*guideMetadata\(/)
    expect(guide).toContain('<GuideLd slug=')
  })

  it('has a title and a description for every page and guide, short enough to show in a result', () => {
    const metas = [...PAGES.map((entry) => entry.meta), ...GUIDE_PAGES.map((entry) => entry.meta)]
    for (const meta of metas) {
      const prefix = meta === '' ? 'meta' : `${meta}.meta`
      const title = text(`${prefix}.title`)
      const description = text(`${prefix}.description`)
      expect(title.length, prefix).toBeLessThanOrEqual(70)
      if (meta !== '') expect(title, prefix).toMatch(/ \| identlayer$/)
      expect(description.length, prefix).toBeGreaterThanOrEqual(50)
      expect(description.length, prefix).toBeLessThanOrEqual(180)
    }
  })

  it('puts every open page and every guide in the sitemap, and keeps drafts out', () => {
    const urls = sitemap().map((entry) => entry.url)
    for (const entry of PAGES) {
      if (entry.index) expect(urls, entry.path).toContain(abs(entry.path))
      else expect(urls, entry.path).not.toContain(abs(entry.path))
    }
    for (const entry of GUIDE_PAGES) expect(urls).toContain(abs(entry.path))
    expect(GUIDE_PAGES.map((entry) => entry.slug)).toEqual(GUIDES.map((guide) => guide.slug))
    expect(new Set(urls).size).toBe(urls.length)
    expect(urls.every((url) => url.startsWith('https://identlayer.com/'))).toBe(true)
  })

  it('marks the drafts noindex in their own words as well', () => {
    for (const entry of PAGES.filter((item) => !item.index)) expect(text(entry.head), entry.key).toMatch(/\(draft\)$/)
  })

  it('has no em or en dash anywhere in the words a route prints', () => {
    for (const entry of [...PAGES, ...GUIDE_PAGES]) {
      for (const space of namespaces(entry.meta)) {
        for (const [key, value] of leaves(lookup(space), space)) expect(value, key).not.toMatch(/[\u2013\u2014]/)
      }
    }
  })

  it('sets every heading and every page title in sentence case', () => {
    const spaces = new Set([...PAGES, ...GUIDE_PAGES].flatMap((entry) => namespaces(entry.meta)))
    let checked = 0
    for (const space of spaces) {
      for (const [key, value] of leaves(lookup(space), space)) {
        if (!HEADING.test(key) && !key.endsWith('.meta.title')) continue
        checked += 1
        expect(titleCase(value), `${key}: ${value}`).toEqual([])
      }
    }
    expect(checked).toBeGreaterThan(40)
    expect(titleCase('Who Can Read A File?')).toEqual(['Can', 'Read', 'A', 'File'])
    expect(titleCase('Who supervises a brokerage in the UAE?')).toEqual([])
  })
})

describe('robots.txt', () => {
  /** Googlebot's matching: a rule is a path prefix, and a trailing $ anchors it. */
  const blocks = (rule: string, url: string) => (rule.endsWith('$') ? url === rule.slice(0, -1) : url.startsWith(rule))

  it('keeps crawlers out of the product, the buyer link and the file check', () => {
    for (const url of ['/app', '/app/deals', '/console', '/developer', '/admin', '/desk', '/onboarding/firm', '/sign-in', '/l/abc', '/f/DEMO-1', '/api/webhooks/x']) {
      expect(DISALLOW.some((rule) => blocks(rule, url)), url).toBe(true)
    }
  })

  it('lets them read every marketing page, its card and the icons', () => {
    const open = [...PAGES.map((entry) => entry.path), ...GUIDE_PAGES.map((entry) => entry.path), ...cards().map((card) => `/og/${card.segments.join('/')}`)]
    for (const url of [...open, '/apple-icon.png', '/icon.svg', '/brand/icon-512.png', '/site/hero-poster.png', '/status']) {
      expect(DISALLOW.some((rule) => blocks(rule, url)), url).toBe(false)
    }
    const file = robots()
    expect(file.sitemap).toBe('https://identlayer.com/sitemap.xml')
  })
})

describe('Open Graph cards', () => {
  it('has one card for every inner page and every guide, and none for home, which shares the film poster', () => {
    const paths = cards().map((card) => `/${card.segments.join('/')}`)
    const expected = [...PAGES.filter((entry) => entry.path !== '/').map((entry) => entry.path), ...GUIDE_PAGES.map((entry) => entry.path)]
    expect(paths.sort()).toEqual(expected.sort())
    expect(ogPath('/pricing')).toBe('/og/pricing')
  })

  it('prints the display head, a tab in sentence case and the address', () => {
    for (const card of cards()) {
      expect(card.head.length).toBeGreaterThan(0)
      expect(card.head).not.toMatch(/[\u2013\u2014<{]/)
      expect(titleCase(card.tab), card.tab).toEqual([])
      /* One line in the tab: 316 px at 21 px mono holds 22 characters with its padding. */
      expect(card.tab.length, card.tab).toBeLessThanOrEqual(22)
      expect(card.address).toBe(`identlayer.com/${card.segments.join('/')}`)
      expect(card.size).toBe(displaySize(card.head))
    }
  })

  it('copies its colours and type values from tokens.css', () => {
    const css = fs.readFileSync(path.resolve(import.meta.dirname, '../../../../../../packages/ui/tokens.css'), 'utf8')
    for (const [name, token] of Object.entries(OG_TOKEN_SOURCE)) {
      const match = new RegExp(`${token}:\\s*([^;]+);`).exec(css)
      expect(match, token).not.toBeNull()
      const value = String(OG_TOKENS[name as keyof typeof OG_TOKENS])
      expect(match![1]!.trim().replace(/px$|em$/, '').toLowerCase(), token).toBe(value.toLowerCase())
    }
  })

  it('has every card on record, drawn and listed, and nothing on record that is not a card (site pass)', () => {
    /* docs/screens/site-v2/og, written by e2e/gallery.spec.ts (GALLERY=retake, retakeCards) from the og:image each page names. */
    const screens = path.resolve(import.meta.dirname, '../../../../../../docs/screens')
    const record = path.join(screens, 'site-v2', 'og')
    const index = fs.readFileSync(path.join(screens, 'README.md'), 'utf8')
    const listed = (index.split('### `site-v2/og`')[1] ?? '').split('\n## ')[0]!.split('\n### ')[0]!
    const expected = cards().map((card) => `og-${card.segments.join('-')}.png`).sort()
    for (const sector of ['precious-metals-and-stones', 'corporate-service-providers', 'auditors-and-accountants']) expect(expected).toContain(`og-${sector}.png`)
    for (const entry of GUIDE_PAGES) expect(expected).toContain(`og-guides-${entry.slug}.png`)
    for (const file of expected) {
      const full = path.join(record, file)
      expect(fs.existsSync(full), `${file} on record`).toBe(true)
      const png = fs.readFileSync(full)
      expect(png.subarray(1, 4).toString('latin1'), file).toBe('PNG')
      expect([png.readUInt32BE(16), png.readUInt32BE(20)], file).toEqual([OG_SIZE.width, OG_SIZE.height])
      expect(png.length, file).toBeLessThan(1_500_000)
      expect(listed, `${file} listed in docs/screens/README.md`).toContain(`\`${file}\``)
    }
    expect(fs.readdirSync(record).filter((name) => name.endsWith('.png')).sort()).toEqual(expected)
  })

  it('ships the fonts it draws with', () => {
    for (const file of ['readex-pro-270.ttf', 'ibm-plex-mono-400.ttf']) {
      expect(fs.existsSync(path.resolve(import.meta.dirname, '../og/fonts', file)), file).toBe(true)
    }
  })
})

describe('structured data', () => {
  it('describes the software with no price, offer or rating', () => {
    expect(Object.keys(software('x'))).not.toEqual(expect.arrayContaining(['offers']))
    for (const key of Object.keys(software('x'))) expect(key).not.toMatch(/^(offers|price|priceRange|aggregateRating|review)$/)
  })

  it('builds a breadcrumb and an article from the words it is given', () => {
    const trail = breadcrumbs([
      { name: 'identlayer', path: '/' },
      { name: 'Pricing', path: '/pricing' },
    ]) as { itemListElement: { position: number; item: string }[] }
    expect(trail.itemListElement.map((step) => [step.position, step.item])).toEqual([
      [1, 'https://identlayer.com/'],
      [2, 'https://identlayer.com/pricing'],
    ])
    const piece = article({ headline: 'h', description: 'd', path: '/guides/x', image: '/og/guides/x', checked: '2026-12-09' })
    expect(piece).toMatchObject({ '@type': 'Article', dateModified: '2026-12-09', image: 'https://identlayer.com/og/guides/x' })
    expect(piece).not.toHaveProperty('datePublished')
  })

  it('cannot be closed early by a string inside it', () => {
    expect(serialise({ name: '</script><script>' })).not.toContain('</script>')
  })
})
