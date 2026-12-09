/**
 * Graphic 3: the file spine.
 *
 * A vertical line with one evidence card per step, newest on top, as in the
 * product. Each card has a time, who acted, what happened and an 8 character
 * hash. A decision's ring is filled green. At the end of its timeline the
 * spine folds to one line per entry and a seal card types one hash over them.
 *
 * It includes the entry "Activity report drafted", so it is an officer's view.
 */
import { cx } from '@identlayer/ui'
import { CircleCheck, Box } from 'lucide-react'
import { getTranslations } from 'next-intl/server'
import { DEMO } from './demo'
import { bind, Graphic, HashChip, TypedHash, vars, type GraphicProps } from './parts'

export async function FileSpine({ className, ...graphic }: GraphicProps) {
  const t = await getTranslations('marketing')
  const who = {
    agent: DEMO.agent,
    system: t('graphics.spine.system'),
    buyer: t('graphics.spine.buyer'),
    officer: t('graphics.spine.officer', { name: DEMO.officer }),
    systemOfficer: t('graphics.spine.systemOfficer'),
  }
  /* Newest first in the markup, as on screen. The index is the entry's place in time. */
  const entries = DEMO.spine.map((entry, index) => ({ ...entry, index })).reverse()
  return (
    <Graphic name="spine" label={t('graphics.spine.alt')} className={cx('mk-spine', className)} {...graphic}>
      <p className="mk-spine-title text-caption text-ink-2">{t('graphics.spine.title')}</p>
      <i className="mk-spine-line mk-grow-y" style={bind('sl')} />
      <ol className="mk-spine-list">
        {entries.map((entry) => (
          <li key={entry.hash} className={cx('mk-ent', 'decision' in entry && 'mk-ent-decision')} style={vars({ '--e': `var(--e${entry.index}, 1)`, '--pos': `var(--p${entry.index}, 0)` })}>
            <span className="mk-ent-when text-caption font-normal text-ink-2">
              <b className="me-1.5 font-medium text-ink">{entry.time}</b>
              {who[entry.who]}
            </span>
            <span className="mk-ent-what block truncate">{t(`graphics.spine.${entry.what}`)}</span>
            <HashChip className="mk-ent-hash">{entry.hash}</HashChip>
          </li>
        ))}
      </ol>
      <div className="mk-seal mk-rise" style={bind('seal', { '--rise': '14px' })}>
        <div className="flex items-center justify-between text-caption">
          <span className="inline-flex items-center gap-1.5">
            <Box size={16} strokeWidth={1.75} />
            {t('graphics.spine.sealTitle')}
          </span>
          <span className="mk-slide inline-flex items-center gap-1.5" style={bind('sealok', { '--shift': '6px' })}>
            <CircleCheck size={16} strokeWidth={1.75} />
            {t('graphics.spine.match')}
          </span>
        </div>
        <TypedHash lines={DEMO.recordHash} className="mt-2" />
        <p className="mt-2 text-caption font-normal">{t('graphics.spine.sealNote')}</p>
      </div>
    </Graphic>
  )
}
