/**
 * The one sale the marketing site tells: unit 1804 in Marina Gate 2.
 * Everything here is invented: names contain "Demo" and identifiers start with
 * DEMO- (ground rule 5). This is data, not copy, so it lives here and reaches
 * the messages in src/messages/en/marketing.json as placeholders.
 *
 * No hash is typed here. Fingerprints are worked out from `spine` by
 * ./record.ts, on the server for the first paint and in the browser when a
 * visitor changes a row.
 */
import { formatNumber } from '@/i18n/format'

const PRICE = 3_450_000
const CASH_PAYMENTS = [25_000, 35_000] as const
const CASH = CASH_PAYMENTS.reduce((sum, amount) => sum + amount, 0)

export const DEMO = {
  file: 'DEMO-2026-0142',
  building: 'Marina Gate 2',
  unit: 'unit 1804',
  property: 'Marina Gate 2, unit 1804',
  price: PRICE,
  cashPayments: CASH_PAYMENTS,
  cash: CASH,
  bank: PRICE - CASH,
  buyer: 'Demo Holdings Ltd',
  holding: 'Demo Offshore Ltd',
  owners: [
    { name: 'Demo Owner One', share: 60 },
    { name: 'Demo Owner Two', share: 40 },
  ],
  holdingShare: 100,
  seller: 'Demo Seller',
  agent: 'Demo Agent',
  brokerage: 'Demo Realty',
  officer: 'Sara Demo',
  licence: 'DEMO-TL-481207',
  /**
   * The record, oldest first, in the words the compliance console prints.
   * The fingerprint of each row is SHA-256 over the previous fingerprint, a
   * newline, and then the time, who and what joined by newlines.
   */
  spine: [
    { time: '10:24', who: 'Demo Agent', what: 'Buyer link sent to Demo Holdings Ltd' },
    { time: '10:31', who: 'identlayer', what: 'Company identity verified' },
    { time: '10:33', who: 'identlayer', what: 'Owners traced: 60% and 40%, both identified' },
    { time: '10:36', who: 'Demo Holdings Ltd', what: 'Source of funds sent' },
    { time: '10:37', who: 'identlayer', what: 'Screening: no match' },
    { time: '10:42', who: 'Sara Demo', what: 'Decision: proceed' },
    { time: '10:44', who: 'identlayer', what: 'Report draft opened for the officer' },
  ],
  /** The row the visitor may change on the home page, and the time it is changed to. */
  tamper: { row: 3, time: '10:12' },
} as const

export type SpineRow = (typeof DEMO.spine)[number]

/** AED amounts as the site prints them: "3,450,000". */
export const aed = (amount: number) => formatNumber(amount)

/**
 * The demo names and amounts every marketing message may use as
 * placeholders. Three-word names such as "Demo Holdings Ltd" cannot sit in
 * the message files (the sentence-case check reads them as Title Case), and
 * amounts are formatted in code, so both arrive here.
 */
export const DEMO_WORDS = {
  file: DEMO.file,
  property: DEMO.property,
  building: DEMO.building,
  unit: DEMO.unit,
  price: aed(DEMO.price),
  bank: aed(DEMO.bank),
  cash: aed(DEMO.cash),
  cashOne: aed(DEMO.cashPayments[0]),
  cashTwo: aed(DEMO.cashPayments[1]),
  buyer: DEMO.buyer,
  holding: DEMO.holding,
  ownerOne: DEMO.owners[0].name,
  ownerTwo: DEMO.owners[1].name,
  seller: DEMO.seller,
  agent: DEMO.agent,
  brokerage: DEMO.brokerage,
  officer: DEMO.officer,
  licence: DEMO.licence,
} as const
