import { CircleSlash } from 'lucide-react'
import { getTranslations } from 'next-intl/server'

/**
 * Said plainly at the top of the console while no officer approval is
 * accepted: the organisation can work, but no decision can be recorded.
 * Nothing shows once the approval is accepted.
 */
export async function OfficerApprovalNotice({ status }: { status: 'none' | 'submitted' | 'returned' | 'approved' | null }) {
  if (status === null || status === 'approved') return null
  const t = await getTranslations('onboarding')
  return (
    <div role="status" className="flex items-start gap-3 rounded-index border border-hold-500 bg-hold-50 p-7" data-testid="officer-approval-notice">
      <CircleSlash aria-hidden size={20} strokeWidth={1.75} className="mt-1 shrink-0 text-hold-700" />
      <div className="flex flex-col gap-1">
        <p className="text-label text-ink">{t('consoleNotice.title')}</p>
        <p className="text-body text-ink-2">{t(`consoleNotice.${status}`)}</p>
      </div>
    </div>
  )
}
