/**
 * The walkthrough door (writer pass, 11 December 2026; brief 16: "rate
 * limits on public links"). "Request a walkthrough" (/contact) and "Tell me
 * when it is ready" (/coming-next) count one try each at one door before
 * anything else, with one count for both forms, since both send to the same
 * inbox. Over the limit the answer is `limited` whatever was sent: it does
 * not say whether the hidden field was filled, the fields were right or an
 * inbox is configured, and nothing is sent.
 */
import { createSlidingWindowRateLimiter } from '@identlayer/core'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { EmailMessage } from '@/server/gateways/types'

const now = new Date()
const sent: EmailMessage[] = []
const state = { to: 'walkthrough-requests@identlayer.invalid' as string | null, limiter: createSlidingWindowRateLimiter({ limit: 2, windowMs: 60_000, now: () => now.getTime() }) }

vi.mock('next-intl/server', () => ({ getTranslations: async () => (key: string) => key }))
vi.mock('@/server/context', () => ({
  getWalkthroughDeps: async () => ({
    email: { send: async (message: EmailMessage) => (sent.push(message), { id: `m${sent.length}` }) },
    to: state.to,
    now,
    door: { rateLimiter: state.limiter, clientKey: 'demo-address' },
  }),
}))

import { tellMeWhenReady } from './coming-next/actions'
import { requestWalkthrough } from './contact/actions'

function walkthroughForm(fields: Record<string, string>): FormData {
  const form = new FormData()
  for (const [key, value] of Object.entries(fields)) form.set(key, value)
  return form
}
const good = { name: 'Demo Person', email: 'demo.person@example.test', organisation: 'Demo Estates', licence: 'not_sure', deals: '', topics: '' }

beforeEach(() => {
  sent.length = 0
  state.to = 'walkthrough-requests@identlayer.invalid'
  state.limiter = createSlidingWindowRateLimiter({ limit: 2, windowMs: 60_000, now: () => now.getTime() })
})

describe('the walkthrough door', () => {
  it('sends within the limit, then answers limited and sends nothing, counting both forms together', async () => {
    expect(await requestWalkthrough({ status: 'idle' }, walkthroughForm(good))).toEqual({ status: 'sent' })
    expect(await tellMeWhenReady({ status: 'idle' }, walkthroughForm({ email: 'demo.person@example.test', sector: 'dpms' }))).toEqual({ status: 'sent', email: 'demo.person@example.test' })
    const before = sent.length
    expect(await requestWalkthrough({ status: 'idle' }, walkthroughForm(good))).toMatchObject({ status: 'limited' })
    expect(await tellMeWhenReady({ status: 'idle' }, walkthroughForm({ email: 'demo.person@example.test', sector: 'dpms' }))).toEqual({ status: 'limited', email: 'demo.person@example.test' })
    expect(sent.length).toBe(before)
  })

  it('a limited request reveals nothing: the same answer for a filled hidden field, bad fields and no inbox', async () => {
    await requestWalkthrough({ status: 'idle' }, walkthroughForm(good))
    await requestWalkthrough({ status: 'idle' }, walkthroughForm(good))
    sent.length = 0
    const answers = [
      await requestWalkthrough({ status: 'idle' }, walkthroughForm({ ...good, website: 'demo-script' })),
      await requestWalkthrough({ status: 'idle' }, walkthroughForm({ ...good, email: 'not an address' })),
    ]
    state.to = null
    answers.push(await requestWalkthrough({ status: 'idle' }, walkthroughForm(good)))
    expect(answers.map((answer) => answer.status)).toEqual(['limited', 'limited', 'limited'])
    expect(answers.every((answer) => !('problems' in answer))).toBe(true)
    expect(sent).toEqual([])
  })
})
