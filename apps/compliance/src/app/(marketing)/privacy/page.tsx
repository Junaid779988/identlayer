/**
 * Privacy notice, a draft (docs/site/v2/DIRECTION.md, section 10.11). Not in force
 * and not reviewed by a lawyer: the page says so first, and carries noindex
 * until a legal review is recorded.
 */
import { PageLd, pageMetadata } from '@/components/marketing/site/seo'
import { Legal } from '@/components/marketing/company/Legal'
import '@/components/marketing/company/company.css'

export const generateMetadata = () => pageMetadata('privacy')

const KEYS = ['who', 'collect', 'why', 'notKept', 'see', 'where', 'howLong', 'choices', 'contact'] as const

export default function Page() {
  return (
    <>
      <PageLd page="privacy" />
      <Legal page="privacy" keys={KEYS} notes={['1']} />
    </>
  )
}
