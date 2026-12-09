/**
 * Save a new version of a policy. It runs the same gate as every action
 * (runAction on the console surface); the use-case checks who is asking, the
 * file's type from its first bytes, and its size. The form is read in
 * src/server/policy-form.ts, shared with the desk's client console.
 */
import { runAction } from '@/server/action'
import { policyVersionFromForm, refusePolicyPost } from '@/server/policy-form'
import { savePolicyVersion } from '@/server/usecases'

export async function POST(request: Request, { params }: { params: Promise<{ topic: string }> }): Promise<Response> {
  const refused = refusePolicyPost(request)
  if (refused !== null) return refused
  const { topic } = await params
  /* The gate runs first (inside runAction): nobody outside compliance gets the body read. */
  const result = await runAction({ surface: 'console', revalidate: ['/console/policies', `/console/policies/${topic}`] }, async (ctx) => savePolicyVersion(ctx, await policyVersionFromForm(request, topic)))
  return Response.json(result)
}
