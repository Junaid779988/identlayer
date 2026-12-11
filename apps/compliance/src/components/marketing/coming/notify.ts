/**
 * "Tell me when it is ready" on /coming-next: one field, the email address,
 * and the kind of business from the section it was sent from. Pure, so the
 * browser and the server run the same check.
 */
import { COMING_NEXT, type ComingNextKey } from '@/config/availability'

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const MAX = 254

export type NotifyState = { status: 'idle' } | { status: 'sent'; email: string } | { status: 'invalid' | 'closed' | 'failed' | 'limited'; email: string }

export function checkNotify(input: { email: unknown; sector: unknown }): { ok: true; email: string; sector: ComingNextKey } | { ok: false } {
  const email = typeof input.email === 'string' ? input.email.trim().toLowerCase() : ''
  const sector = COMING_NEXT.find((entry) => entry.key === input.sector)
  if (!sector || email === '' || email.length > MAX || !EMAIL.test(email)) return { ok: false }
  return { ok: true, email, sector: sector.key }
}
