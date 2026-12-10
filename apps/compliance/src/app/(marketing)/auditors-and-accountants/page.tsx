/**
 * /auditors-and-accountants (brief 7.6; docs/site/v2/DIRECTION.md, section 10.12): the rule digest
 * for this kind of business and what a firm in it can use today. The page is
 * built from components/marketing/sectors (SectorPage, words.ts, cite.ts).
 * Static.
 */
import { SectorPage } from '@/components/marketing/sectors/SectorPage'
import { PageLd, pageMetadata } from '@/components/marketing/site/seo'
import '@/components/marketing/realestate/realestate.css'
import '@/components/marketing/sectors/sectors.css'

export const generateMetadata = () => pageMetadata('auditors')

export default function Page() {
  return (
    <>
      <PageLd page="auditors" />
      <SectorPage sector="auditors" />
    </>
  )
}
