/**
 * Graphic 1: the buyer file.
 *
 * An index card with a lagoon tab. Head: name, property, status. Body: a ring
 * in four segments and the four checks. Window: one picture per check, then
 * the risk rating. With `decision`, the officer's decision card rises over the
 * file, "Record decision" is pressed, and only then does the status change.
 *
 * Always an officer's view: caption it "What your compliance officer sees".
 */
import { Button, cx, StatusPill } from '@identlayer/ui'
import { CircleCheck } from 'lucide-react'
import { getTranslations } from 'next-intl/server'
import type { ReactNode } from 'react'
import { DEMO } from './demo'
import { DocumentsBody, FundsBody, RiskBody, ScreeningBody, TreeBody } from './panels'
import { bind, DrawnCheck, FileCard, Graphic, vars, type GraphicProps } from './parts'
import type { GraphicName } from './timelines'

export type BuyerFileProps = GraphicProps & {
  /** Show the window where each check is pictured. Default true. */
  window?: boolean
  /** Include the officer's decision card and the "Decision recorded" toast. They are gone again in the finished state. */
  decision?: boolean
  /** Which timeline drives it. Default `buyerFile`; `decide` plays only the officer's moment. */
  /** Overrides the accessible name, for a use that does not end cleared. */
  label?: string
  timeline?: Extract<GraphicName, 'buyerFile' | 'decide' | 'checks'>
}

export async function BuyerFile({ window: showWindow = true, decision = false, timeline = 'buyerFile', label, className, ...graphic }: BuyerFileProps) {
  const t = await getTranslations('marketing')
  const checks = [
    { label: t('graphics.buyerFile.identity'), result: t('graphics.buyerFile.identityDone') },
    { label: t('graphics.buyerFile.owners'), result: t('graphics.buyerFile.ownersDone') },
    { label: t('graphics.buyerFile.funds'), result: t('graphics.buyerFile.fundsDone') },
    { label: t('graphics.buyerFile.screening'), result: t('graphics.buyerFile.screeningDone') },
  ]
  const windows: { caption: string; body: ReactNode }[] = [
    { caption: t('graphics.documents.caption'), body: <DocumentsBody t={t} /> },
    { caption: t('graphics.tree.caption'), body: <TreeBody /> },
    { caption: t('graphics.funds.caption'), body: <FundsBody t={t} /> },
    { caption: t('graphics.screening.caption'), body: <ScreeningBody t={t} /> },
    { caption: t('graphics.risk.caption'), body: <RiskBody t={t} /> },
  ]
  return (
    <Graphic name={timeline} label={label ?? t('graphics.buyerFile.alt', { name: DEMO.buyer })} className={cx('mk-file', className)} {...graphic}>
      <FileCard tab={t('graphics.buyerFile.tab')} sector="lagoon" className="mk-file-card" faceClassName="p-5 sm:p-7">
        <div className="flex min-h-12 items-start justify-between gap-4">
          <div className="min-w-0">
            <h3 className="text-card text-ink">{DEMO.buyer}</h3>
            <p className="mt-0.5 text-label font-normal text-ink-2">{DEMO.property}</p>
          </div>
          <div className="mk-pillbox">
            <span className="mk-gone" style={bind('clr')}>
              <StatusPill status="progress" label={t('graphics.buyerFile.inProgress')} className="mk-spinner" />
            </span>
            <span className="mk-pill-in" style={bind('clr')}>
              <StatusPill status="cleared" label={t('graphics.buyerFile.cleared')} />
            </span>
          </div>
        </div>

        <div className="mt-4 flex items-center gap-4 sm:mt-5 sm:gap-6">
          <div className="mk-ring">
            <svg viewBox="0 0 100 100" aria-hidden>
              <circle cx="50" cy="50" r="44" className="mk-ring-track" />
              {checks.map((check, index) => (
                <circle key={check.label} cx="50" cy="50" r="44" pathLength={400} className="mk-ring-seg" style={bind(`g${index}`, { strokeDashoffset: String(-(index * 100 + 6)) })} />
              ))}
            </svg>
            <div className="mk-ring-count mk-gone" style={bind('done')}>
              <span className="mk-ring-digits">
                {[0, 1, 2, 3, 4].map((digit) => (
                  <b key={digit} style={vars({ opacity: `var(--r${digit}, ${digit === 4 ? 1 : 0})` })}>
                    {digit}
                  </b>
                ))}
              </span>
              <small>{t('graphics.buyerFile.ofFour')}</small>
            </div>
            <span className="mk-ring-check mk-fade" style={bind('done')}>
              <span style={bind('rc')} className="inline-flex text-cobalt-600">
                <DrawnCheck size={28} strokeWidth={2.4} />
              </span>
            </span>
          </div>
          <ul className="grid flex-1 gap-0.5 sm:gap-1">
            {checks.map((check, index) => (
              <li key={check.label} className="mk-check flex items-center gap-2.5 text-label text-ink" style={vars({ '--a': `var(--a${index}, 1)`, '--k': `var(--k${index}, 1)` })}>
                <span className="relative inline-flex size-[18px] shrink-0">
                  <i className="mk-check-hollow" />
                  <span className="absolute inset-0 text-cobalt-600" style={bind(`k${index}`)}>
                    <DrawnCheck />
                  </span>
                </span>
                {check.label}
                <em className="mk-slide ms-auto text-caption font-normal text-ink-2 not-italic" style={bind(`k${index}`)}>
                  {check.result}
                </em>
              </li>
            ))}
          </ul>
        </div>

        {showWindow ? (
          <div className="mk-window">
            {windows.map((pane, index) => (
              <div key={pane.caption} className="mk-pane" style={vars({ '--w': `var(--w${index}, ${index === 4 ? 1 : 0})`, '--wi': `var(--wi${index}, 1)` })}>
                <p className="text-caption text-ink-2">{pane.caption}</p>
                <div className="relative mt-2.5">{pane.body}</div>
              </div>
            ))}
          </div>
        ) : null}

        {decision ? (
          <div className="mk-decision">
            <h4 className="text-card text-ink">{t('graphics.decision.title', { name: DEMO.buyer })}</h4>
            <p className="mt-2 text-label font-normal text-ink-2">{t('graphics.decision.body')}</p>
            <div className="mt-4 flex gap-2.5">
              <span className="mk-press relative inline-flex">
                <Button asChild>
                  <span>{t('graphics.decision.record')}</span>
                </Button>
                <i className="mk-halo" />
              </span>
              <Button asChild variant="secondary">
                <span>{t('graphics.decision.ask')}</span>
              </Button>
            </div>
          </div>
        ) : null}
      </FileCard>
      {decision ? (
        <div className="mk-toast">
          <CircleCheck size={20} strokeWidth={1.75} className="text-cleared-500" />
          {t('graphics.decision.toast')}
        </div>
      ) : null}
    </Graphic>
  )
}
