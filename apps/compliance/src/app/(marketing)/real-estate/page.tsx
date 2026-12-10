/**
 * /real-estate (docs/site/v2/DIRECTION.md, section 10.2): a rule digest, one
 * chapter per check. Each chapter sets the rule in mono with its footnote on
 * the left, what identlayer does at lede size on the right, and one drawing of
 * its own. The page's one moving part is the three report lines in chapter 5.
 *
 * Static. Every regulatory sentence is listed with its rows in
 * components/marketing/realestate/cite.ts.
 */
import { Chapter } from '@/components/marketing/realestate/Chapter'
import { DeepOwnership } from '@/components/marketing/realestate/DeepOwnership'
import { FundsSheet } from '@/components/marketing/realestate/FundsSheet'
import { IdentitySheet } from '@/components/marketing/realestate/IdentitySheet'
import { Opening } from '@/components/marketing/realestate/Opening'
import { Report } from '@/components/marketing/realestate/Report'
import { Retention } from '@/components/marketing/realestate/Retention'
import { ScreeningSheet } from '@/components/marketing/realestate/ScreeningSheet'
import { Closing } from '@/components/marketing/site/Closing'
import { PageLd, pageMetadata } from '@/components/marketing/site/seo'
import '@/components/marketing/realestate/realestate.css'

export const generateMetadata = () => pageMetadata('realEstate')

export default function RealEstatePage() {
  return (
    <>
      <PageLd page="realEstate" />
      <Opening />
      <Chapter id="buyer" notes={['2']} guides={['pep']} className="ed-ch-buyer">
        <IdentitySheet />
      </Chapter>
      <Chapter id="owners" notes={['3']}>
        <DeepOwnership />
      </Chapter>
      <Chapter id="funds" notes={['4']} guides={['funds', 'edd']} className="ed-ch-funds">
        <FundsSheet />
      </Chapter>
      <Chapter id="screening" notes={['5', '6']} guides={['screening', 'pep']} className="ed-ch-screening">
        <ScreeningSheet />
      </Chapter>
      <Report />
      <Chapter id="kept" notes={['8']}>
        <Retention />
      </Chapter>
      <Closing />
    </>
  )
}
