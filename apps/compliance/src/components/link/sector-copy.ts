/**
 * The link flow's words for the organisation's sector (sector pass, 11 December 2026).
 *
 * `link.json` is written for real estate ("your broker", "a property sale").
 * A dealer's customer, a corporate service provider's client and an
 * accountant's client receive the same /l/<token> flow, so the page reads the
 * organisation's sector pack and lays its sector's own keys
 * (`link.sectors.dpms`, `csp`, `auditors`) over the base before anything is
 * sent to the browser. The other sectors' words never travel: the copy handed
 * to the flow has no `sectors` key.
 *
 * Every "UAE law requires" in a sector's keys rests on a rule its pack cites:
 *  - identity: the pack's identity check (FL-051, Federal Decree-Law No. 10 of
 *    2025 art. 19(1)(b)) within the pack's scope rule: ER-016 for dealers
 *    (a cash deal, or linked deals, of the pack's `thresholdAed` or more;
 *    DP-002 says the amount is no exemption), ER-019 for company and trust
 *    service providers (the five named services), ER-018 for accountants
 *    (handling a customer's funds, accounts or transactions);
 *  - owners: the pack's beneficial ownership check (ER-055); for a trust
 *    (`whyTrust`, trusts pass), the pack's arrangement_parties check (ER-058);
 *  - money: guidance, never "law": DP-093 (dealers, in line with the risk),
 *    TC-021 (company and trust service providers), AA-065 (accountants).
 * `{scopeAmount}` is filled here from the dealer pack's scope rule, so no
 * amount is written in the copy.
 *
 * The developer share choice is real estate only (developers receive buyer
 * files from brokerages, brief 7.4), so its words are emptied for the others
 * and the consent screen does not show it.
 */
import { getSectorPack, type SectorPackId } from '@identlayer/core'
import { formatNumber } from '../../i18n/format'
import type { Messages } from '../../i18n/messages'

export type LinkMessages = Messages['link']
export type LinkSectorKey = keyof LinkMessages['sectors']

/** The pack's key under `link.sectors`, or null for real estate, whose words are the base. */
export const LINK_SECTOR_KEY: Record<SectorPackId, LinkSectorKey | null> = {
  'ae.real_estate': null,
  'ae.dpms': 'dpms',
  'ae.csp': 'csp',
  'ae.auditors': 'auditors',
}

type Plain = Record<string, unknown>
const isPlain = (value: unknown): value is Plain => typeof value === 'object' && value !== null && !Array.isArray(value)

/** `base` with every string `over` holds put in its place. Keys `over` does not hold are kept. */
function layer<T>(base: T, over: unknown): T {
  if (!isPlain(base) || !isPlain(over)) return (typeof over === typeof base ? over : base) as T
  const out: Plain = { ...base }
  for (const [key, value] of Object.entries(over)) out[key] = key in base ? layer(base[key], value) : value
  return out as T
}

/** Fills one placeholder in every string of a copy tree. */
function fillAll<T>(tree: T, name: string, value: string): T {
  if (typeof tree === 'string') return tree.split(`{${name}}`).join(value) as T
  if (!isPlain(tree)) return tree
  return Object.fromEntries(Object.entries(tree).map(([key, item]) => [key, fillAll(item, name, value)])) as T
}

/** "AED 55,000": the amount at which the dealer pack's scope rule (ER-016) brings a dealer under the rules. */
export function dealerScopeAmount(): string {
  const rule = getSectorPack('ae.dpms').scope.find((item) => item.thresholdAed !== null)
  if (rule === undefined || rule.thresholdAed === null) throw new Error('The dealer pack has no scope amount')
  return `AED ${formatNumber(rule.thresholdAed)}`
}

/** True only where buyer files go to developers: real estate. */
export function developerShareFor(packId: SectorPackId): boolean {
  return packId === 'ae.real_estate'
}

/** The link flow's copy for an organisation of this sector, without any sector's own keys. */
export function linkCopyFor(packId: SectorPackId, messages: LinkMessages) {
  const { sectors, ...base } = messages
  const key = LINK_SECTOR_KEY[packId]
  if (key === null) return base
  let copy = layer(base, sectors[key])
  copy = fillAll(copy, 'scopeAmount', dealerScopeAmount())
  if (!developerShareFor(packId)) copy = { ...copy, consent: { ...copy.consent, shareTitle: '', share: '', shareHint: '' } }
  return copy
}

export type LinkCopy = ReturnType<typeof linkCopyFor>
