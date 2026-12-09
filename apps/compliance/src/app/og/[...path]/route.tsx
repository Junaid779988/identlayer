/**
 * Open Graph cards for the inner marketing pages and the guides, drawn with
 * next/og at build time: /og/real-estate, /og/guides/source-of-funds. The
 * home page shares the film's poster instead (components/marketing/site/seo.tsx).
 * Static: every path is listed up front and any other path is a 404.
 */
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { ImageResponse } from 'next/og'
import { OgCard } from '@/components/marketing/og/Card'
import { cardFor, cards } from '@/components/marketing/og/card'
import { OG_DISPLAY_SLOT } from '@/components/marketing/og/tokens'
import { OG_SIZE } from '@/components/marketing/site/seo'

export const dynamic = 'force-static'
export const dynamicParams = false

export function generateStaticParams(): { path: string[] }[] {
  return cards().map((card) => ({ path: card.segments }))
}

const FONTS = join(process.cwd(), 'src/components/marketing/og/fonts')

export async function GET(_request: Request, { params }: { params: Promise<{ path: string[] }> }) {
  const card = cardFor((await params).path)
  if (!card) return new Response('Not found', { status: 404 })
  const [display, mono] = await Promise.all([
    readFile(join(FONTS, 'readex-pro-270.ttf')),
    readFile(join(FONTS, 'ibm-plex-mono-400.ttf')),
  ])
  return new ImageResponse(<OgCard card={card} />, {
    ...OG_SIZE,
    fonts: [
      { name: 'Readex Pro', data: display, weight: OG_DISPLAY_SLOT, style: 'normal' },
      { name: 'IBM Plex Mono', data: mono, weight: 400, style: 'normal' },
    ],
  })
}
