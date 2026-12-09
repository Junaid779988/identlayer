/**
 * Save a new version of a policy. A route handler, not a server action,
 * because a server action's body stops at 1 MB and a policy PDF may be up to
 * 10 MB. It runs the same gate as every action (runAction on the console
 * surface); the use-case checks who is asking, the file's type from its first
 * bytes, and its size.
 */
import { runAction } from '@/server/action'
import { POLICY_UPLOAD_MAX_BYTES, savePolicyVersion, UseCaseError } from '@/server/usecases'

/* The file plus the form's other fields (the text is at most 60,000 characters). */
const MAX_BODY_BYTES = POLICY_UPLOAD_MAX_BYTES + 512 * 1024

const text = (value: FormDataEntryValue | null): string => (typeof value === 'string' ? value : '')

export async function POST(request: Request, { params }: { params: Promise<{ topic: string }> }): Promise<Response> {
  /* Same origin only. The session cookie is SameSite=Lax as well, so a form on another site cannot post here signed in. */
  const origin = request.headers.get('origin')
  if (origin !== null && origin !== new URL(request.url).origin) return Response.json({ ok: false, code: 'not_permitted', message: 'Not permitted', details: [] }, { status: 403 })
  const { topic } = await params
  /* A policy PDF is at most 10 MB. Refuse a larger body before reading it; the use-case checks the file itself again. */
  const declared = Number(request.headers.get('content-length') ?? '0')
  if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) return Response.json({ ok: false, code: 'invalid_input', message: 'This file is larger than 10 MB. Upload a smaller copy.', details: [] }, { status: 413 })
  /* The gate runs first (inside runAction): nobody outside compliance gets the body read. */
  const result = await runAction({ surface: 'console', revalidate: ['/console/policies', `/console/policies/${topic}`] }, async (ctx) => {
    let form: FormData
    try {
      form = await request.formData()
    } catch {
      throw new UseCaseError('invalid_input', 'The form could not be read')
    }
    const file = form.get('document')
    const body = text(form.get('body'))
    const based = text(form.get('basedOnVersionId'))
    const document =
      file instanceof File ? { contentType: 'application/pdf' as const, bytes: new Uint8Array(await file.arrayBuffer()) } : text(form.get('keep')) === 'yes' ? ('keep' as const) : undefined
    return savePolicyVersion(ctx, {
      topicId: topic as never,
      title: text(form.get('title')),
      ownerUserId: text(form.get('ownerUserId')),
      reviewDue: text(form.get('reviewDue')),
      ...(body.trim() !== '' ? { body } : {}),
      ...(document !== undefined ? { document } : {}),
      basedOnVersionId: based === '' ? null : based,
    })
  })
  return Response.json(result)
}
