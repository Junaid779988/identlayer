/**
 * The one deal every marketing graphic tells. All of it is made up: names
 * contain "Demo" and identifiers start with DEMO- (ground rule 5). This is
 * data, not copy, so it lives here and not in the message files. Labels
 * around it come from src/messages/en/marketing.json.
 */
import { formatNumber } from '@/i18n/format'

export const DEMO = {
  property: 'Marina Gate 2, unit 1804',
  price: formatNumber(3_450_000),
  bank: formatNumber(3_390_000),
  cash: formatNumber(60_000),
  buyer: 'Demo Holdings Ltd',
  holding: 'Demo Offshore Ltd',
  owners: [
    { name: 'Demo Owner One', share: '60%' },
    { name: 'Demo Owner Two', share: '40%' },
  ],
  holdingShare: '100%',
  seller: 'Demo Seller',
  agent: 'Demo Agent',
  officer: 'Sara Demo',
  brokerage: 'Demo Realty',
  licence: 'DEMO-TL-481207',
  passport: 'DEMO-P7731942',
  decidedAt: '10:42',
  exportedOn: '9 December 2026',
  /** The record hash typed at the end of the film: three lines of 24, 24 and 16 characters. */
  recordHash: ['9f2c41e7 a05b6d38 c1e47f92', '0b3ad615 5e08c7f2 4d91b36a', '8207fe5c 13d49a6b'],
  /** File spine, oldest first. `who` and `what` are message keys under graphics.spine. */
  spine: [
    { time: '10:24', who: 'agent', what: 'linkSent', hash: '5d02e8b1' },
    { time: '10:31', who: 'system', what: 'identity', hash: '4c1e9a07' },
    { time: '10:33', who: 'system', what: 'owners', hash: 'b07d52e1' },
    { time: '10:36', who: 'buyer', what: 'funds', hash: '9f3a6c44' },
    { time: '10:37', who: 'system', what: 'screening', hash: 'e2085b9d' },
    { time: '10:42', who: 'officer', what: 'decision', hash: '71ac0f3e', decision: true },
    { time: '10:44', who: 'systemOfficer', what: 'report', hash: '0d5e72c9' },
  ],
  /** Inspection pack parts. `key` is a message key under graphics.pack.rows. */
  pack: [
    { key: 'deals', hash: '3d9e41b7' },
    { key: 'parties', hash: '71ac0f3e' },
    { key: 'screening', hash: 'e2085b9d' },
    { key: 'decisions', hash: 'a6f20c58' },
    { key: 'reports', hash: '0d5e72c9' },
    { key: 'access', hash: 'c48a17f2' },
  ],
} as const

export type SpineWho = (typeof DEMO.spine)[number]['who']
export type SpineWhat = (typeof DEMO.spine)[number]['what']
export type PackKey = (typeof DEMO.pack)[number]['key']
