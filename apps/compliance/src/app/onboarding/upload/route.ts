/**
 * The officer approval upload. A route handler, not a server action, because
 * a server action's body stops at 1 MB and the approval letter may be up to
 * 10 MB (the same limit as party documents). It runs the same gate as every
 * action (runAction on the workspace surface) and the use-case checks that
 * the person is the owner, the file's type from its first bytes, and its size.
 */
import { runAction } from '@/server/action'
import { submitOfficerApproval } from '@/server/usecases'

const text = (value: FormDataEntryValue | null): string => (typeof value === 'string' ? value.trim() : '')

export async function POST(request: Request): Promise<Response> {
  /* Same origin only. The session cookie is SameSite=Lax as well, so a form on another site cannot post here signed in. */
  const origin = request.headers.get('origin')
  if (origin !== null && origin !== new URL(request.url).origin) return Response.json({ ok: false, code: 'not_permitted', message: 'Not permitted', details: [] }, { status: 403 })
  let form: FormData
  try {
    form = await request.formData()
  } catch {
    return Response.json({ ok: false, code: 'invalid_input', message: 'The upload could not be read', details: [] }, { status: 400 })
  }
  const file = form.get('document')
  const bytes = file instanceof File ? new Uint8Array(await file.arrayBuffer()) : new Uint8Array()
  const contentType = file instanceof File ? file.type : ''
  const officer = text(form.get('officer')) === 'current' ? { kind: 'current' as const } : { kind: 'new' as const, name: text(form.get('name')), email: text(form.get('email')) }
  const reference = text(form.get('reference'))
  const result = await runAction({ surface: 'workspace', revalidate: ['/onboarding'] }, (ctx) =>
    submitOfficerApproval(ctx, { officer, contentType: contentType as never, bytes, ...(reference.length > 0 ? { supervisorReference: reference } : {}) }),
  )
  return Response.json(result)
}
