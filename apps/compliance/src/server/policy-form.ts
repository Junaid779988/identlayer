/**
 * The policy save route's body, shared by the console (/console/policies/[topic]/save)
 * and the desk's client console (/desk/console/policies/[topic]/save). A
 * route handler, not a server action, because a server action's body stops
 * at 1 MB and a policy PDF may be up to 10 MB.
 *
 * `refusePolicyPost` runs before anything is read: another origin, or a
 * declared body over the limit, is refused. `policyVersionFromForm` reads the
 * form and is called only inside runAction, after the gate.
 */
import { POLICY_UPLOAD_MAX_BYTES, UseCaseError, type SavePolicyVersionInput } from './usecases'

/* The file plus the form's other fields (the text is at most 60,000 characters). */
const MAX_BODY_BYTES = POLICY_UPLOAD_MAX_BYTES + 512 * 1024

const text = (value: FormDataEntryValue | null): string => (typeof value === 'string' ? value : '')

/** The answer to a post that must not be read, or null to go on. */
export function refusePolicyPost(request: Request): Response | null {
  /* Same origin only. The session cookie is SameSite=Lax as well, so a form on another site cannot post here signed in. */
  const origin = request.headers.get('origin')
  if (origin !== null && origin !== new URL(request.url).origin) return Response.json({ ok: false, code: 'not_permitted', message: 'Not permitted', details: [] }, { status: 403 })
  /* A policy PDF is at most 10 MB. Refuse a larger body before reading it; the use-case checks the file itself again. */
  const declared = Number(request.headers.get('content-length') ?? '0')
  if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) return Response.json({ ok: false, code: 'invalid_input', message: 'This file is larger than 10 MB. Upload a smaller copy.', details: [] }, { status: 413 })
  return null
}

/** The new version the form describes. Call it after the gate. */
export async function policyVersionFromForm(request: Request, topic: string): Promise<SavePolicyVersionInput> {
  let form: FormData
  try {
    form = await request.formData()
  } catch {
    throw new UseCaseError('invalid_input', 'The form could not be read')
  }
  const file = form.get('document')
  const body = text(form.get('body'))
  const based = text(form.get('basedOnVersionId'))
  const document = file instanceof File ? { contentType: 'application/pdf' as const, bytes: new Uint8Array(await file.arrayBuffer()) } : text(form.get('keep')) === 'yes' ? ('keep' as const) : undefined
  return {
    topicId: topic as never,
    title: text(form.get('title')),
    ownerUserId: text(form.get('ownerUserId')),
    reviewDue: text(form.get('reviewDue')),
    ...(body.trim() !== '' ? { body } : {}),
    ...(document !== undefined ? { document } : {}),
    basedOnVersionId: based === '' ? null : based,
  }
}
