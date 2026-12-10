import { ICON_SIZE } from '@identlayer/ui'
import { CircleHelp, Equal, EqualApproximately, EqualNot, type LucideIcon } from 'lucide-react'
import type { ComparedOutcome } from '@/server/usecases'
import { Tag } from './parts'

/**
 * How one field of a possible match compares (name, date of birth,
 * nationality) on the console's match review. This is a comparison, not a
 * status: "Same" is not a call against the party and "Different" does not
 * clear anyone; only the named officer's call does (brief 2). So the field
 * rows use their own neutral marks on the plain tag, and never the status
 * icons brief 6.3 keeps for Cleared (check-circle), On hold (pause-circle),
 * Declined (x-circle) or In progress (loader), nor their tints (icons pass,
 * 10 December 2026). Before it, "Same" drew check-circle on the declined tint
 * and "Different" x-circle on the cleared tint.
 */
export const FIELD_OUTCOME: Record<ComparedOutcome, { icon: LucideIcon; tone: 'plain' }> = {
  match: { icon: Equal, tone: 'plain' },
  close: { icon: EqualApproximately, tone: 'plain' },
  mismatch: { icon: EqualNot, tone: 'plain' },
  not_compared: { icon: CircleHelp, tone: 'plain' },
}

/** One field's outcome as icon plus words on the plain tag. */
export function FieldOutcomeTag({ outcome, label, className }: { outcome: ComparedOutcome; label: string; className?: string }) {
  const { icon: Icon, tone } = FIELD_OUTCOME[outcome]
  return (
    <Tag tone={tone} {...(className ? { className } : {})} icon={<Icon aria-hidden size={ICON_SIZE.inline} strokeWidth={1.75} className="shrink-0" />}>
      {label}
    </Tag>
  )
}
