/**
 * /guides/[slug] (docs/site/v2/DIRECTION.md, section 10.8): one guide. Thirteen
 * slugs (ten for real estate, one per other sector page), all prerendered; anything else is a 404. Static, no motion. Every
 * footnote is traced to its rows in components/marketing/guides/cite.ts.
 */
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import type { ReactNode } from 'react'
import { Article } from '@/components/marketing/guides/Article'
import { FundsTable } from '@/components/marketing/guides/FundsTable'
import { GUIDES, guideBySlug, type GuideKey } from '@/components/marketing/guides/guides'
import { ReportForm } from '@/components/marketing/guides/ReportForm'
import { RuleTable } from '@/components/marketing/guides/RuleTable'
import { ScreenTimeline } from '@/components/marketing/guides/ScreenTimeline'
import { ShareBars } from '@/components/marketing/guides/ShareBars'
import { SpineLabel } from '@/components/marketing/guides/SpineLabel'
import { Supervisors } from '@/components/marketing/guides/Supervisors'
import { GuideLd, guideMetadata } from '@/components/marketing/site/seo'
import '@/components/marketing/guides/guides.css'

export const dynamicParams = false

export function generateStaticParams() {
  return GUIDES.map((guide) => ({ slug: guide.slug }))
}

const DRAWINGS: Record<GuideKey, () => ReactNode> = {
  supervisor: () => <Supervisors />,
  owners: () => <ShareBars />,
  funds: () => <FundsTable />,
  screening: () => <ScreenTimeline />,
  report: () => <ReportForm />,
  records: () => <SpineLabel />,
  pep: () => <RuleTable guide="pep" />,
  edd: () => <RuleTable guide="edd" />,
  tipping: () => <RuleTable guide="tipping" />,
  suspicion: () => <RuleTable guide="suspicion" />,
  dealer: () => <RuleTable guide="dealer" />,
  provider: () => <RuleTable guide="provider" />,
  accountant: () => <RuleTable guide="accountant" />,
}

type Props = { params: Promise<{ slug: string }> }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const guide = guideBySlug((await params).slug)
  return guide ? guideMetadata(guide.slug) : {}
}

export default async function GuidePage({ params }: Props) {
  const guide = guideBySlug((await params).slug)
  if (!guide) notFound()
  return (
    <>
      <GuideLd slug={guide.slug} />
      <Article guide={guide} drawing={DRAWINGS[guide.key]()} />
    </>
  )
}
