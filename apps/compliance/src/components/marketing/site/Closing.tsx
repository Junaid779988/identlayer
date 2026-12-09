/**
 * The closing section: "Bring us a deal you closed last month." Used on the
 * home page and the two product pages only (DIRECTION.md, section 10.2).
 * A page may pass its own head and body.
 */
import { getTranslations } from 'next-intl/server'
import { ROUTES } from './links'
import { Body, Button, Head, Section } from './type'

export async function Closing({ title, body }: { title?: string; body?: string } = {}) {
  const t = await getTranslations('marketing.site.closing')
  return (
    <Section id="talk" className="ed-talk" labelledBy="talk-head">
      <Head id="talk-head" size="xl">
        {title ?? t('title')}
      </Head>
      <Body>
        <p>{body ?? t('body')}</p>
        <Button href={ROUTES.walkthrough}>{t('button')}</Button>
      </Body>
    </Section>
  )
}
