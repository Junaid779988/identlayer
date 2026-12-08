import type { Metadata } from 'next'
import { DesignGuide } from '@/design-demo/DesignGuide'
import { getMessages, parseLang } from '@/design-demo/messages'

type Props = { searchParams: Promise<{ lang?: string | string[] }> }

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const t = getMessages(parseLang((await searchParams).lang))
  return { title: `${t.meta.title} | identlayer`, description: t.meta.subtitle }
}

/** The living style guide (brief 6.12). Add ?lang=ar for Arabic and right-to-left. */
export default async function DesignPage({ searchParams }: Props) {
  return <DesignGuide lang={parseLang((await searchParams).lang)} />
}
