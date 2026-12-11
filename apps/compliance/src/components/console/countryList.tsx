import { ICON_SIZE, Link } from '@identlayer/ui'
import { CircleHelp, Lock, RefreshCw } from 'lucide-react'
import { formatDate } from '@/i18n/format'
import type { CountryListReassessment } from '@identlayer/core'
import type { CountryListView } from '@/server/usecases'
import { SourceCite, Tag, type ConsoleT } from '@/components/console/parts'

/**
 * What the high-risk country list does not cover, shown to the officer beside
 * a country reason (country limits pass): the circular and its date, no grey
 * list, the update cycle, and open question 12. One line per entry of core
 * AE_HIGH_RISK_COUNTRIES_LIMITS; the words are console.json `countryList`.
 * Only officer views build the view this reads.
 */
const LIMITS = ['greyList', 'changes', 'reports'] as const
export const COUNTRY_LIST_LIMIT_KEYS: readonly string[] = LIMITS

export function CountryListLimits({ t, view }: { t: ConsoleT; view: CountryListView }) {
  const date = formatDate(view.asOf)
  return (
    <div className="flex flex-col gap-2 rounded-row border border-line bg-canvas p-4" data-testid="country-list-limits" role="note" aria-label={t('countryList.title')}>
      <p className="flex items-start gap-1 text-label text-ink">
        <CircleHelp aria-hidden size={ICON_SIZE.inline} strokeWidth={1.75} className="mt-1 shrink-0" />
        <span>{t('countryList.title')}</span>
      </p>
      <p className="text-caption font-normal text-ink-2">
        {t('countryList.source', { reference: view.reference, date })}{' '}
        <Link href={view.sourceUrl} inline target="_blank" rel="noreferrer">
          {t('countryList.open')}
        </Link>
      </p>
      <ul className="flex flex-col gap-3 text-caption font-normal text-ink-2">
        {LIMITS.slice(0, view.limits).map((key) => (
          <li key={key} data-limit={key} className="flex flex-col gap-1">
            <span>{t(`countryList.limit.${key}`, { date, question: String(view.openQuestion) })}</span>
            <SourceCite t={t} source={view.sources[key]} />
          </li>
        ))}
      </ul>
      <Tag className="self-start" icon={<Lock aria-hidden size={ICON_SIZE.inline} strokeWidth={1.75} className="shrink-0" />}>
        {t('countryList.officerOnly')}
      </Tag>
    </div>
  )
}

/** A stored rating that needs a new assessment because of the country list. Icon plus words; the rating itself stays shown. */
export function ReassessmentNotice({ t, reason }: { t: ConsoleT; reason: CountryListReassessment }) {
  return (
    <div className="flex flex-col gap-1 rounded-row border border-line bg-mist p-4" data-testid="risk-reassess" data-reason={reason} role="status">
      <p className="flex items-start gap-1 text-label text-ink">
        <RefreshCw aria-hidden size={ICON_SIZE.inline} strokeWidth={1.75} className="mt-1 shrink-0" />
        <span>{t('risk.reassess.title')}</span>
      </p>
      <p className="text-caption font-normal text-ink-2">{t(`risk.reassess.${reason}`)}</p>
    </div>
  )
}

/**
 * The short form of the notice, for a queue row: a stored rating that needs a
 * new assessment because of the country list (dealer customers to review,
 * provider engagements; country limits review). Icon plus words.
 */
export function ReassessTag({ t }: { t: ConsoleT }) {
  return (
    <Tag tone="hold" data-testid="reassess-tag" icon={<RefreshCw aria-hidden size={ICON_SIZE.inline} strokeWidth={1.75} className="shrink-0" />}>
      {t('risk.reassess.title')}
    </Tag>
  )
}
