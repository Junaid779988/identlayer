/**
 * The managed desk officer's standing on the team page as a status pill:
 * icon plus label (CLAUDE.md, Design: "Status is icon plus label, never
 * colour alone"; brief 6.7, StatusPill), with the sentence that says who
 * decides meanwhile kept beneath it (checks pass, 11 December 2026). Before,
 * the standing was the sentence alone.
 *
 * Words live in messages/en/workspace.json under `team.desk.pill`; the
 * sentence under `team.desk.standing`. `returned` is the platform team's
 * return of the latest upload (deskOfficerForOwner's `returned`).
 */
import type { Status } from '@identlayer/ui'
import type { DeskOfficerForOwner } from '@/server/usecases'

export type DeskOfficerStanding = DeskOfficerForOwner['approval'] | 'returned'

/** One pill per standing. Only `approved` lets the desk officer decide; `waiting` is the platform check under way. */
export const DESK_OFFICER_PILL: Record<DeskOfficerStanding, Status> = {
  approved: 'cleared',
  waiting: 'progress',
  not_recorded: 'hold',
  other_waiting: 'hold',
  none: 'hold',
  returned: 'declined',
}

export function deskOfficerStanding(view: Pick<DeskOfficerForOwner, 'approval' | 'returned'>): DeskOfficerStanding {
  return view.returned ? 'returned' : view.approval
}
