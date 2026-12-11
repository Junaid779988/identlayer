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
/**
 * Leftovers pass (11 December 2026): the dealer sale page and the desk's
 * client console show it too, where they send links. `who` names the people a
 * link goes to in the sector's words (a buyer or seller on a deal, a customer
 * on a sale, anyone on the desk, which sends for every sector). `client` is
 * the desk's reading: the organisation is the desk's client, so the desk
 * officer is asked to tell the client's owner, not "your owner".
 */
export type OfficerNoteWho = 'deal' | 'sale' | 'any'

export function OfficerNeededNote({ t, state, who = 'deal', client = false }: { t: WorkspaceT; state: LinksWaitForOfficer; who?: OfficerNoteWho; client?: boolean }) {
  if (!state.waiting) return null
  /* An officer is named and their approval waits for the platform's check: nobody to name, nothing to ask the owner (officers pass). */
  const naming = state.youName && !state.awaitingCheck && !client
  const title = state.awaitingCheck
    ? client ? 'link.noOfficer.titleCheckClient' : 'link.noOfficer.titleCheck'
    : client ? 'link.noOfficer.titleClient' : state.youName ? 'link.noOfficer.titleOwner' : 'link.noOfficer.titleOther'
  const body = state.awaitingCheck
    ? who === 'sale' ? 'link.noOfficer.bodyCheckSale' : who === 'any' ? 'link.noOfficer.bodyCheckAny' : 'link.noOfficer.bodyCheck'
    : who === 'sale' ? 'link.noOfficer.bodySale' : who === 'any' ? 'link.noOfficer.bodyAny' : 'link.noOfficer.body'
  const ask = state.awaitingCheck ? null : client ? 'link.noOfficer.askClientOwner' : state.youName ? null : 'link.noOfficer.askOwner'
  return (
    <div className="flex max-w-reading flex-col gap-3 rounded-evidence border border-line bg-canvas p-4" data-testid="links-wait-for-officer" data-who={who} data-client={client ? 'yes' : 'no'} role="note">
      <p className="flex items-start gap-2 text-label text-ink">
        <Info aria-hidden size={20} strokeWidth={1.75} className="mt-0.5 shrink-0" />
        <span>{t(title)}</span>
      </p>
      <p className="text-body text-ink-2">
        {t(body)}
        {ask === null ? null : ` ${t(ask)}`}
      </p>
      {naming ? (
        <Button asChild variant="secondary" size="sm" className="self-start">
          <NextLink href="/onboarding/officer">{t('link.noOfficer.nameOne')}</NextLink>
        </Button>
      ) : null}
    </div>
  )
}
