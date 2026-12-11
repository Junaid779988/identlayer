/**
 * The guides (docs/site/v2/DIRECTION.md, section 10.8; brief 7.5, "plain-language
 * explainers of each rule"): ten questions a UAE
 * real estate brokerage has to answer, each read from the published sources,
 * and (checks pass, 11 December 2026) one each for the dealer, corporate
 * services and auditors sector pages, built only from rows their sector packs
 * already cite (SECTOR_PACK_RULES; cite.test.ts holds each note's rows to the
 * pack's own sources). No lawyer has read any of the thirteen yet: that is the
 * owner's item in docs/STATUS.md ("Not legal advice" is printed on each).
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
export type DocKey = 'dg' | 're' | 'ga' | 'fl' | 'er' | 'tf' | 'c3' | 'cr' | 'sr' | 'hc' | 'dp' | 'c8' | 'tc' | 'aa'

export const GUIDES = [
  { slug: 'who-supervises-real-estate-brokers', key: 'supervisor', docs: ['dg', 're', 'ga', 'fl', 'er'] },
  { slug: 'beneficial-owners-25-percent', key: 'owners', docs: ['dg', 're', 'er'] },
  { slug: 'source-of-funds', key: 'funds', docs: ['re'] },
  { slug: 'sanctions-screening', key: 'screening', docs: ['re', 'tf', 'c3', 'fl', 'dg'] },
  { slug: 'real-estate-activity-report', key: 'report', docs: ['re', 'cr', 'dg', 'er', 'sr'] },
  { slug: 'record-keeping-five-years', key: 'records', docs: ['dg', 'er', 're', 'fl'] },
  { slug: 'politically-exposed-persons', key: 'pep', docs: ['er', 'dg', 're'] },
  { slug: 'enhanced-checks-high-risk-countries', key: 'edd', docs: ['dg', 'hc', 're', 'er', 'fl', 'sr'] },
  { slug: 'tipping-off', key: 'tipping', docs: ['er', 'fl', 'dg', 'sr', 're'] },
  { slug: 'str-and-sar', key: 'suspicion', docs: ['fl', 'dg', 'er', 'sr', 're'] },
  /* Checks pass: one guide per sector page beside real estate, linked from that page. */
  { slug: 'dealer-report-55000-dirhams', key: 'dealer', docs: ['c8', 'dp', 'er', 'fl', 'dg', 'sr'] },
  { slug: 'company-service-providers-in-scope', key: 'provider', docs: ['er', 'tc', 'fl', 'dg'] },
  { slug: 'accountants-in-scope', key: 'accountant', docs: ['er', 'aa', 'fl', 'dg'] },
] as const satisfies readonly { slug: string; key: string; docs: readonly DocKey[] }[]

export type Guide = (typeof GUIDES)[number]
export type GuideKey = Guide['key']

/**
 * The rules of the real estate pack (packages/core/src/sectors/ae-real-estate.ts)
 * each of the four guides added in the buyer pass explains, by pack id: a check,
 * a risk factor, a report type, a trigger or a proceed rule. cite.test.ts fails
 * if an id leaves the pack, or if the pack's source for it is not a row of the
 * regulatory map. Never printed.
 */
export const PACK_RULES = {
  pep: ['source_of_wealth', 're.pep', 're.pep_domestic_or_former'],
  edd: ['re.high_risk_jurisdiction', 're.payment_high_risk_country', 'hrc.high_risk_country', 'HRC', 'HRCA', 'proceed.high_risk_country_hold'],
  tipping: ['STR', 'SAR'],
  suspicion: ['STR', 'SAR', 'suspicion.str', 'suspicion.sar'],
} as const satisfies Partial<Record<string, readonly string[]>>

/**
 * The three sector guides (checks pass, 11 December 2026): the sector page
 * each one is linked from, its pack, and the rules of that pack it explains,
 * by pack id (a scope rule, a report type, a trigger, a proceed or sanctions
 * rule, the retention rule or the compliance officer rule as
 * `compliance_officer`). cite.test.ts fails if an id leaves the pack, and if
 * any row a note of the guide cites is not one the pack itself cites (as a
 * rule's source or supporting source): the guides add no fact the packs do
 * not hold. Never printed.
 */
export const SECTOR_PACK_RULES = {
  dealer: { sector: 'dpms', pack: 'ae.dpms', rules: ['scope.dealers_precious_metals_stones', 'DPMSR', 'dpmsr.individual_cash', 'dpmsr.entity_cash_or_wire', 'STR', 'suspicion.str', 'retention'] },
  provider: { sector: 'csp', pack: 'ae.csp', rules: ['scope.company_and_trust_services', 'proceed.cdd_incomplete', 'proceed.high_rating_needs_enhanced_checks', 'tfs.freeze_without_delay', 'STR', 'SAR', 'suspicion.str', 'suspicion.sar', 'compliance_officer', 'retention'] },
  accountant: { sector: 'auditors', pack: 'ae.auditors', rules: ['scope.independent_accountants', 'STR', 'SAR', 'suspicion.str', 'suspicion.sar', 'compliance_officer', 'retention'] },
} as const satisfies Record<string, { sector: 'dpms' | 'csp' | 'auditors'; pack: 'ae.dpms' | 'ae.csp' | 'ae.auditors'; rules: readonly string[] }>

