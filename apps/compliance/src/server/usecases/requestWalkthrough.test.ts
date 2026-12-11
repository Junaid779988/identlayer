import { createSlidingWindowRateLimiter } from '@identlayer/core'
import { describe, expect, it } from 'vitest'
import type { EmailMessage } from '../gateways/types'
import { requestWalkthrough, walkthroughDoor, type RequestWalkthroughDeps, type WalkthroughPass } from './requestWalkthrough'
import { UseCaseError } from './_ctx'

const now = new Date('2026-12-09T10:00:00Z')
const door = (limit = 50, everyone = 500, clientKey = 'demo-address') => ({
  rateLimiter: createSlidingWindowRateLimiter({ limit, windowMs: 60_000, now: () => now.getTime() }),
  globalRateLimiter: createSlidingWindowRateLimiter({ limit: everyone, windowMs: 60_000, now: () => now.getTime() }),
  clientKey,
})
/** A try counted at a fresh door, as the forms count it first. */
async function send(deps: Omit<RequestWalkthroughDeps, 'door'>, input: { subject: string; text: string }) {
  const full = { ...deps, door: door() }
  const pass = await walkthroughDoor(full)
  if (pass === null) throw new Error('limited')
  return requestWalkthrough(full, pass, input)
}
function outbox() {
  const sent: EmailMessage[] = []
  return { sent, email: { send: async (message: EmailMessage) => (sent.push(message), { id: `m${sent.length}` }) } }
}

describe('requestWalkthrough', () => {
  it('sends one plain-text email, tagged and stamped with the request time', async () => {
    const box = outbox()
    await expect(send({ email: box.email, to: 'inbox@identlayer.invalid', now }, { subject: 'Walkthrough for Demo Estates', text: 'Name: Demo Person' })).resolves.toEqual({ sent: true })
    expect(box.sent).toEqual([{ to: 'inbox@identlayer.invalid', subject: 'Walkthrough for Demo Estates', text: 'Name: Demo Person', html: expect.stringMatching(/^<!DOCTYPE html>/), tag: 'walkthrough_request', sentAt: now.toISOString() }])
  })

  it('adds an HTML part on the brand template, escaped, keeping words such as "reporting" the person typed', async () => {
    const box = outbox()
    await send({ email: box.email, to: 'inbox@identlayer.invalid', now }, { subject: 'Walkthrough for Demo <Estates>', text: 'A request for a walkthrough.\n\nName: Demo Person\nTopics: reporting & <b>holds</b>' })
    const html = (box.sent[0] as { html?: string }).html ?? ''
    expect(html).toContain('#15203a')
    expect(html).toContain('Walkthrough for Demo &lt;Estates&gt;')
    expect(html).toContain('Topics: reporting &amp; &lt;b&gt;holds&lt;/b&gt;')
    expect(html).not.toContain('<b>holds')
  })

  it('refuses with not_configured and sends nothing when there is no inbox', async () => {
    const box = outbox()
    await expect(send({ email: box.email, to: null, now }, { subject: 'S', text: 'T' })).rejects.toMatchObject({ code: 'not_configured' })
    expect(box.sent).toEqual([])
  })

  it('refuses an empty subject or body', async () => {
    const box = outbox()
    const error = await send({ email: box.email, to: 'a@b.invalid', now }, { subject: ' ', text: '' }).catch((e: unknown) => e)
    expect(error).toBeInstanceOf(UseCaseError)
    expect((error as UseCaseError).code).toBe('invalid_input')
    expect(box.sent).toEqual([])
  })

  it('sends nothing without a pass counted at the door, and each pass sends once', async () => {
    const box = outbox()
    const deps = { email: box.email, to: 'inbox@identlayer.invalid', now, door: door() }
    const forged = { counted: true } as WalkthroughPass
    await expect(requestWalkthrough(deps, forged, { subject: 'S', text: 'T' })).rejects.toMatchObject({ code: 'not_permitted' })
    const pass = await walkthroughDoor(deps)
    if (pass === null) throw new Error('limited')
    await requestWalkthrough(deps, pass, { subject: 'S', text: 'T' })
    await expect(requestWalkthrough(deps, pass, { subject: 'S', text: 'T' })).rejects.toMatchObject({ code: 'not_permitted' })
    expect(box.sent).toHaveLength(1)
  })

  it('holds the limit per address and for everyone together, whatever the address header says (brief 16)', async () => {
    const own = door(3, 500)
    const tries = []
    for (let n = 0; n < 5; n += 1) tries.push((await walkthroughDoor({ door: own })) !== null)
    expect(tries).toEqual([true, true, true, false, false])
    /* Another address has its own count. */
    expect(await walkthroughDoor({ door: { ...own, clientKey: 'demo-other-address' } })).not.toBeNull()
    /* A made-up address on every try still meets the limit for everyone. */
    const everyone = door(50, 4)
    const made = []
    for (let n = 0; n < 6; n += 1) made.push((await walkthroughDoor({ door: { ...everyone, clientKey: `demo-made-up-${n}` } })) !== null)
    expect(made).toEqual([true, true, true, true, false, false])
  })
})
