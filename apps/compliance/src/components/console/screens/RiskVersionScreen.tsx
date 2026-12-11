import { ICON_SIZE, IndexCard, Link, PageHeader, StatusPill } from '@identlayer/ui'
import { ArrowRight, TriangleAlert } from 'lucide-react'
import { getTranslations } from 'next-intl/server'
import NextLink from 'next/link'
import { Facts, Section } from '@/components/console/parts'
import { LevelTag, personName, Sources, type ProgrammeT } from '@/components/programme/parts'
import { formatDate } from '@/i18n/format'
import { businessRiskVersion, UseCaseError, type BusinessRiskVersionView } from '@/server/usecases'
import type { ConsoleScope } from '@/components/console/scope'
import { ScreenTop } from './frame'

type Change = BusinessRiskVersionView['changes'][number]
const LEVEL_FIELDS = new Set(['appetite', 'overall', 'likelihood', 'impact', 'residual'])

function valueText(t: ProgrammeT, change: Change, value: string | null): string {
  if (value === null) return t('risk.version.blank')
  if (LEVEL_FIELDS.has(change.field)) return t(`shared.level.${value as 'low'}`)
  if (change.field === 'controlStrength') return t(`shared.strength.${value as 'strong'}`)
  return value
}

function Prose({ text, empty }: { text: string; empty: string }) {
  if (text.trim() === '') return <p className="text-body text-ink-2">{empty}</p>
  return (
    <div className="flex max-w-reading flex-col gap-3">
      {text.split(/\n{2,}/).map((paragraph, index) => (
        <p key={index} className="text-body whitespace-pre-line text-ink">
          {paragraph}
        </p>
      ))}
    </div>
  )
}

