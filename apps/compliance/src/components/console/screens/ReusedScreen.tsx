import { Link, StatusPill } from '@identlayer/ui'
import { getTranslations } from 'next-intl/server'
import NextLink from 'next/link'
import { asRating, ReusedIdentities } from '@/components/reuse/ReusedIdentities'
import { ConsoleTable, DenseHeader, DenseModeProvider, type ConsoleRow } from '@/components/console/DenseMode'
import { consoleViewFor, DenseSwitch, saveConsoleView, tableWords } from '@/components/console/dense'
import { dealTitle, RatingTag } from '@/components/console/parts'
import { formatDate, plural } from '@/i18n/format'
import { reusedIdentitiesForOfficer } from '@/server/usecases'
import type { ConsoleScope } from '@/components/console/scope'

/** Identities this brokerage received through a share (M10). Reuse covers identity only: the officer screens, assesses and decides here. */
export async function ReusedScreen({ scope }: { scope: ConsoleScope }) {
  const view = await reusedIdentitiesForOfficer(scope.ctx)
  const t = await getTranslations('reuse')
  const ct = await getTranslations('console')
  const c = await getTranslations('common')
  const listView = await consoleViewFor(scope)
  /* The dense table: one identity per row. Screening and the assessment are done from the cards or the party's page. */
  const rows: ConsoleRow[] = view.items.map((item) => {
    const deal = item.deal === null ? null : dealTitle(ct, c, item.deal)
    const outstanding = item.outstanding.map((step) => t(`officer.outstanding.${step}`)).join(', ')
    return {
      id: item.partyId,
      cells: {
        name: {
          node: (
            <Link asChild inline>
              <NextLink href={`${scope.base}/parties/${encodeURIComponent(item.partyId)}`}>{item.name}</NextLink>
            </Link>
          ),
          sort: item.name,
        },
        deal: { node: deal ?? <span className="text-ink-2">{ct('dense.none')}</span>, sort: deal ?? '' },
        passed: { node: formatDate(item.sourceVerifiedAt), sort: item.sourceVerifiedAt },
        received: { node: formatDate(item.receivedAt), sort: item.receivedAt },
        screened: { node: item.own.screenedAt === null ? <span className="text-ink-2">{t('officer.notScreened')}</span> : formatDate(item.own.screenedAt), sort: item.own.screenedAt ?? '' },
        rating: { node: item.own.rating === null ? <span className="text-ink-2">{t('officer.notRated')}</span> : <RatingTag t={ct} rating={asRating(item.own.rating)} />, sort: item.own.rating ?? '' },
        matches: { node: plural(item.own.openMatches).n, sort: item.own.openMatches },
        outstanding: {
          node: outstanding === '' ? <StatusPill size="sm" status="cleared" label={t('officer.nothingOutstanding')} /> : outstanding,
          sort: outstanding,
        },
        open: {
          node:
            item.deal === null ? (
              <span className="text-ink-2">{ct('dense.none')}</span>
            ) : (
              <Link asChild className="text-label">
                <NextLink href={`${scope.base}/decisions/${encodeURIComponent(item.deal.dealId)}`}>
                  {ct('action.open')}
                  <span className="sr-only">{ct('action.about', { what: item.name })}</span>
                </NextLink>
              </Link>
            ),
        },
      },
    }
  })
  return (
    <DenseModeProvider initialView={listView} saveView={saveConsoleView(scope)}>
    <div className="flex flex-col gap-12">
      <div className="flex flex-col gap-6">
        {scope.banner}
        <DenseHeader title={t('officer.title')} subtitle={t('officer.subtitle', plural(view.items.length))} toggleLabel={ct('dense.toggle')} saveFailed={ct('dense.notSaved')} />
      </div>
      <ReusedIdentities
        renderList={(cards) => (
          <DenseSwitch
            view={listView}
            cards={cards}
            table={
              <ConsoleTable
                testId="reused-table"
                words={tableWords(ct, ct('dense.reused.caption'))}
                columns={[
                  { id: 'name', header: ct('dense.reused.name') },
                  { id: 'deal', header: ct('dense.reused.deal') },
                  { id: 'passed', header: ct('dense.reused.passed'), mono: true },
                  { id: 'received', header: ct('dense.reused.received'), mono: true },
                  { id: 'screened', header: ct('dense.reused.screened'), mono: true },
                  { id: 'rating', header: ct('dense.reused.rating') },
                  { id: 'matches', header: ct('dense.reused.matches'), mono: true, align: 'end' },
                  { id: 'outstanding', header: ct('dense.reused.outstanding') },
                  { id: 'open', header: ct('dense.reused.open'), sortable: false },
                ]}
                rows={rows}
              />
            }
          />
        )}
        view={view}
        t={t}
        ct={ct}
        c={c}
        decisionHref={(dealId) => `${scope.base}/decisions/${encodeURIComponent(dealId)}`}
        screenAction={(partyId) => scope.actions.screenReusedParty.bind(null, partyId)}
        assessAction={(partyId, dealId) => scope.actions.assessReusedParty.bind(null, partyId, dealId)}
      />
    </div>
    </DenseModeProvider>
  )
}
