/** "Two people will ask to see it." The inspector's whole file against the developer's one sheet. */
import { ICON_SIZE } from '@identlayer/ui'
import { getTranslations } from 'next-intl/server'
import { DEMO } from '../graphics/demo'
import { plain, say } from '../site/rich'
import { Body, Head, Notes, Section } from '../site/type'

const TICK = (
  <svg width={ICON_SIZE.inline} height={ICON_SIZE.inline} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden>
    <path d="M4 12l5 5L20 6" />
  </svg>
)

export async function Readers() {
  const t = await getTranslations('marketing.home.readers')
  const film = await getTranslations('marketing.home.film.tabs')
  const tabs = (['identity', 'owners', 'funds', 'screening', 'decision', 'report'] as const).map((key) => film(key))
  return (
    <Section id="readers" className="ed-readers" labelledBy="readers-head">
      <Head id="readers-head">{t('title')}</Head>
      <Body>
        <p>{say(t, 'body', 'readers')}</p>
      </Body>
      <Notes scope="readers" notes={[{ n: '8', text: say(t, 'notes.n8', 'readers') }]} />
      <div className="ed-pair">
        <div className="ed-pair-a">
          <p className="ed-label">
            {t('inspector')} <span>{t('inspectorDoes')}</span>
          </p>
          <div className="ed-fsheet ed-fsheet-full" role="img" aria-label={t('inspectorAlt')}>
            <div className="ed-ftabs" aria-hidden>
              {tabs.map((tab) => (
                <span key={tab}>
                  <span className="ed-vertical">{tab}</span>
                </span>
              ))}
            </div>
            <div aria-hidden>
              <p className="ed-fsheet-k">{DEMO.file}</p>
              <p className="ed-fsheet-t">{DEMO.property}</p>
              <ul>
                <li>
                  <span>{t('sheets')}</span>
                  <span>{tabs.length}</span>
                </li>
                <li>
                  <span>{t('entries')}</span>
                  <span>{DEMO.spine.length}</span>
                </li>
                <li>
                  <span>{t('decision')}</span>
                  <span>{DEMO.officer}</span>
                </li>
                <li>
                  <span>{t('report')}</span>
                  <span>{DEMO.officer}</span>
                </li>
                <li>
                  <span>{t('opened')}</span>
                  <span>{t('accessLog')}</span>
                </li>
              </ul>
            </div>
          </div>
        </div>
        <div className="ed-pair-b">
          <p className="ed-label">
            {t('developer')} <span>{t('developerDoes')}</span>
          </p>
          <div className="ed-fsheet" role="img" aria-label={plain(t, 'developerAlt')}>
            <div aria-hidden>
              <p className="ed-fsheet-k">{t('buyerFile')}</p>
              <p className="ed-fsheet-t">{DEMO.buyer}</p>
              <ul>
                {(['identity', 'owners', 'funds', 'screening'] as const).map((key) => (
                  <li key={key}>
                    <span className="ed-ck2">
                      {TICK}
                      {t(key)}
                    </span>
                    <span>{t('checked')}</span>
                  </li>
                ))}
                <li>
                  <span>{t('decidedBy')}</span>
                  <span>{plain(t, 'decidedValue')}</span>
                </li>
              </ul>
              <p className="ed-fsheet-ft">{t('footer')}</p>
            </div>
          </div>
        </div>
      </div>
    </Section>
  )
}
