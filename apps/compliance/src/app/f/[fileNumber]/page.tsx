import { ICON_SIZE, Button, Field, Input, Link, PageHeader } from '@identlayer/ui'
import { CircleCheck, CircleX, Lock, ShieldAlert, ShieldCheck, ShieldQuestion, Timer } from 'lucide-react'
import type { Metadata } from 'next'
import { getTranslations } from 'next-intl/server'
import NextLink from 'next/link'
import { BrandMark } from '@/components/BrandMark'
import { Notice } from '@/components/files/parts'
import { formatDate } from '@/i18n/format'
import { checkFilePublicly } from '@/server/context'
import { failIfArmed } from '@/server/test-failure'
import { recordId } from '@/components/shell/record'

export const dynamic = 'force-dynamic'

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('files')
  /* No file number in the title: a shared browser history should not list which files someone checked. */
  return { title: t('public.title'), robots: { index: false, follow: false } }
}

/**
 * The public check printed on every buyer file. Anyone can open it, nobody
 * signs in, and it shows no personal data: whether the number belongs to a
 * file issued through identlayer, by which brokerage and when, and whether
 * the file still matches its record. A pasted root hash is compared exactly.
 */
export default async function PublicFileCheckPage({ params, searchParams }: { params: Promise<{ fileNumber: string }>; searchParams: Promise<{ hash?: string | string[] }> }) {
  /* Test only (IDENTLAYER_TEST_ERROR_PAGES, src/server/test-failure.ts): reaches this route's error.tsx through a real failed request. Off, nothing is read. */
  failIfArmed('file')
  const t = await getTranslations('files')
  const fileNumber = recordId((await params).fileNumber).slice(0, 40)
  const rawHash = (await searchParams).hash
  const hash = (Array.isArray(rawHash) ? rawHash[0] : rawHash)?.slice(0, 200)
  const result = await checkFilePublicly({ fileNumber, ...(hash !== undefined ? { rootHash: hash } : {}) })

  return (
    <main className="min-h-dvh bg-mist text-ink">
      <div className="mx-auto flex w-full max-w-[720px] flex-col gap-12 px-5 py-12 md:px-8 md:py-16">
        <NextLink href="/" aria-label={t('public.home')} className="self-start rounded-control focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt-500">
          <BrandMark />
        </NextLink>
        <PageHeader title={t('public.title')} subtitle={t('public.subtitle')} />

        <section className="flex flex-col gap-6 rounded-index border border-line bg-canvas p-7" data-testid="public-check" data-state={result.state}>
          {result.state === 'verified' || result.state === 'record_broken' ? (
            <p className="font-mono text-label text-ink-2">{t('public.fileNumber', { fileNumber: result.fileNumber })}</p>
          ) : null}
          {result.state === 'verified' ? (
            <Notice tone="cleared" icon={<ShieldCheck aria-hidden size={20} strokeWidth={1.75} />} title={t('public.validTitle')}>
              {t('public.valid', { brokerage: result.brokerage, date: formatDate(result.issuedAt) })}
            </Notice>
          ) : result.state === 'record_broken' ? (
            <Notice tone="declined" icon={<ShieldAlert aria-hidden size={20} strokeWidth={1.75} />} title={t('public.refusedTitle')}>
              {t('public.refused')}
            </Notice>
          ) : result.state === 'rate_limited' ? (
            <Notice tone="hold" icon={<Timer aria-hidden size={20} strokeWidth={1.75} />} title={t('public.rateLimitedTitle')}>
              {t('public.rateLimited')}
            </Notice>
          ) : (
            <Notice tone="hold" icon={<ShieldQuestion aria-hidden size={20} strokeWidth={1.75} />} title={t('public.unknownTitle')}>
              {t('public.unknown')}
            </Notice>
          )}

          {result.state === 'verified' ? (
            <form action={`/f/${encodeURIComponent(result.fileNumber)}`} method="get" className="flex flex-col gap-4 border-t border-line pt-6" data-testid="compare-form">
              <div className="flex flex-col gap-1">
                <h2 className="text-card text-ink">{t('public.compareTitle')}</h2>
                <p className="text-body text-ink-2">{t('public.compareBody')}</p>
              </div>
              <Field label={t('public.rootHash')} hint={t('public.rootHashHint')} error={result.rootHashInvalid ? t('public.invalidHash') : undefined}>
                <Input name="hash" mono defaultValue={hash ?? ''} autoComplete="off" spellCheck={false} />
              </Field>
              <div>
                <Button type="submit" variant="secondary">
                  {t('public.compare')}
                </Button>
              </div>
              {result.rootHashMatches === true ? (
                <p role="status" className="flex items-center gap-2 text-label text-cleared-700" data-testid="compare-result" data-match="true">
                  <CircleCheck aria-hidden size={20} strokeWidth={1.75} className="shrink-0" />
                  {t('public.match')}
                </p>
              ) : result.rootHashMatches === false ? (
                <p role="status" className="flex items-center gap-2 text-label text-declined-700" data-testid="compare-result" data-match="false">
                  <CircleX aria-hidden size={20} strokeWidth={1.75} className="shrink-0" />
                  {t('public.mismatch')}
                </p>
              ) : null}
            </form>
          ) : null}
        </section>

        <p className="flex max-w-reading items-start gap-2 text-label font-normal text-ink-2">
          <Lock aria-hidden size={ICON_SIZE.inline} strokeWidth={1.75} className="mt-1 shrink-0" />
          {t('public.privacy')}
        </p>
        <Link asChild className="self-start text-label">
          <NextLink href="/">{t('public.home')}</NextLink>
        </Link>
      </div>
    </main>
  )
}
