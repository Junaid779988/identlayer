/**
 * The officer approval upload. A route handler, not a server action, because
 * a server action's body stops at 1 MB and the approval letter may be up to
 * 10 MB (the same limit as party documents). It runs the same gate as every
 * action (runAction on the workspace surface) before the body is read, and
 * the use-case checks that the person is the owner, the file's type from its
 * first bytes, and its size.
 */
import { runAction } from '@/server/action'
import { submitOfficerApproval, UPLOAD_MAX_BYTES, UseCaseError } from '@/server/usecases'

/* The file plus the form's few short fields. */
const MAX_BODY_BYTES = UPLOAD_MAX_BYTES + 64 * 1024

const text = (value: FormDataEntryValue | null): string => (typeof value === 'string' ? value.trim() : '')

export async function POST(request: Request): Promise<Response> {
  /* Same origin only. The session cookie is SameSite=Lax as well, so a form on another site cannot post here signed in. */
  const origin = request.headers.get('origin')
  if (origin !== null && origin !== new URL(request.url).origin) return Response.json({ ok: false, code: 'not_permitted', message: 'Not permitted', details: [] }, { status: 403 })
  /* An approval letter is at most 10 MB. Refuse a larger declared body before reading it; the use-case checks the file itself again. */
  const declared = Number(request.headers.get('content-length') ?? '0')
  if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) return Response.json({ ok: false, code: 'invalid_input', message: 'This file is larger than 10 MB. Upload a smaller copy.', details: [] }, { status: 413 })
  /* The gate runs first (inside runAction): nobody without a workspace session gets the body read. */
  const result = await runAction({ surface: 'workspace', revalidate: ['/onboarding'] }, async (ctx) => {
    let form: FormData
    try {
      form = await request.formData()
    } catch {
      throw new UseCaseError('invalid_input', 'The upload could not be read')
    }
    const file = form.get('document')
    const bytes = file instanceof File ? new Uint8Array(await file.arrayBuffer()) : new Uint8Array()
    const contentType = file instanceof File ? file.type : ''
    const officer = text(form.get('officer')) === 'current' ? { kind: 'current' as const } : { kind: 'new' as const, name: text(form.get('name')), email: text(form.get('email')) }
    const reference = text(form.get('reference'))
    return submitOfficerApproval(ctx, { officer, contentType: contentType as never, bytes, ...(reference.length > 0 ? { supervisorReference: reference } : {}) })
  })
  return Response.json(result)
}
