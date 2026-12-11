import { EmptyState, Link, OrbitIllustration, PageHeader } from '@identlayer/ui'
import { getTranslations } from 'next-intl/server'
import NextLink from 'next/link'
import { notFound } from 'next/navigation'
import { requireRole } from '../../server/session'
import { navItemFor, SURFACE_BASE, type ShellSurface } from '../../config/nav'

/**
 * Served by each surface's catch-all route. A path that is in the rail but
 * not built yet gets a plain "not built yet" page, so the rail never leads to
 * a 404. Any other path is a real 404: notFound() hands over to the surface's
 * not-found.tsx, which keeps the rail and leads to the person's own home.
 *
 * A 404 needs notFound() before streaming starts. A surface's loading.tsx
 * starts streaming at once, so it must not sit above the catch-all or a
 * page for one record: the surfaces keep their list pages and loading.tsx
 * in a `(main)` route group, and the console's record pages sit in `(detail)`.
 * Someone the surface is not for never reaches the notFound() here: the
 * gate below returns first, and the layout shows its calm page or sends a
 * signed-out visitor to sign in, as on every other address of the surface.
 */
export async function PlannedPage({ surface, rest }: { surface: ShellSurface; rest: string[] }) {
  /* The page gates itself: the layout's gate does not stop a page from rendering (see getPageContext). */
  if (!(await requireRole(surface)).ok) return null
  const item = navItemFor(surface, `${SURFACE_BASE[surface]}/${rest.join('/')}`)
  if (item === null || item.built) notFound()
  const t = await getTranslations('common')
  const nav = await getTranslations(surface)
  /* The key is checked by nav.test.ts: every nav id has a label in its surface's messages. */
  const label = nav(`nav.${item.id}` as never)
  return (
    <div className="flex flex-col gap-16" data-testid="planned-page">
      <PageHeader title={t('planned.title', { page: label })} />
      <EmptyState
        illustration={<OrbitIllustration />}
        message={t('planned.body')}
        action={
          <Link asChild>
            <NextLink href={SURFACE_BASE[surface]}>{t('planned.back')}</NextLink>
          </Link>
        }
      />
    </div>
  )
}
