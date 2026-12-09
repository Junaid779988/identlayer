/**
 * The guides (docs/site/v2/DIRECTION.md, section 10.8): six questions a UAE
 * real estate brokerage has to answer, each read from the published sources.
 * Copy lives in marketing.json under `guides`; this file holds the order, the
 * slugs, the documents each guide cites, and the words that cannot sit in the
 * message file (instrument names and three-word demo names read as Title Case
 * to its sentence-case check).
 */
import { formatDate } from '@/i18n/format'
import { WORDS } from '../site/rich'

/** The day the guides were last read against docs/regulatory/sources.json. */
export const CHECKED_ON = '2026-12-09'

/** Document keys, as under `marketing.guides.docs`. */
export type DocKey = 'dg' | 're' | 'ga' | 'fl' | 'er' | 'tf' | 'c3' | 'cr' | 'sr'

export const GUIDES = [
  { slug: 'who-supervises-real-estate-brokers', key: 'supervisor', docs: ['dg', 're', 'ga', 'fl', 'er'] },
  { slug: 'beneficial-owners-25-percent', key: 'owners', docs: ['dg', 're', 'er'] },
  { slug: 'source-of-funds', key: 'funds', docs: ['re'] },
  { slug: 'sanctions-screening', key: 'screening', docs: ['re', 'tf', 'c3', 'fl', 'dg'] },
  { slug: 'real-estate-activity-report', key: 'report', docs: ['re', 'cr', 'dg', 'er', 'sr'] },
  { slug: 'record-keeping-five-years', key: 'records', docs: ['dg', 'er', 're', 'fl'] },
] as const satisfies readonly { slug: string; key: string; docs: readonly DocKey[] }[]

export type Guide = (typeof GUIDES)[number]
export type GuideKey = Guide['key']

export function guideBySlug(slug: string): Guide | undefined {
  return GUIDES.find((guide) => guide.slug === slug)
}

/** The second buyer the beneficial owner guide draws. Invented: names contain "Demo". */
export const OWNERS_BUYER = {
  buyer: 'Demo Harbour Ltd',
  family: 'Demo Family Holdings Ltd',
  /** Of the buyer. */
  familyShare: 30,
  people: [
    { name: 'Demo Owner Six', direct: 40, ofFamily: 0 },
    { name: 'Demo Owner Seven', direct: 15, ofFamily: 50 },
    { name: 'Demo Owner Eight', direct: 0, ofFamily: 50 },
    { name: 'Demo Owner Nine', direct: 15, ofFamily: 0 },
  ],
} as const

/** The 25% line, from DG-177, DG-202 and ER-055. */
export const OWNER_LINE = 25

/** Six sales in a month at the demo brokerage, for the source of funds guide. */
export const SALES = [
  { buyer: 'Demo Buyer One', kind: 'k1', wealth: null },
  { buyer: 'Demo Trading Ltd', kind: 'k2', wealth: null },
  { buyer: 'Demo Buyer Three', kind: 'k3', wealth: 'pep' },
  { buyer: 'Demo Buyer Four', kind: 'k4', wealth: null },
  { buyer: 'Demo Atlas Ltd', kind: 'k5', wealth: 'layers' },
  { buyer: 'Demo Buyer Six', kind: 'k6', wealth: null },
] as const

export const GUIDE_WORDS = {
  ...WORDS,
  fdl10: 'Federal Decree-Law No. 10 of 2025',
  cr134: 'Cabinet Resolution No. 134 of 2025',
  cr74: 'Cabinet Resolution No. 74 of 2020',
  circ3: 'Ministry Circular No. 3 of 2025',
  reab: 'Real Estate Agents and Brokers',
  checked: formatDate(CHECKED_ON),
  buyerC: OWNERS_BUYER.buyer,
  family: OWNERS_BUYER.family,
  ownerSix: OWNERS_BUYER.people[0].name,
  ownerSeven: OWNERS_BUYER.people[1].name,
  ownerEight: OWNERS_BUYER.people[2].name,
  ownerNine: OWNERS_BUYER.people[3].name,
} as const

/** What one person holds in the buyer: direct, through the family company, and in all. */
export function holding(person: (typeof OWNERS_BUYER.people)[number]) {
  const through = (person.ofFamily * OWNERS_BUYER.familyShare) / 100
  return { direct: person.direct, through, total: person.direct + through }
}
