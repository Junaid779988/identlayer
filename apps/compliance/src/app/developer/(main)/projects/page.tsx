import { EmptyState, IndexCard, OverlapIllustration, PageHeader } from '@identlayer/ui'
import { Building2 } from 'lucide-react'
import { getTranslations } from 'next-intl/server'
import { formatDate, plural } from '@/i18n/format'
import { getPageContext } from '@/server/context'
import { projectsForDeveloper } from '@/server/usecases'

export default async function ProjectsPage() {
  const page = await getPageContext('developer')
  if (page === null) return null
  const projects = await projectsForDeveloper(page.ctx)
  const t = await getTranslations('developer')
  return (
    <div className="flex flex-col gap-16">
      <PageHeader title={t('projects.title')} subtitle={t('projects.subtitle')} />
      {projects.length === 0 ? (
        <EmptyState illustration={<OverlapIllustration sector="lagoon" />} message={t('projects.empty')} />
      ) : (
        <>
          <ul className="grid gap-6 md:grid-cols-2 xl:grid-cols-3" data-testid="projects">
            {projects.map((project) => (
              <li key={project.community ?? ''}>
                <IndexCard tab={t('projects.tab')} sector="lagoon" className="flex h-full flex-col gap-4">
                  <h2 className="flex items-start gap-2 text-card text-ink">
                    <Building2 aria-hidden size={20} strokeWidth={1.75} className="mt-1 shrink-0 text-lagoon-700" />
                    {project.community ?? t('projects.noCommunity')}
                  </h2>
                  <dl className="grid grid-cols-2 gap-4" data-testid="project-counts">
                    <div className="flex flex-col gap-1">
                      <dt className="text-caption text-ink-2">{t('projects.thisMonth')}</dt>
                      <dd className="text-body text-ink" data-testid="project-this-month">
                        {t('projects.files', plural(project.filesThisMonth))}
                      </dd>
                    </div>
                    <div className="flex flex-col gap-1">
                      <dt className="text-caption text-ink-2">{t('projects.allTime')}</dt>
                      <dd className="text-body text-ink" data-testid="project-all-time">
                        {t('projects.files', plural(project.files))}
                      </dd>
                    </div>
                  </dl>
                  <p className="mt-auto text-caption text-ink-2">
                    {t('projects.brokers', { brokers: project.brokerages.join(', ') })}. {t('projects.latest', { date: formatDate(project.latestSharedAt) })}.
                  </p>
                </IndexCard>
              </li>
            ))}
          </ul>
          <p className="max-w-reading text-caption text-ink-2">{t('projects.logNote')}</p>
        </>
      )}
    </div>
  )
}
