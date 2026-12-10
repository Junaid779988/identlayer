import { RowCard, StatusPill } from '@identlayer/ui'
import type { Status } from '@identlayer/ui'
import { OfficerForm, type FormErrorWords, type FormValues } from '@/components/console/OfficerForm'
import type { ActionResult } from '@/server/action-result'
import type { TeamInvitation } from '@/server/system-account'

/** Each invitation state as a status icon plus its label (never colour alone). */
const STATE_STATUS: Record<TeamInvitation['state'], Status> = { pending: 'progress', accepted: 'cleared', withdrawn: 'declined', expired: 'hold' }

export interface InvitationListWords {
  title: string
  /** "{role}, sent {date}" already filled in for each row. */
  line: (invitation: TeamInvitation) => string
  /** "Works until {date}" or "Closed on {date}". */
  when: (invitation: TeamInvitation) => string
  state: Record<TeamInvitation['state'], string>
  withdraw: string
  withdrawing: string
  withdrawn: string
  errors: FormErrorWords
}

/**
 * The invitations an organisation sent, newest first, for its owners and
 * admins. A waiting invitation can be withdrawn; it then holds no seat and its
 * link stops working. No invited address is kept in the clear, so a row names
 * the role and the dates only (docs/OPEN_QUESTIONS.md 160).
 */
export function InvitationList({ invitations, withdraw, words }: { invitations: readonly TeamInvitation[]; withdraw: (invitationId: string) => (values: FormValues) => Promise<ActionResult<unknown>>; words: InvitationListWords }) {
  if (invitations.length === 0) return null
  return (
    <div className="flex flex-col gap-3">
      <h3 className="text-body font-medium text-ink">{words.title}</h3>
      <ul className="flex flex-col gap-3" data-testid="invitations">
        {invitations.map((invitation) => (
          <li key={invitation.id}>
            <RowCard className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between" data-testid="invitation" data-state={invitation.state}>
              <div className="flex flex-col gap-1">
                <span className="text-body font-medium text-ink">{words.line(invitation)}</span>
                <span className="text-label font-normal text-ink-2">{words.when(invitation)}</span>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <StatusPill status={STATE_STATUS[invitation.state]} label={words.state[invitation.state]} size="sm" />
                {invitation.state === 'pending' ? (
                  <OfficerForm
                    testId={`withdraw-invitation-${invitation.id}`}
                    action={withdraw(invitation.id)}
                    fields={[]}
                    submit={words.withdraw}
                    submitting={words.withdrawing}
                    done={words.withdrawn}
                    errors={words.errors}
                    buttonVariant="secondary"
                  />
                ) : null}
              </div>
            </RowCard>
          </li>
        ))}
      </ul>
    </div>
  )
}
