/**
 * Chapter 6's drawing: one file and the date it may be destroyed. The sale
 * completes in year 0, so the file is kept to year 5; an inspection completes
 * in year 2, so the date moves to year 7 (DG-343, ER-100: five years from the
 * most recent event). Years, not dates: the site invents no calendar.
 *
 * A wide drawing and its own tall drawing for phones.
 */
import { getTranslations } from 'next-intl/server'
import { Label } from '../site/type'

const INK = 'var(--ink)'
const INK_2 = 'var(--ink-2)'
const SANS = 'var(--font-sans)'
const MONO = 'var(--font-mono)'

const YEARS = 8
const KEEP = 5
const SALE = 0
const INSPECTION = 2

export async function Retention() {
  const t = await getTranslations('marketing.realEstate.kept')
  const years = Array.from({ length: YEARS + 1 }, (_, n) => n)
  /* Wide: years run left to right. */
  const x = (year: number) => 24 + year * 162
  /* Tall: years run down. */
  const y = (year: number) => 24 + year * 62
  const oldEnd = SALE + KEEP
  const newEnd = INSPECTION + KEEP
  return (
    <figure className="ed-rfig ed-rfig-kept">
      <Label>{t('label')}</Label>
      <div className="ed-drawing ed-rdraw">
        <svg className="ed-wide" viewBox="0 0 1344 310" role="img" aria-label={t('alt')} fontFamily={SANS}>
          <path d={`M0 260.5 H1344`} stroke={INK} strokeWidth="1" />
          {years.map((n) => (
            <g key={n}>
              <path d={`M${x(n)} 260 V268`} stroke={INK} />
              <text x={x(n)} y="294" fontSize="13" fontFamily={MONO} fill={INK_2} textAnchor={n === 0 ? 'start' : 'middle'}>
                {t('year', { n: String(n) })}
              </text>
            </g>
          ))}
          <g fill="none" stroke={INK} strokeWidth="1">
            <path d={`M${x(SALE)} 200 V260`} />
            <path d={`M${x(INSPECTION)} 120 V260`} strokeDasharray="4 4" />
          </g>
          <path d={`M${x(SALE)} 200 H${x(oldEnd)} M${x(oldEnd)} 192 V208`} stroke={INK_2} strokeWidth="1.5" fill="none" />
          <path d={`M${x(INSPECTION)} 120 H${x(newEnd)} M${x(newEnd)} 108 V132`} stroke={INK} strokeWidth="3" fill="none" />
          <g fontSize="20" fill={INK}>
            <text x={x(SALE) + 10} y="186" fill={INK_2}>{t('sale')}</text>
            <text x={x(INSPECTION) + 10} y="104">{t('inspection')}</text>
            <text x={x(3.5)} y="186" textAnchor="middle" fontSize="27" fontWeight="300" fill={INK_2}>{t('five')}</text>
            <text x={(x(INSPECTION) + x(newEnd)) / 2} y="104" textAnchor="middle" fontSize="27" fontWeight="300">{t('five')}</text>
            <text x={x(oldEnd) + 14} y="206" fill={INK_2} textDecoration="line-through">{t('until', { n: String(oldEnd) })}</text>
            <text x={x(newEnd) + 14} y="127" fontWeight="450">{t('moved', { n: String(newEnd) })}</text>
          </g>
        </svg>

        <svg className="ed-tall" viewBox="0 0 350 560" role="img" aria-label={t('alt')} fontFamily={SANS}>
          <path d="M60.5 10 V540" stroke={INK} />
          {years.map((n) => (
            <g key={n}>
              <path d={`M52 ${y(n)} H60`} stroke={INK} />
              <text x="48" y={y(n) + 4} fontSize="11" fontFamily={MONO} fill={INK_2} textAnchor="end">
                {t('year', { n: String(n) })}
              </text>
            </g>
          ))}
          <path d={`M60 ${y(SALE)} H96 M96 ${y(SALE)} V${y(oldEnd)} M88 ${y(oldEnd)} H104`} stroke={INK_2} strokeWidth="1.5" fill="none" />
          <path d={`M60 ${y(INSPECTION)} H250 M250 ${y(INSPECTION)} V${y(newEnd)} M240 ${y(newEnd)} H260`} stroke={INK} strokeWidth="3" fill="none" />
          <g fontSize="14">
            <text x="106" y={y(SALE) + 18} fill={INK_2}>{t('sale')}</text>
            <text x="106" y={y(oldEnd) + 5} fill={INK_2} textDecoration="line-through">{t('until', { n: String(oldEnd) })}</text>
            <text x="104" y={y(INSPECTION) - 8} fill={INK}>{t('inspection')}</text>
            <text x="240" y={y(newEnd) + 22} fill={INK} textAnchor="end" fontWeight="450">{t('moved', { n: String(newEnd) })}</text>
          </g>
        </svg>
      </div>
    </figure>
  )
}
