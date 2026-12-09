'use server'

import { runAction } from '@/server/action'
import { UseCaseError, VERIFY_UPLOAD_MAX_BYTES, verifyBuyerFileForDeveloper } from '@/server/usecases'

/**
 * "Verify file": an uploaded PDF or a pasted root hash. The bytes are read
 * here and handed to the use-case; the file's name and type from the browser
 * play no part, only its first bytes do.
 */
export async function verifyFileAction(form: FormData) {
  return runAction({ surface: 'developer' }, async (ctx) => {
    const upload = form.get('pdf')
    if (upload instanceof File && upload.size > 0) {
      if (upload.size > VERIFY_UPLOAD_MAX_BYTES) return { state: 'unknown' as const }
      return verifyBuyerFileForDeveloper(ctx, { pdf: new Uint8Array(await upload.arrayBuffer()) })
    }
    const rootHash = form.get('rootHash')
    if (typeof rootHash !== 'string' || rootHash.trim() === '') throw new UseCaseError('invalid_input', 'Upload a PDF or paste a root hash', ['input'])
    return verifyBuyerFileForDeveloper(ctx, { rootHash })
  })
}