export type SectorGuideKey = keyof typeof SECTOR_PACK_RULES

/** The guide linked from a sector page, if it has one. */
export function guideForSector(sector: string): Guide | undefined {
  const key = (Object.keys(SECTOR_PACK_RULES) as SectorGuideKey[]).find((name) => SECTOR_PACK_RULES[name].sector === sector)
  return key === undefined ? undefined : GUIDES.find((guide) => guide.key === key)
}

/**
 * Other guides worth reading next to each one, linked under the guide. Every
 * guide links to at least one other, and each of the four added in the buyer
 * pass is linked from at least one of the first six.
 */
export const RELATED: Record<GuideKey, readonly GuideKey[]> = {
  supervisor: ['suspicion', 'records'],
  owners: ['pep', 'edd'],
  funds: ['pep', 'edd'],
  screening: ['pep', 'edd'],
  report: ['suspicion', 'tipping'],
  records: ['tipping', 'suspicion'],
  pep: ['funds', 'edd', 'screening'],
  edd: ['pep', 'funds', 'suspicion'],
  tipping: ['suspicion', 'report'],
  suspicion: ['tipping', 'report', 'edd'],
  dealer: ['suspicion', 'records', 'screening'],
  provider: ['owners', 'suspicion', 'tipping'],
  accountant: ['suspicion', 'tipping', 'provider'],
}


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
  circAml2: 'Ministry Circular MoET/AML/002/2026',
  /* As the dealer guidance and the circular's own reference print it (DP-191). */
  circ08: 'Ministry of Economy Circular 08/AML/2021',
  dprk: "Democratic People's Republic of Korea",
  iran: 'Islamic Republic of Iran',
  myanmar: 'Republic of the Union of Myanmar',
  /** As the executive regulations print it, quoted in two guides' rules. */
  strName: 'Suspicious Transaction Report',
  reab: 'Real Estate Agents and Brokers',
  checked: formatDate(CHECKED_ON),
  buyerC: OWNERS_BUYER.buyer,
  family: OWNERS_BUYER.family,
  ownerSix: OWNERS_BUYER.people[0].name,
  ownerSeven: OWNERS_BUYER.people[1].name,
  ownerEight: OWNERS_BUYER.people[2].name,
  ownerNine: OWNERS_BUYER.people[3].name,
} as const

type MarkKind = 'yes' | 'no' | 'open'

/**
 * The drawings of the four guides added in the buyer pass: one table each, a
 * row per case, a column per question. Words live in marketing.json under
 * `guides.items.<key>.drawing`; the mark of each cell (icon plus word, never
 * colour alone) lives here. `null` is a cell of plain words.
 */
export const TABLES = {
  pep: { cols: ['c1', 'c2'], rows: [
    { key: 'r1', marks: ['yes', 'yes'] },
    { key: 'r2', marks: ['yes', 'open'] },
    { key: 'r3', marks: ['yes', 'open'] },
    { key: 'r4', marks: ['yes', 'open'] },
  ] },
  edd: { cols: ['c1', 'c2'], rows: [
    { key: 'r1', marks: ['yes', 'yes'] },
    { key: 'r2', marks: ['yes', 'yes'] },
    { key: 'r3', marks: ['no', 'yes'] },
    { key: 'r4', marks: ['open', 'open'] },
  ] },
  tipping: { cols: ['c1'], rows: [
    { key: 'r1', marks: ['no'] },
    { key: 'r2', marks: ['no'] },
    { key: 'r3', marks: ['yes'] },
    { key: 'r4', marks: ['yes'] },
  ] },
  suspicion: { cols: ['c1', 'c2'], rows: [
    { key: 'r1', marks: [null, null] },
    { key: 'r2', marks: [null, null] },
    { key: 'r3', marks: [null, null] },
    { key: 'r4', marks: [null, null] },
  ] },
  dealer: { cols: ['c1', 'c2'], rows: [
    { key: 'r1', marks: [null, null] },
    { key: 'r2', marks: [null, null] },
    { key: 'r3', marks: [null, null] },
  ] },
  provider: { cols: ['c1'], rows: [
    { key: 'r1', marks: ['yes'] },
    { key: 'r2', marks: ['yes'] },
    { key: 'r3', marks: ['yes'] },
    { key: 'r4', marks: ['yes'] },
    { key: 'r5', marks: ['yes'] },
    { key: 'r6', marks: ['open'] },
  ] },
  accountant: { cols: ['c1'], rows: [
    { key: 'r1', marks: ['yes'] },
    { key: 'r2', marks: ['yes'] },
    { key: 'r3', marks: ['yes'] },
    { key: 'r4', marks: ['yes'] },
    { key: 'r5', marks: ['open'] },
  ] },
} as const satisfies Record<string, { cols: readonly string[]; rows: readonly { key: string; marks: readonly (MarkKind | null)[] }[] }>

export type TableKey = keyof typeof TABLES

/** What one person holds in the buyer: direct, through the family company, and in all. */
export function holding(person: (typeof OWNERS_BUYER.people)[number]) {
  const through = (person.ofFamily * OWNERS_BUYER.familyShare) / 100
  return { direct: person.direct, through, total: person.direct + through }
}
