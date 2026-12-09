/**
 * Save a new version of one of the client's policies, from the client
 * console. The client is the one in the session; runAction builds its
 * context on the desk surface, and the desk use-case checks that the officer
 * is the client's named officer or approved deputy before the console's own
 * use-case runs, then logs the work on the desk's record. The form is read
 * only after both (src/server/policy-form.ts): the use-case calls the reader.
 */
import { runAction } from '@/server/action'
import { deskClientInSession } from '@/server/desk-session'
import { policyVersionFromForm, refusePolicyPost } from '@/server/policy-form'
import { deskSavePolicyVersion } from '@/server/usecases'

export async function POST(request: Request, { params }: { params: Promise<{ topic: string }> }): Promise<Response> {
  const refused = refusePolicyPost(request)
  if (refused !== null) return refused
  const { topic } = await params
  const session = await deskClientInSession()
  if (session.orgId === undefined) return Response.json({ ok: false, code: 'not_found', message: 'No client is open', details: [] }, { status: 404 })
  const result = await runAction({ surface: 'desk', orgId: session.orgId, revalidate: ['/desk/console/policies', `/desk/console/policies/${topic}`] }, async (ctx) =>
    deskSavePolicyVersion(ctx, () => policyVersionFromForm(request, topic)),
  )
  return Response.json(result)
}
