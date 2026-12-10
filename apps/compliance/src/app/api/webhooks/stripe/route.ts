import { getStripeWebhookDeps } from '@/server/billing-deps'
import { handleStripeWebhook } from '@/server/webhooks/stripe'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const MAX_BODY_BYTES = 1024 * 1024

/**
 * Stripe webhooks. The body is read as text exactly as received, because the
 * signature (the `Stripe-Signature` header) is over the raw body. Everything
 * else is in src/server/webhooks/stripe.ts.
 */
export async function POST(request: Request): Promise<Response> {
  /* A webhook is a small JSON document. Anything larger is not one, and is refused before it is read. */
  if (Number(request.headers.get('content-length') ?? '0') > MAX_BODY_BYTES) return Response.json({ received: false, outcome: 'rejected' }, { status: 400 })
  const rawBody = await request.text()
  if (rawBody.length > MAX_BODY_BYTES) return Response.json({ received: false, outcome: 'rejected' }, { status: 400 })
  const answer = await handleStripeWebhook({ rawBody, signature: request.headers.get('stripe-signature') }, getStripeWebhookDeps())
  return Response.json(answer.body, { status: answer.status })
}
