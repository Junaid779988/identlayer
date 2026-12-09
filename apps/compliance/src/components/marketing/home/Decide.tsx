/** "The last word on unit 1804 belongs to Sara Demo." Recommendation against decision, divided by a rule. */
import { getTranslations } from 'next-intl/server'
import { plain, say } from '../site/rich'
import { Body, Head, Label, Notes, Section } from '../site/type'

export async function Decide() {
  const t = await getTranslations('marketing.home.decide')
  const options = [
    { key: 'proceed', on: true },
    { key: 'decline', on: false },
    { key: 'hold', on: false },
  ] as const
  return (
    <Section id="decide" className="ed-decide" labelledBy="decide-head">
      <Head id="decide-head">{say(t, 'title')}</Head>
      <Body>
        <p>{say(t, 'p1', 'decide')}</p>
        <p>{t('p2')}</p>
      </Body>
      <Notes scope="decide" notes={[{ n: '7', text: say(t, 'notes.n7', 'decide') }]} />
      <div className="ed-exhibit" role="img" aria-label={plain(t, 'alt')}>
        <div className="ed-exhibit-rec" aria-hidden>
          <Label>{t('recommends')}</Label>
          <p className="ed-exhibit-say">{t('say')}</p>
          <div className="ed-notes">
            <p>{t('only')}</p>
          </div>
        </div>
        <div className="ed-exhibit-dec" aria-hidden>
          <Label>{plain(t, 'decides')}</Label>
          <div className="ed-opts">
            {options.map((option) => (
              <div key={option.key} className={option.on ? 'ed-opt ed-opt-on' : 'ed-opt'}>
                <i />
                <span>{t(option.key)}</span>
                <small>{t(`${option.key}Note`)}</small>
              </div>
            ))}
          </div>
          <div className="ed-reason">
            <Label>{t('reason')}</Label>
            <p className="ed-reason-box">{t('reasonValue')}</p>
          </div>
          <p className="ed-signed">{say(t, 'signed', 'decide')}</p>
        </div>
      </div>
    </Section>
  )
}
