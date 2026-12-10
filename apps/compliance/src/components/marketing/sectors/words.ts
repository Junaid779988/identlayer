/**
 * The three sector pages (brief 7.6; docs/site/v2/DIRECTION.md, section
 * 10.12): dealers in precious metals and stones, corporate service providers,
 * and auditors and accountants. One shape for the three, the shape of
 * /real-estate: a rule digest, one chapter per duty, each with its own drawing,
 * and before the chapters a ledger of what a firm in that sector can use today.
 *
 * Pure data. Every name is invented and contains "Demo"; every reference
 * starts DEMO-. Three-word names cannot sit in the message files (the
 * sentence-case check reads them as Title Case), so they arrive here.
 *
 * What a page says is built comes from the build itself: the counts from the
 * sector pack, the services and kinds of work from the pack's scope, the
 * secrecy statements from the reporting path the officer's page reads
 * (engagementReportingPath), and the status of each ledger row from
 * docs/STATUS.md (M12, M13, the seams) and src/config/availability.ts.
 */
import type { SectorPackId } from '@identlayer/core'
import { ROUTES } from '../site/links'

export const SECTOR_KEYS = ['dpms', 'csp', 'auditors'] as const
export type SectorKey = (typeof SECTOR_KEYS)[number]

/**
 * The status words of the ledger, each drawn with its own icon.
 * - inPlace: built and working here, no outside service needed.
 * - demo: built, and opens only for a demo organisation (DEMO_ONLY_WORKSPACES).
 * - seam: written against an outside service that has no account or keys yet.
 * - notConfirmed: the sources read do not settle it; the app says so.
 * - notOffered: a firm cannot sign up for it.
 */
export type LedgerStatus = 'inPlace' | 'demo' | 'seam' | 'notConfirmed' | 'notOffered'

export type SectorPageSpec = {
  key: SectorKey
  pack: SectorPackId
  path: string
  /** The anchor this sector keeps on /coming-next, where the "tell me when it opens" form lives. */
  anchor: string
  /** The chapters, in order. Each has `title`, `rule`, `does` and `notes` under `marketing.sectors.<key>.<chapter>`. */
  chapters: readonly { id: string; notes: readonly string[] }[]
  ledger: readonly { key: string; status: LedgerStatus }[]
}

export const SECTOR_PAGES: Record<SectorKey, SectorPageSpec> = {
  dpms: {
    key: 'dpms',
    pack: 'ae.dpms',
    path: ROUTES.dpms,
    anchor: 'precious-metals-and-stones',
    chapters: [
      { id: 'scope', notes: ['2', '3'] },
      { id: 'parties', notes: ['4', '5'] },
      { id: 'report', notes: ['6', '7'] },
      { id: 'gold', notes: ['8', '9'] },
    ],
    ledger: [
      { key: 'rules', status: 'inPlace' },
      { key: 'sales', status: 'demo' },
      { key: 'officer', status: 'demo' },
      { key: 'suppliers', status: 'demo' },
      { key: 'checks', status: 'seam' },
      /* Open question 40: no source read sets the DPMSR deadline. */
      { key: 'deadline', status: 'notConfirmed' },
      { key: 'signup', status: 'notOffered' },
    ],
  },
  csp: {
    key: 'csp',
    pack: 'ae.csp',
    path: ROUTES.csp,
    anchor: 'corporate-service-providers',
    chapters: [
      { id: 'scope', notes: ['2'] },
      { id: 'nominees', notes: ['3', '4'] },
      { id: 'trusts', notes: ['5'] },
      { id: 'staff', notes: ['6'] },
    ],
    ledger: [
      { key: 'rules', status: 'inPlace' },
      { key: 'staff', status: 'demo' },
      { key: 'officer', status: 'demo' },
      { key: 'checks', status: 'seam' },
      /* Open question 38: AE_CSP_SERVICE_CONTROLS are shown, not evaluated. */
      { key: 'controls', status: 'notConfirmed' },
      { key: 'signup', status: 'notOffered' },
    ],
  },
  auditors: {
    key: 'auditors',
    pack: 'ae.auditors',
    path: ROUTES.auditors,
    anchor: 'auditors-and-accountants',
    chapters: [
      { id: 'scope', notes: ['2', '3'] },
      { id: 'secrecy', notes: ['4', '5', '6'] },
      { id: 'staff', notes: ['7'] },
    ],
    ledger: [
      { key: 'rules', status: 'inPlace' },
      { key: 'staff', status: 'demo' },
      { key: 'officer', status: 'demo' },
      /* Open question 48: AE_AUDITORS_REPORTING_CARVE_OUT, read by the officer, never applied. */
      { key: 'secrecy', status: 'inPlace' },
      { key: 'checks', status: 'seam' },
      /* Open question 50: no sector report in the sources. */
      { key: 'report', status: 'notConfirmed' },
      { key: 'signup', status: 'notOffered' },
    ],
  },
}

/** Dealers: one sale paid partly in cash, the supplier of the gold, and the two people who see the sale. */
export const DPMS_DEMO = {
  sale: 'DEMO-SALE-0418',
  customer: 'Demo Customer Seven',
  supplier: 'Demo Bullion Trading LLC',
  supplierFile: 'DEMO-SUP-0031',
  originCountry: 'United Arab Emirates',
  documents: { proof: 'DEMO-POO-2211', assay: 'DEMO-WA-2212' },
  /** Two cash payments that reach the amount together, and one bank transfer. */
  cash: [30_000, 25_000] as const,
  bank: 12_000,
  staff: 'Karim Demo',
  officer: 'Huda Demo',
} as const

/** Corporate service providers: a client held through a nominee, a trust, and the two people who see the engagement. */
export const CSP_DEMO = {
  engagement: 'DEMO-ENG-0207',
  client: 'Demo Holdings FZE',
  nominee: 'Demo Shareholder Services Ltd',
  owner: 'Demo Owner Eight',
  share: 100,
  trust: 'Demo Family Trust',
  trustee: 'Demo Trustees Ltd',
  settlor: 'Demo Settlor One',
  beneficiaries: ['Demo Beneficiary Two', 'Demo Beneficiary Three'] as const,
  staff: 'Rania Demo',
  officer: 'Yusuf Demo',
} as const

/** Auditors and accountants: one engagement and the two people who see it. */
export const AUDITORS_DEMO = {
  engagement: 'DEMO-ENG-0311',
  client: 'Demo Client Nine',
  staff: 'Faris Demo',
  officer: 'Mona Demo',
} as const

/** The secrecy statements the drawing shows, by id in AE_AUDITORS_REPORTING_CARVE_OUT: the exemption, its limit, and the sector guidance's silence. */
export const SECRECY_SHOWN = ['secrecy.exemption', 'secrecy.cannot_be_invoked_otherwise', 'secrecy.sector_guidance_states_none'] as const

export const sum = (values: readonly number[]) => values.reduce((total, value) => total + value, 0)
export const aed = (value: number) => value.toLocaleString('en-US')
