import { getSumsubWebhookDeps } from '@/server/context'
import { handleSumsubWebhook } from '@/server/webhooks/sumsub'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const MAX_BODY_BYTES = 1024 * 1024

/**
 * Sumsub webhooks. The body is read as text exactly as received, because the
 * signature is over the raw bytes. Everything else is in
 * src/server/webhooks/sumsub.ts.
 */
export async function POST(request: Request): Promise<Response> {
  /* A webhook is a small JSON document. Anything larger is not one, and is refused before it is read. */
  if (Number(request.headers.get('content-length') ?? '0') > MAX_BODY_BYTES) return Response.json({ received: false, outcome: 'rejected' }, { status: 400 })
  const rawBody = await request.text()
  if (rawBody.length > MAX_BODY_BYTES) return Response.json({ received: false, outcome: 'rejected' }, { status: 400 })
  const answer = await handleSumsubWebhook({ rawBody, headers: request.headers }, await getSumsubWebhookDeps())
  return Response.json(answer.body, { status: answer.status })
}
