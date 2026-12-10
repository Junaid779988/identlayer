/** Email: Resend in production, a readable outbox in local mode. */
import fs from 'node:fs'
import path from 'node:path'
import { Resend } from 'resend'
import { NotConfiguredError, type EmailGateway, type EmailMessage, type OutboxEmailGateway, type StoredEmail } from './types'

/** Uses the official Resend SDK and nothing else. `RESEND_API_KEY` and `EMAIL_FROM` come from the environment. */
export function createResendEmailGateway(env: NodeJS.ProcessEnv = process.env): EmailGateway {
  let client: Resend | undefined
  return {
    async send(message: EmailMessage) {
      const apiKey = env['RESEND_API_KEY']
      const from = env['EMAIL_FROM']
      if (!apiKey || !from) throw new NotConfiguredError('Email (RESEND_API_KEY and EMAIL_FROM)')
      client ??= new Resend(apiKey)
      const { data, error } = await client.emails.send({
        from,
        to: message.to,
        subject: message.subject,
        text: message.text,
        ...(message.html !== undefined ? { html: message.html } : {}),
        tags: [{ name: 'kind', value: message.tag }],
        /* An inline image: Attachment.contentId in the installed SDK's types (resend 6.43.0), referenced as `cid:` in the HTML. */
        ...(message.inline !== undefined && message.inline.length > 0
          ? { attachments: message.inline.map((image) => ({ content: image.content, filename: image.filename, contentType: image.contentType, contentId: image.contentId })) }
          : {}),
      }, message.idempotencyKey !== undefined ? { idempotencyKey: message.idempotencyKey } : undefined)
      /* The error name only: Resend's message can quote the recipient. */
      if (error !== null || data === null) throw new Error(`Email was not sent (${error?.name ?? 'unknown'})`)
      return { id: data.id }
    },
  }
}

/**
 * Stores messages and sends nothing. With a file it survives restarts, so the
 * /dev/outbox page can show what a real send would have carried.
 */
export function createOutboxEmailGateway(options: { file?: string; now?: () => Date } = {}): OutboxEmailGateway {
  const memory: StoredEmail[] = []
  const now = options.now ?? (() => new Date())
  const read = (): StoredEmail[] => {
    if (options.file === undefined) return memory
    try {
      return JSON.parse(fs.readFileSync(/*turbopackIgnore: true*/ options.file, 'utf8')) as StoredEmail[]
    } catch {
      return []
    }
  }
  return {
    async send(message) {
      const all = read()
      /* The same idempotency key is one email, as the provider treats it. */
      const same = message.idempotencyKey === undefined ? undefined : all.find((row) => row.idempotencyKey === message.idempotencyKey)
      if (same !== undefined) return { id: same.id }
      const stored: StoredEmail = { ...message, id: `outbox-${all.length + 1}`, sentAt: message.sentAt ?? now().toISOString() }
      if (options.file === undefined) memory.push(stored)
      else {
        fs.mkdirSync(path.dirname(options.file), { recursive: true })
        fs.writeFileSync(options.file, JSON.stringify([...all, stored], null, 2), 'utf8')
      }
      return { id: stored.id }
    },
    async list() {
      return [...read()]
    },
  }
}
