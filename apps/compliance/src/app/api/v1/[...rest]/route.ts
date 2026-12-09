import { apiNotFound } from '@/server/api/serve'

export const dynamic = 'force-dynamic'

/** Any other address under /api/v1: the same error shape as everything else. */
const notFound = (): Response => apiNotFound('not_found')
export { notFound as GET, notFound as POST, notFound as PUT, notFound as PATCH, notFound as DELETE }
