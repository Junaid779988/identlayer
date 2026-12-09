/**
 * The top of /real-estate (DIRECTION.md, section 10.2): the page head at
 * 95 px, the standfirst beside its last line, the contents of the digest as a
 * ruled list, then "Who the rules come from." with its footnote.
 */
import { getTranslations } from 'next-intl/server'
import { say } from '../site/rich'
import { Head, Lede, Notes, Section } from '../site/type'
import { CHAPTERS, RE_WORDS } from './words'

export async function Opening() {
  const t = await getTranslations('marketing.realEstate')
  return (
    <>
      <section className="ed-rhero" aria-labelledby="re-head">
        <div className="ed-wrap ed-grid">
          <Head as="h1" id="re-head">
            {t('hero.title')}
          </Head>
          <p className="ed-rhero-stand">{t('hero.standfirst')}</p>
          <nav className="ed-rcontents" aria-label={t('hero.contents')}>
            <ol>
              {CHAPTERS.map((id, index) => (
                <li key={id}>
                  <a href={`#${id}`}>
                    <span className="ed-mono">{index + 1}</span>
                    {t(`${id}.title`)}
                  </a>
                </li>
              ))}
            </ol>
          </nav>
        </div>
      </section>
      <Section id="who" className="ed-files ed-rwho" labelledBy="who-head">
        <Head id="who-head">{t('who.title')}</Head>
        <Notes scope="re" notes={[{ n: '1', text: say(t, 'who.notes.n1', 're', RE_WORDS) }]} />
        <Lede>
          <p>{say(t, 'who.p1', 're', RE_WORDS)}</p>
          <p>{say(t, 'who.p2', 're', RE_WORDS)}</p>
        </Lede>
      </Section>
    </>
  )
}
