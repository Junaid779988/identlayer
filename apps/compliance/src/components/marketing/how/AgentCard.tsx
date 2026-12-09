/**
 * The agent's view of a new deal, for "How it works" step 1: the property,
 * the buyer, where the link goes, and "Send buyer link". After the press the
 * button gives way to "Link sent". Nothing here says anything about checks,
 * risk, decisions or reports: it is what an agent sees.
 *
 * Reads `--hpress` and `--hsent` (graphics/timelines-pages.ts, `howAt`), and
 * falls back to the finished state: the link sent.
 */
import { Button, cx } from '@identlayer/ui'
import { CircleCheck } from 'lucide-react'
import { getTranslations } from 'next-intl/server'
import { DEMO } from '../graphics/demo'
import { Aed, FileCard } from '../graphics/parts'

export async function AgentCard({ className }: { className?: string }) {
  const t = await getTranslations('marketing')
  return (
    <div role="img" aria-label={t('how.agentCard.alt', { property: DEMO.property })} className={cx('mk-agent', className)}>
      <div aria-hidden>
        <FileCard tab={t('how.agentCard.tab')} sector="lagoon" faceClassName="p-5 sm:p-6">
          <h3 className="text-body font-semibold text-ink">{DEMO.property}</h3>
          <p className="mt-0.5 text-caption text-ink-2">
            {t('graphics.deal.kind')}, <Aed amount={DEMO.price} />
          </p>
          <dl className="mt-5 grid gap-3 border-t border-line pt-4 text-label">
            <div className="flex justify-between gap-4">
              <dt className="font-normal text-ink-2">{t('graphics.deal.buyer')}</dt>
              <dd>{DEMO.buyer}</dd>
            </div>
            <div className="grid gap-0.5">
              <dt className="text-caption font-normal text-ink-2">{t('how.agentCard.buyerEmail')}</dt>
              <dd className="truncate font-mono text-caption font-normal">{t('how.agentCard.email')}</dd>
            </div>
          </dl>
          <div className="mk-agent-act mt-5">
            <span className="mk-agent-send">
              <Button asChild fullWidth>
                <span>{t('how.agentCard.send')}</span>
              </Button>
            </span>
            <span className="mk-agent-sent">
              <CircleCheck size={18} strokeWidth={1.75} />
              {t('how.agentCard.sent')}
            </span>
          </div>
          <p className="mk-agent-note mt-3 text-caption font-normal text-ink-2">{t('how.agentCard.sentNote')}</p>
        </FileCard>
      </div>
    </div>
  )
}
