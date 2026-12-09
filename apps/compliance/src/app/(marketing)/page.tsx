/**
 * identlayer.com home (docs/site/v2/DIRECTION.md, section 10.1): a
 * publication about one sale. Static. Server components throughout; the
 * client code is the film player, the cash line, the ledger and the nav.
 */
import { Cash } from '@/components/marketing/home/Cash'
import { Decide } from '@/components/marketing/home/Decide'
import { Files } from '@/components/marketing/home/Files'
import { Hero } from '@/components/marketing/home/Hero'
import { Now } from '@/components/marketing/home/Now'
import { Owners } from '@/components/marketing/home/Owners'
import { Readers } from '@/components/marketing/home/Readers'
import { Record } from '@/components/marketing/home/Record'
import { Closing } from '@/components/marketing/site/Closing'
import { PageLd, pageMetadata } from '@/components/marketing/site/seo'

export const generateMetadata = () => pageMetadata('home')

export default function MarketingHome() {
  return (
    <>
      <PageLd page="home" />
      <Hero />
      <Files />
      <Owners />
      <Cash />
      <Decide />
      <Record />
      <Readers />
      <Now />
      <Closing />
    </>
  )
}
