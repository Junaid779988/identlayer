import { serveOperation, methodNotAllowed } from '@/server/api/serve'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/** DELETE /api/v1/webhook-endpoints/{endpointId}: turn the endpoint off. The record stays. */
export const DELETE = (request: Request, { params }: { params: Promise<{ endpointId: string }> }) => serveOperation(request, 'disableWebhookEndpoint', params)

/** Any other method: the same error shape as everything else. */
export { methodNotAllowed as GET, methodNotAllowed as POST, methodNotAllowed as PUT, methodNotAllowed as PATCH }
