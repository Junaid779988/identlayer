import { ICON_SIZE, Button, EmptyState, FilesIllustration, IndexCard, Input, Link, PageHeader, StatusPill, SummaryCard, TabsIllustration } from '@identlayer/ui'
import { ArrowRight, Building2, Search, ShieldCheck } from 'lucide-react'
import { getTranslations } from 'next-intl/server'
import NextLink from 'next/link'
import { FILE_STATUS, IntactTag, RefusedTag } from '@/components/files/parts'
import { formatDate, formatNumber, plural } from '@/i18n/format'
import { getPageContext } from '@/server/context'
import { developerHome } from '@/server/usecases'

export default async function DeveloperHome({ searchParams }: { searchParams: Promise<{ q?: string | string[] }> }) {
  const page = await getPageContext('developer')
  if (page === null) return null
  const raw = (await searchParams).q
  const query = (Array.isArray(raw) ? raw[0] : raw)?.trim().slice(0, 100) ?? ''
  const { files, projects: projectCards } = await developerHome(page.ctx, query === '' ? undefined : { query })
  const t = await getTranslations('developer')
  const c = await getTranslations('common')
  const shown = files.filter((file) => file.summary !== null)
  const projects = new Set(shown.map((file) => file.summary?.community ?? '')).size
  const brokers = new Set(files.map((file) => file.fromOrgId)).size

  return (
    <div className="flex flex-col gap-16">
      <PageHeader
        title={t('home.title')}
        subtitle={query === '' ? t('home.subtitle', plural(files.length)) : t('home.subtitleSearch')}
        action={
          <Button asChild variant="secondary" icon={<ShieldCheck aria-hidden size={20} strokeWidth={1.75} />}>
            <NextLink href="/developer/verify">{t('home.verifyLink')}</NextLink>
          </Button>
        }
      />

      {query === '' && files.length > 0 ? (
        <div className="grid gap-6 md:grid-cols-12" data-testid="developer-summary">
          <SummaryCard className="md:col-span-6" tone="lagoon" label={t('home.summaryFiles')} figure={formatNumber(files.length)} note={t('home.logNote')} />
          <SummaryCard className="md:col-span-3" tone="cleared" label={t('home.summaryProjects')} figure={formatNumber(projects)} />
          <SummaryCard className="md:col-span-3" tone="cobalt" label={t('home.summaryBrokers')} figure={formatNumber(brokers)} />
        </div>
      ) : null}

      {projectCards.length > 0 ? (
        <section aria-labelledby="projects-title" className="flex flex-col gap-6" data-testid="developer-projects">
          <div className="flex flex-wrap items-baseline justify-between gap-3">
            <h2 id="projects-title" className="text-section text-ink">
              {t('home.projectsTitle')}
            </h2>
            <Link asChild className="text-label">
              <NextLink href="/developer/projects">{t('home.projectsLink')}</NextLink>
            </Link>
          </div>
          <ul className="grid gap-6 md:grid-cols-2 xl:grid-cols-3">
            {projectCards.map((project) => (
              <li key={project.community ?? ''} data-testid="developer-project-card">
                <IndexCard tab={t('projects.tab')} sector="lagoon" className="flex h-full flex-col gap-2">
                  <h3 className="flex items-start gap-2 text-card text-ink">
                    <Building2 aria-hidden size={20} strokeWidth={1.75} className="mt-1 shrink-0 text-lagoon-700" />
                    {project.community ?? t('projects.noCommunity')}
                  </h3>
                  <p className="text-body text-ink" data-testid="project-this-month">
                    {t('home.projectThisMonth', plural(project.filesThisMonth))}
                  </p>
                  <p className="text-caption text-ink-2">{t('home.projectAllTime', plural(project.files))}</p>
                </IndexCard>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section aria-labelledby="files-title" className="flex flex-col gap-6">
        <h2 id="files-title" className="sr-only">
          {t('home.title')}
        </h2>
        <form role="search" action="/developer" method="get" className="flex max-w-reading flex-col gap-2" data-testid="file-search">
          <label htmlFor="file-query" className="text-label text-ink">
            {t('home.searchLabel')}
          </label>
          <div className="flex flex-col gap-3 sm:flex-row">
            <Input id="file-query" name="q" type="search" defaultValue={query} aria-describedby="file-query-hint" autoComplete="off" className="w-full min-w-0 sm:flex-1" />
            <Button type="submit" variant="secondary" icon={<Search aria-hidden size={20} strokeWidth={1.75} />}>
              {t('home.search')}
            </Button>
          </div>
          <p id="file-query-hint" className="text-caption text-ink-2">
            {t('home.searchHint')}
          </p>
        </form>

        {query !== '' ? (
          <div className="flex flex-wrap items-center gap-4" role="status">
            {files.length > 0 ? <p className="text-body text-ink-2">{t('home.results', plural(files.length))}</p> : null}
            <Link asChild className="text-label">
              <NextLink href="/developer">{t('home.clear')}</NextLink>
            </Link>
          </div>
        ) : null}

        {files.length === 0 ? (
          query === '' ? (
            <EmptyState illustration={<FilesIllustration />} message={t('home.empty')} />
          ) : (
            <EmptyState illustration={<TabsIllustration sector="lagoon" />} message={t('home.noMatches', { query })} />
          )
        ) : (
          <ul className="grid gap-6 md:grid-cols-2" data-testid="buyer-files">
            {files.map((file) => (
              <li key={file.fileId} data-file-number={file.fileNumber}>
                <IndexCard tab={t('home.tab')} sector="lagoon" className="flex h-full flex-col gap-4">
                  {file.summary === null ? (
                    <>
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <h3 className="text-card text-ink">{t('home.refusedTitle')}</h3>
                        <RefusedTag>{t('home.refusedTag')}</RefusedTag>
                      </div>
                      <p className="max-w-reading text-body text-ink-2">{t('home.refused')}</p>
                      <p className="font-mono text-caption text-ink-2">{file.fileNumber}</p>
                    </>
                  ) : (
                    <>
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <h3 className="text-card text-ink">
                          {file.summary.community !== null && file.summary.unit !== null
                            ? c('deal.title', { community: file.summary.community, unit: file.summary.unit })
                            : c('deal.untitled')}
                        </h3>
                        <StatusPill status={FILE_STATUS[file.summary.status]} label={c(`status.${file.summary.status}`)} size="sm" />
                      </div>
                      <div className="flex flex-col gap-1">
                        <p className="text-body text-ink">{file.summary.buyer}</p>
                        <p className="font-mono text-caption text-ink-2">{file.fileNumber}</p>
                      </div>
                      <p className="text-caption text-ink-2">
                        {t('home.from', { brokerage: file.brokerage })}. {t('home.shared', { date: formatDate(file.sharedAt) })}. {t('home.expiry')}.
                      </p>
                      <div className="mt-auto flex flex-wrap items-center justify-between gap-3 pt-2">
                        <IntactTag>{t('home.intact')}</IntactTag>
                        <Link asChild className="text-label">
                          <NextLink href={`/developer/files/${encodeURIComponent(file.fileId)}`} aria-label={t('home.openNamed', { buyer: file.summary.buyer })}>
                            <span className="inline-flex items-center gap-1">
                              {t('home.open')}
                              <ArrowRight aria-hidden size={ICON_SIZE.inline} strokeWidth={1.75} />
                            </span>
                          </NextLink>
                        </Link>
                      </div>
                    </>
                  )}
                </IndexCard>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="verify-title" className="flex flex-col gap-3 rounded-index border border-line bg-canvas p-7">
        <h2 id="verify-title" className="text-card text-ink">
          {t('home.verifyTitle')}
        </h2>
        <p className="max-w-reading text-body text-ink-2">{t('home.verifyBody')}</p>
        <div>
          <Link asChild className="text-label">
            <NextLink href="/developer/verify">{t('home.verifyLink')}</NextLink>
          </Link>
        </div>
      </section>
    </div>
  )
}
