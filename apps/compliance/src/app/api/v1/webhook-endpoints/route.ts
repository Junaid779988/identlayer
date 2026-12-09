import { serveOperation, methodNotAllowed } from '@/server/api/serve'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/** GET /api/v1/webhook-endpoints: the endpoints, newest first. Secrets are never listed. */
export const GET = (request: Request) => serveOperation(request, 'listWebhookEndpoints')
/** POST /api/v1/webhook-endpoints: register an endpoint. The signing secret is in this answer once. */
export const POST = (request: Request) => serveOperation(request, 'createWebhookEndpoint')

/** Any other method: the same error shape as everything else. */
export { methodNotAllowed as PUT, methodNotAllowed as PATCH, methodNotAllowed as DELETE }
