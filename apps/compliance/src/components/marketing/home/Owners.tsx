/** "Behind Demo Holdings Ltd are two people." with the ownership chain across all twelve columns. */
import { getTranslations } from 'next-intl/server'
import { DEMO } from '../graphics/demo'
import { Ownership } from '../graphics/Ownership'
import { plain, say } from '../site/rich'
import { Body, Head, Section } from '../site/type'

export async function Owners() {
  const t = await getTranslations('marketing.home.owners')
  return (
    <Section id="owners" className="ed-owners" labelledBy="owners-head">
      <Head id="owners-head">{say(t, 'title')}</Head>
      <Body>
        <p>{say(t, 'body', 'files')}</p>
      </Body>
      <Ownership
        words={{
          alt: plain(t, 'alt'),
          person: t('person'),
          identified: t('identified'),
          holdingRole: t('holdingRole'),
          buyerRole: t('buyerRole'),
          unit: t('unit'),
          building: DEMO.building,
          ownerOne: DEMO.owners[0].name,
          ownerTwo: DEMO.owners[1].name,
          holding: DEMO.holding,
          buyer: DEMO.buyer,
          shares: [`${DEMO.owners[0].share}%`, `${DEMO.owners[1].share}%`, `${DEMO.holdingShare}%`],
        }}
      />
    </Section>
  )
}
