/** "Compliance work is files." The page's one statement head, the lede in columns 5 to 11, the footnotes sticky in 1 to 3. */
import { getTranslations } from 'next-intl/server'
import { say } from '../site/rich'
import { Head, Lede, Notes, Section } from '../site/type'

export async function Files() {
  const t = await getTranslations('marketing.home.files')
  return (
    <Section id="files" className="ed-files" labelledBy="files-head">
      <Head id="files-head" size="3xl">
        {t('title')}
      </Head>
      <Notes
        scope="files"
        label={t('notesLabel')}
        notes={(['1', '2', '3', '4'] as const).map((n) => ({ n, text: say(t, `notes.n${n}`, 'files') }))}
      />
      <Lede>
        <p>{say(t, 'p1', 'files')}</p>
        <p>{say(t, 'p2', 'files')}</p>
        <p>{say(t, 'p3', 'files')}</p>
      </Lede>
    </Section>
  )
}
