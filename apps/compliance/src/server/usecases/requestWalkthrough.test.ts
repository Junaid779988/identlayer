import { describe, expect, it } from 'vitest'
import type { EmailMessage } from '../gateways/types'
import { requestWalkthrough } from './requestWalkthrough'
import { UseCaseError } from './_ctx'

const now = new Date('2026-12-09T10:00:00Z')
function outbox() {
  const sent: EmailMessage[] = []
  return { sent, email: { send: async (message: EmailMessage) => (sent.push(message), { id: `m${sent.length}` }) } }
}

describe('requestWalkthrough', () => {
  it('sends one plain-text email, tagged and stamped with the request time', async () => {
    const box = outbox()
    await expect(requestWalkthrough({ email: box.email, to: 'inbox@identlayer.invalid', now }, { subject: 'Walkthrough for Demo Estates', text: 'Name: Demo Person' })).resolves.toEqual({ sent: true })
    expect(box.sent).toEqual([{ to: 'inbox@identlayer.invalid', subject: 'Walkthrough for Demo Estates', text: 'Name: Demo Person', tag: 'walkthrough_request', sentAt: now.toISOString() }])
  })

  it('refuses with not_configured and sends nothing when there is no inbox', async () => {
    const box = outbox()
    await expect(requestWalkthrough({ email: box.email, to: null, now }, { subject: 'S', text: 'T' })).rejects.toMatchObject({ code: 'not_configured' })
    expect(box.sent).toEqual([])
  })

  it('refuses an empty subject or body', async () => {
    const box = outbox()
    const error = await requestWalkthrough({ email: box.email, to: 'a@b.invalid', now }, { subject: ' ', text: '' }).catch((e: unknown) => e)
    expect(error).toBeInstanceOf(UseCaseError)
    expect((error as UseCaseError).code).toBe('invalid_input')
    expect(box.sent).toEqual([])
  })
})
