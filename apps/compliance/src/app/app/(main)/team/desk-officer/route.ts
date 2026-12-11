/**
 * The owner's upload of the supervisor's approval of the managed desk officer
 * named for the organisation (desk pass, recordDeskOfficerApproval). A route
 * handler, like the onboarding upload, because a server action's body stops
 * at 1 MB and the approval letter may be up to 10 MB. The gate runs first
 * (runAction on the workspace surface); the use-case checks that the person
 * is the owner, reads the named desk officer on the server, and checks the
 * file's type from its first bytes and its size.
 */
import { runAction } from '@/server/action'
import { recordDeskOfficerApproval, UPLOAD_MAX_BYTES, UseCaseError } from '@/server/usecases'

const MAX_BODY_BYTES = UPLOAD_MAX_BYTES + 64 * 1024

const text = (value: FormDataEntryValue | null): string => (typeof value === 'string' ? value.trim() : '')

export async function POST(request: Request): Promise<Response> {
  /* Same origin only, as the onboarding upload. */
  const origin = request.headers.get('origin')
  if (origin !== null && origin !== new URL(request.url).origin) return Response.json({ ok: false, code: 'not_permitted', message: 'Not permitted', details: [] }, { status: 403 })
  const declared = Number(request.headers.get('content-length') ?? '0')
  if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) return Response.json({ ok: false, code: 'invalid_input', message: 'This file is larger than 10 MB. Upload a smaller copy.', details: [] }, { status: 413 })
  const result = await runAction({ surface: 'workspace', revalidate: ['/app/team'] }, async (ctx) => {
    let form: FormData
    try {
      form = await request.formData()
    } catch {
      throw new UseCaseError('invalid_input', 'The upload could not be read')
    }
    const file = form.get('document')
    const bytes = file instanceof File ? new Uint8Array(await file.arrayBuffer()) : new Uint8Array()
    const contentType = file instanceof File ? file.type : ''
    const reference = text(form.get('reference'))
    return recordDeskOfficerApproval(ctx, { contentType: contentType as never, bytes, ...(reference.length > 0 ? { supervisorReference: reference } : {}) })
  })
  return Response.json(result)
}
