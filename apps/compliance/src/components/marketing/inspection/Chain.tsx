/**
 * The record, checked: five entries of one deal's file, each carrying the
 * hash of the entry before it and its own. Then the fourth entry's time is
 * changed after it was recorded; computed again, its hash no longer matches
 * the stored one, and the record check stops there.
 *
 * The hashes are real. They are computed here, on the server, by the same
 * code that keeps the product's record (`appendEvent` and `computeEventHash`
 * in packages/core/src/platform/events.ts), over demo entries. The verdict is
 * what `verifyChain` returns for the changed record. Officer's view.
 */
import { cx } from '@identlayer/ui'
import { appendEvent, computeEventHash, sha256Hex, verifyChain, type EventInput, type EventRecord } from '@identlayer/core'
import { CircleAlert, CircleCheck, CircleX } from 'lucide-react'
import { getTranslations } from 'next-intl/server'
import { DEMO } from '../graphics/demo'
import { bind, Graphic, vars } from '../graphics/parts'
import { CHAIN_ROWS } from '../graphics/timelines-pages'

/** UAE time is UTC + 4: 10:24 in Dubai is 06:24 UTC. */
const at = (time: string) => {
  const [h = '0', m = '0'] = time.split(':')
  return `2026-12-09T${String(Number(h) - 4).padStart(2, '0')}:${m}:00.000Z`
}
const KINDS = ['link.sent', 'verification.completed', 'ownership.traced', 'source_of_funds.received', 'screening.completed'] as const
const ACTORS = { agent: 'user:demo-agent', system: 'system', buyer: 'party:demo-holdings' } as const
const CHANGED = 3
const CHANGED_TO = '10:12'

function record(labels: readonly string[]) {
  const entries = DEMO.spine.slice(0, CHAIN_ROWS)
  const inputs: EventInput[] = entries.map((entry, index) => ({
    orgId: 'demo-realty',
    subjectType: 'deal',
    subjectId: 'demo-deal-1804',
    kind: KINDS[index] ?? 'note',
    actor: ACTORS[entry.who as keyof typeof ACTORS] ?? 'system',
    summary: labels[index] ?? '',
    payloadHash: sha256Hex(`demo payload ${index}`),
    at: at(entry.time),
    officerOnly: false,
  }))
  const events: EventRecord[] = []
  for (const input of inputs) events.push(appendEvent(events.at(-1) ?? null, input))
  const original = events[CHANGED]
  if (!original) throw new Error('The demo record is too short')
  /* The change: the time on one stored entry is rewritten, and nothing else. */
  const changed: EventRecord = { ...original, at: at(CHANGED_TO) }
  const recomputed = computeEventHash(changed.prevHash, changed)
  const check = verifyChain(events.map((event, index) => (index === CHANGED ? changed : event)))
  return { events, recomputed, check }
}

const short = (hash: string) => hash.slice(0, 8)

export async function Chain({ className, play = true }: { className?: string; play?: boolean }) {
  const t = await getTranslations('marketing')
  const who = { agent: DEMO.agent, system: t('graphics.spine.system'), buyer: t('graphics.spine.buyer') } as Record<string, string>
  const rows = DEMO.spine.slice(0, CHAIN_ROWS)
  const { events, recomputed, check } = record(rows.map((row) => t(`graphics.spine.${row.what}`)))
  /* The page states this verdict in words; refuse to render a picture that disagrees with the code. */
  if (check.ok || check.firstBrokenIndex !== CHANGED) throw new Error('The chain graphic no longer matches verifyChain')
  return (
    <Graphic name="chain" play={play || undefined} label={t('inspection.trust.alt')} className={cx('mk-chain', className)}>
      <ol className="mk-chain-list">
        {events.map((event, index) => {
          const row = rows[index]
          const changed = index === CHANGED
          return (
            <li key={event.hash} className={cx('mk-chain-row mk-rise', changed && 'is-changed')} style={bind(`ca${index}`, { '--rise': '12px' })}>
              <span className="mk-chain-n">{index + 1}</span>
              <div className="mk-chain-what">
                <p className="mk-chain-when">
                  <span className="mk-chain-time">
                    <b className={cx(changed && 'mk-chain-old')}>{row?.time}</b>
                    {changed ? (
                      <b className="mk-chain-new mk-slide" style={bind('chg', { '--shift': '-6px' })}>
                        {CHANGED_TO}
                      </b>
                    ) : null}
                  </span>
                  {who[row?.who ?? 'system']}
                </p>
                <p className="mk-chain-title">{t(`graphics.spine.${row?.what ?? 'identity'}`)}</p>
                {changed ? (
                  <p className="mk-chain-flag mk-fade" style={bind('chg')}>
                    <CircleAlert size={14} strokeWidth={1.75} />
                    {t('inspection.trust.changed')}
                  </p>
                ) : null}
              </div>
              <div className="mk-chain-hashes">
                <p>
                  <span>{t('inspection.trust.prev')}</span>
                  <code className="mk-chain-chip">{short(event.prevHash)}</code>
                </p>
                <p>
                  <span>{t('inspection.trust.hash')}</span>
                  <code className={cx('mk-chain-chip', changed && 'mk-chain-stored')}>{short(event.hash)}</code>
                </p>
              </div>
              {index < CHAIN_ROWS - 1 ? <i className="mk-chain-link mk-grow-y" style={bind(`cl${index}`)} /> : null}
              <span className="mk-chain-state">
                {changed ? (
                  <span className="mk-chain-check">
                    <span className="mk-chain-recomputed mk-rise" style={bind('rec', { '--rise': '6px' })}>
                      <span>{t('inspection.trust.recomputed')}</span>
                      <code className="mk-chain-chip">{short(recomputed)}</code>
                    </span>
                    <span className="mk-chain-bad mk-fade" style={bind('brk')}>
                      <CircleX size={16} strokeWidth={1.75} />
                      {t('inspection.trust.noMatch')}
                    </span>
                  </span>
                ) : index < CHANGED ? (
                  <span className="mk-chain-ok mk-fade" style={vars({ '--o': `var(--ok${index}, 1)` })}>
                    <CircleCheck size={16} strokeWidth={1.75} />
                    {t('inspection.trust.match')}
                  </span>
                ) : null}
              </span>
            </li>
          )
        })}
      </ol>
      <div className="mk-chain-verdict mk-rise" style={bind('ver', { '--rise': '10px' })}>
        <CircleX size={20} strokeWidth={1.75} />
        <div>
          <p className="mk-chain-verdict-title">{t('inspection.trust.verdictTitle')}</p>
          <p className="mk-chain-verdict-body">{t('inspection.trust.verdictBody')}</p>
        </div>
      </div>
    </Graphic>
  )
}
