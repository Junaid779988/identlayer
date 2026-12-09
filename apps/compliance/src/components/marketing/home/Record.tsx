/**
 * The page's one ink section: "Five years from now, someone will ask to see
 * this file." The fingerprints the file was written with are worked out
 * here, on the server; the ledger works them out again in the browser.
 */
import { getTranslations } from 'next-intl/server'
import { DEMO } from '../graphics/demo'
import { Ledger } from '../graphics/Ledger'
import { chain } from '../graphics/record'
import { plain, say } from '../site/rich'
import { Body, Head, Notes } from '../site/type'

export async function Record() {
  const t = await getTranslations('marketing.home.record')
  const written = await chain(DEMO.spine)
  const original = DEMO.spine[DEMO.tamper.row]?.time ?? ''
  return (
    <section id="record" className="ed-record" aria-labelledby="record-head">
      <div className="ed-wrap ed-grid">
        <Head id="record-head">{t('title')}</Head>
        <Notes scope="record" notes={[{ n: '4', text: say(t, 'notes.n4', 'record') }]} />
        <Body>
          <p>{say(t, 'p1', 'record')}</p>
          <p>{t('p2')}</p>
        </Body>
        <Ledger
          entries={DEMO.spine}
          written={written}
          tamper={DEMO.tamper}
          words={{
            above: t('above'),
            change: t('change', { from: original, to: DEMO.tamper.time }),
            restore: t('restore', { from: original }),
            table: plain(t, 'table'),
            cols: { time: t('cols.time'), who: t('cols.who'), what: t('cols.what'), prev: t('cols.prev'), hash: t('cols.hash'), check: t('cols.check') },
            checks: { matches: t('checks.matches'), changed: t('checks.changed'), unproven: t('checks.unproven') },
            sealLabel: t('sealLabel'),
            sealChanged: t('sealChanged'),
          }}
        />
        <div className="ed-cannot">
          <h3>{t('cannotTitle')}</h3>
          <p>{t('cannot')}</p>
        </div>
      </div>
    </section>
  )
}