export async function RiskVersionScreen({ scope, params }: { scope: ConsoleScope; params: { version: string } }) {
  const { version: raw } = params
  let view: BusinessRiskVersionView
  try {
    view = await businessRiskVersion(scope.ctx, { version: raw })
  } catch (error) {
    if (error instanceof UseCaseError && (error.code === 'not_found' || error.code === 'invalid_input')) return null
    throw error
  }
  /* The record is read, and the page has answered 404 if it is not there. The rest renders under the page's skeleton. */
  return async () => {
    const t = await getTranslations('programme')
    const ct = await getTranslations('console')
    const { summary, content } = view
    const signed = summary.status === 'signed'
    const factorTitle = (id: string) => t(`risk.factor.${id as 'customers'}.title`)
    const above = new Set(view.outsideAppetite)

    return (
      <div className="flex flex-col gap-16">
        <div className="flex flex-col gap-4">
          <ScreenTop scope={scope} list="risk" label={t('shared.back', { page: t('risk.version.back') })} />
          <PageHeader
            title={t('risk.version.title', { version: String(summary.version) })}
            subtitle={signed && summary.signedAt !== null && summary.reviewDue !== null ? t('risk.version.subtitleSigned', { date: formatDate(summary.signedAt), review: formatDate(summary.reviewDue) }) : t('risk.version.subtitleDraft')}
            action={
              view.latestVersion > summary.version ? (
                <Link asChild>
                  <NextLink href={`${scope.base}/risk/versions/${view.latestVersion}`}>
                    {t('risk.version.openLatest', { version: String(view.latestVersion) })}
                    <ArrowRight aria-hidden size={ICON_SIZE.inline} strokeWidth={1.75} />
                  </NextLink>
                </Link>
              ) : undefined
            }
          />
        </div>

        <IndexCard tab={t('risk.versions.label', { version: String(summary.version) })} sector="lagoon" data-testid="version-facts">
          <Facts
            items={[
              [t('risk.version.facts.status'), <StatusPill key="s" size="sm" status={signed ? 'cleared' : 'progress'} label={signed ? t('risk.versions.signed') : t('risk.versions.draft')} />],
              signed
                ? [t('risk.version.facts.signedBy'), `${personName(t, summary.signedBy)}, ${summary.signedAt === null ? '' : formatDate(summary.signedAt)}`]
                : [t('risk.version.facts.savedBy'), `${personName(t, summary.savedBy)}, ${formatDate(summary.savedAt)}`],
              [t('risk.version.facts.review'), summary.reviewDue === null ? t('risk.summary.reviewNone') : formatDate(summary.reviewDue)],
              [t('risk.version.facts.overall'), <LevelTag key="o" t={t} level={content.overall} />],
              [t('risk.version.facts.appetite'), <LevelTag key="a" t={t} level={content.appetite} />],
              [
                t('risk.version.facts.seniorManagement'),
                summary.seniorManagement === null
                  ? t('shared.seniorManagement.missing')
                  : t('shared.seniorManagement.recorded', { name: summary.seniorManagement.name, role: summary.seniorManagement.role, date: formatDate(summary.seniorManagement.approvedOn) }),
              ],
            ]}
          />
        </IndexCard>

        <Section id="changes" title={view.previous === null ? t('risk.versions.title') : t('risk.version.changes', { version: String(view.previous.version) })}>
          {view.previous === null ? (
            <p className="max-w-reading text-body text-ink-2">{t('risk.version.changesFirst')}</p>
          ) : view.changes.length === 0 ? (
            <p className="max-w-reading text-body text-ink-2">{t('risk.version.changesNone', { version: String(view.previous.version) })}</p>
          ) : (
            <ul className="flex flex-col gap-6" data-testid="bra-changes">
              {view.changes.map((change) => (
                <li key={`${change.dimension ?? 'whole'}:${change.field}`} className="flex flex-col gap-3 rounded-row border border-line bg-canvas p-4" data-change={`${change.dimension ?? 'whole'}:${change.field}`}>
                  <p className="text-label text-ink">
                    {change.dimension === null ? t('risk.version.whole') : factorTitle(change.dimension)}: {t(`risk.version.field.${change.field}`)}
                  </p>
                  <div className="grid gap-6 md:grid-cols-2">
                    <div className="flex min-w-0 flex-col gap-1 rounded-evidence bg-mist p-4" data-side="before">
                      <p className="text-caption text-ink-2">{t('risk.version.before')}</p>
                      <p className="text-body break-words whitespace-pre-line text-ink-2">{valueText(t, change, change.before)}</p>
                    </div>
                    <div className="flex min-w-0 flex-col gap-1 rounded-evidence border border-line p-4" data-side="after">
                      <p className="text-caption text-ink-2">{t('risk.version.after')}</p>
                      <p className="text-body break-words whitespace-pre-line text-ink">{valueText(t, change, change.after)}</p>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Section>

        <Section id="method" title={t('risk.version.method')}>
          <Prose text={content.methodology} empty={t('risk.version.empty')} />
        </Section>

        <Section id="national" title={t('risk.version.national')}>
          <Prose text={content.nationalAssessment} empty={t('risk.version.empty')} />
        </Section>

        {view.dimensions.map((dimension) => {
          const entry = content.dimensions[dimension.id]
          const suggested = view.suggested[dimension.id]
          return (
            <Section key={dimension.id} id={`factor-${dimension.id}`} title={factorTitle(dimension.id)} description={t(`risk.factor.${dimension.id}.question`)}>
              <div className="flex flex-col gap-6 rounded-index border border-line bg-canvas p-7" data-factor={dimension.id}>
                <Facts
                  items={[
                    [t('risk.builder.factor.likelihood'), entry.likelihood === null ? t('shared.notRated') : t(`shared.level.${entry.likelihood}`)],
                    [t('risk.builder.factor.impact'), entry.impact === null ? t('shared.notRated') : t(`shared.level.${entry.impact}`)],
                    [t('risk.builder.factor.inherent'), suggested.inherent === null ? t('shared.notRated') : t('risk.version.suggestedInherent', { level: t(`shared.level.${suggested.inherent}`) })],
                    [t('risk.builder.factor.evidence'), entry.evidence.trim() === '' ? t('risk.version.empty') : <span className="whitespace-pre-line">{entry.evidence}</span>],
                    [t('risk.builder.factor.controls'), entry.controls.trim() === '' ? t('risk.version.empty') : <span className="whitespace-pre-line">{entry.controls}</span>],
                    [t('risk.version.field.controlStrength'), entry.controlStrength === null ? t('shared.notRated') : t(`shared.strength.${entry.controlStrength}`)],
                    [t('risk.builder.factor.residual'), <span key="r" className="flex flex-col items-start gap-1"><LevelTag t={t} level={entry.residual} />{suggested.residual !== null ? <span className="text-caption font-normal text-ink-2">{t('risk.version.suggestedResidual', { level: t(`shared.level.${suggested.residual}`) })}</span> : null}</span>],
                    ...(entry.rationale.trim() !== '' ? [[t('risk.builder.factor.rationale'), entry.rationale] as const] : []),
                  ]}
                />
                {above.has(dimension.id) ? (
                  <p className="flex items-start gap-2 rounded-evidence bg-hold-50 p-4 text-label text-hold-700">
                    <TriangleAlert aria-hidden size={20} strokeWidth={1.75} className="shrink-0" />
                    <span>{t('risk.builder.factor.outside')}</span>
                  </p>
                ) : null}
                <Sources t={t} ct={ct} sources={dimension.sources} />
              </div>
            </Section>
          )
        })}

        {content.overallRationale.trim() !== '' ? (
          <Section id="overall" title={t('risk.builder.overall.rationale')}>
            <Prose text={content.overallRationale} empty={t('risk.version.empty')} />
          </Section>
        ) : null}
      </div>
    )
  }
}
