import { Button } from '@identlayer/ui'
import { Info } from 'lucide-react'
import NextLink from 'next/link'
import type { LinksWaitForOfficer } from '@/server/usecases'
import type { WorkspaceT } from './parts'

/**
 * Question 265 (doors pass, 11 December 2026): before a link is sent, the
 * person sending it reads why a buyer or seller would be stuck at the
 * checks while no compliance officer is named. Neutral words, nothing about
 * any review. The owner gets the way to name one (/onboarding/officer);
 * anyone else is asked to ask the owner. Sending stays open: whether links
 * wait for an officer is the owner's question.
 */
export function OfficerNeededNote({ t, state }: { t: WorkspaceT; state: LinksWaitForOfficer }) {
  if (!state.waiting) return null
  return (
    <div className="flex max-w-reading flex-col gap-3 rounded-evidence border border-line bg-canvas p-4" data-testid="links-wait-for-officer" role="note">
      <p className="flex items-start gap-2 text-label text-ink">
        <Info aria-hidden size={20} strokeWidth={1.75} className="mt-0.5 shrink-0" />
        <span>{t(state.youName ? 'link.noOfficer.titleOwner' : 'link.noOfficer.titleOther')}</span>
      </p>
      <p className="text-body text-ink-2">
        {t('link.noOfficer.body')}
        {state.youName ? null : ` ${t('link.noOfficer.askOwner')}`}
      </p>
      {state.youName ? (
        <Button asChild variant="secondary" size="sm" className="self-start">
          <NextLink href="/onboarding/officer">{t('link.noOfficer.nameOne')}</NextLink>
        </Button>
      ) : null}
    </div>
  )
}
