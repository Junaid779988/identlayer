import { UseCaseError } from '@/server/usecases'

/**
 * Reads one record for a page, turning "not found" and a malformed id into
 * null so the page can call notFound(). A use-case answers `not_found` alike
 * for a record that does not exist and one the person may not see, so both
 * get the same 404. Anything else is the error page.
 */
export async function recordOrNull<T>(work: Promise<T>): Promise<T | null> {
  try {
    return await work
  } catch (error) {
    if (error instanceof UseCaseError && (error.code === 'not_found' || error.code === 'invalid_input')) return null
    throw error
  }
}

/**
 * The record id in an address segment, decoded. A broken percent escape
 * ("%E0%A4%A") makes decodeURIComponent throw, which would be an error page
 * where an unknown id must answer 404. So it is passed on as it is, and the
 * use-case answers `not_found` for it like for any other id it does not know.
 */
export function recordId(segment: string): string {
  try {
    return decodeURIComponent(segment)
  } catch {
    return segment
  }
}
