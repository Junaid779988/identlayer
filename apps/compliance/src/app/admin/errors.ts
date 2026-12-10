import type { getTranslations } from 'next-intl/server'
import type { AccountErrorWords } from '@/components/account/AccountForm'

/** The admin screens' words for each refusal code. */
export function adminErrors(t: Awaited<ReturnType<typeof getTranslations<'admin'>>>): AccountErrorWords {
  return {
    invalid_input: t('common.errors.invalid_input'),
    not_permitted: t('common.errors.not_permitted'),
    not_found: t('common.errors.not_found'),
    blocked: t('common.errors.blocked'),
    conflict: t('common.errors.conflict'),
    not_configured: t('common.errors.not_configured'),
    error: t('common.errors.error'),
    name_refused: t('common.errors.name_refused'),
  }
}
