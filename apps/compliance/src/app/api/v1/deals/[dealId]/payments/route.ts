import { serveOperation, methodNotAllowed } from '@/server/api/serve'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/** POST /api/v1/deals/{dealId}/payments: record a payment. The answer is the payment, whatever it sets off in compliance. */
export const POST = (request: Request, { params }: { params: Promise<{ dealId: string }> }) => serveOperation(request, 'recordPayment', params)

/** Any other method: the same error shape as everything else. */
export { methodNotAllowed as GET, methodNotAllowed as PUT, methodNotAllowed as PATCH, methodNotAllowed as DELETE }
