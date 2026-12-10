/**
 * A party's checklist for the progress ring (brief 6.7: "party checklist
 * progress on index cards: identity, owners, source of funds, screening"),
 * read from the engine's CDD result. Each required check of the pack belongs
 * to one of the four parts by its kind; a part is done when none of its
 * checks has a missing item, open when one has, and not needed when the pack
 * asks no check of that part for this kind of party (an individual has no
 * owners to trace). Console pass, 10 December 2026.
 */
import type { RequiredCheck, RequiredCheckSpec } from '../sectors/types'
import type { MissingItem } from './cdd'

export type ChecklistPartKey = 'identity' | 'owners' | 'sourceOfFunds' | 'screening'
export type ChecklistPartState = 'done' | 'open' | 'not_needed'

/** Which part each kind of required check counts towards. */
export const CHECKLIST_PART_OF: Readonly<Record<RequiredCheckSpec['kind'], ChecklistPartKey>> = {
  identity_verification: 'identity',
  representative_verification: 'identity',
  beneficial_ownership: 'owners',
  senior_managing_official: 'owners',
  nominee_disclosure: 'owners',
  arrangement_parties: 'owners',
  source_of_funds: 'sourceOfFunds',
  source_of_wealth: 'sourceOfFunds',
  sanctions_screening: 'screening',
}

export function partyChecklist(checks: readonly RequiredCheck[], missing: readonly Pick<MissingItem, 'checkId'>[]): Record<ChecklistPartKey, ChecklistPartState> {
  const state: Record<ChecklistPartKey, ChecklistPartState> = { identity: 'not_needed', owners: 'not_needed', sourceOfFunds: 'not_needed', screening: 'not_needed' }
  const open = new Set(missing.map((item) => item.checkId))
  for (const check of checks) {
    const part = CHECKLIST_PART_OF[check.spec.kind]
    if (open.has(check.id)) state[part] = 'open'
    else if (state[part] === 'not_needed') state[part] = 'done'
  }
  return state
}
