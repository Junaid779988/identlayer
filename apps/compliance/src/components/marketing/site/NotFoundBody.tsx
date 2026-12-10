/**
 * The marketing 404's body (docs/site/v2/DIRECTION.md, section 10.11): the
 * head, one line and one link. No illustration. Shared by the site's static
 * 404 and the catch-all's own 404, which gives a signed-in person "Go to my
 * home" in place of the site's home page.
 */
import { getTranslations } from 'next-intl/server'
import { ROUTES } from './links'
import { Head, Lede, Section, TextLink } from './type'

export async function MarketingNotFoundBody({ home }: { home: string | null }) {
  const t = await getTranslations('marketing.notFound')
  const s = await getTranslations('system')
  return (
    <Section className="ed-nf" labelledBy="nf-head" rule={false}>
      <Head as="h1" id="nf-head">
        {t('title')}
      </Head>
      <Lede>
        <p data-testid="not-found">{t('body')}</p>
        {home === null ? (
          <TextLink href={ROUTES.home}>{t('home')}</TextLink>
        ) : (
          <TextLink href={home} testId="not-found-home">
            {s('notFound.myHome')}
          </TextLink>
        )}
      </Lede>
    </Section>
  )
}
