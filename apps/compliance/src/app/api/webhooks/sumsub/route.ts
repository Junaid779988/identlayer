import { getSumsubWebhookDeps } from '@/server/context'
import { handleSumsubWebhook } from '@/server/webhooks/sumsub'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/**
 * Sumsub webhooks. The body is read as text exactly as received, because the
 * signature is over the raw bytes. Everything else is in
 * src/server/webhooks/sumsub.ts.
 */
export async function POST(request: Request): Promise<Response> {
  const rawBody = await request.text()
  const answer = await handleSumsubWebhook({ rawBody, headers: request.headers }, await getSumsubWebhookDeps())
  return Response.json(answer.body, { status: answer.status })
}
