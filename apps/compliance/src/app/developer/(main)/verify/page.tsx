import { PageHeader } from '@identlayer/ui'
import { getTranslations } from 'next-intl/server'
import { BackLink } from '@/components/files/parts'
import { VerifyForm } from '@/components/files/VerifyForm'
import { getPageContext } from '@/server/context'
import { verifyFileAction } from './actions'

const WORDS = [
  'uploadTitle', 'uploadTile', 'uploadHint', 'remove', 'orPaste', 'rootHashHint', 'submit', 'submitting', 'needInput', 'wrongType', 'tooLarge',
  'verifiedTitle', 'verified', 'openShared', 'notShared', 'changedTitle', 'changed', 'brokenTitle', 'broken', 'unknownTitle', 'unknown', 'invalidHash', 'error',
] as const

export default async function VerifyPage() {
  const page = await getPageContext('developer')
  if (page === null) return null
  const t = await getTranslations('developer')
  /* Messages with placeholders are passed raw: the form fills them in once it has the answer. */
  const words = Object.fromEntries(WORDS.map((key) => [key, t.raw(`verify.${key}`) as string])) as Record<(typeof WORDS)[number], string>
  return (
    <div className="flex flex-col gap-16">
      <div className="flex flex-col gap-4">
        <BackLink href="/developer">{t('verify.back')}</BackLink>
        <PageHeader title={t('verify.title')} subtitle={t('verify.subtitle')} />
      </div>
      <VerifyForm action={verifyFileAction} words={words} />
    </div>
  )
}
