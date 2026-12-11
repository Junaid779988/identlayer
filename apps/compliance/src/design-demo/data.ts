import type { ChecklistKey, ChecklistPart, RiskLevel, RiskReason, Status } from '@identlayer/ui'
import type { Messages } from './messages'

/** Synthetic content from the brief's wireframes. Every name contains "Demo". */

export type QueueKey = keyof Messages['queue']

export type QueueItem = {
  key: QueueKey
  ref: string
  status: Status
  days: number
  amount: string
  party: string
}

/*
 * The first row is the deal of the record's every-kind spine (RecordKinds.tsx),
 * at the same moment (desk pass): the buyer cleared after the match was called
 * not the same person, the REAR draft ready for the cash payment of AED 60,000,
 * the deal itself in progress, waiting for the officer's call. No other row
 * names unit 1804 (same-moment.test.tsx).
 */
export const QUEUE: readonly QueueItem[] = [
  { key: 'marina', ref: 'DEMO-D-1804', status: 'progress', days: 3, amount: 'AED 3,450,000', party: 'Demo Holdings Ltd' },
  { key: 'creek', ref: 'DEMO-D-0702', status: 'hold', days: 5, amount: 'AED 1,280,000', party: 'Demo Buyer Three' },
  { key: 'palm', ref: 'DEMO-D-0310', status: 'progress', days: 2, amount: 'AED 2,100,000', party: 'Demo Buyer One' },
  { key: 'harbour', ref: 'DEMO-D-0012', status: 'declined', days: 0, amount: 'AED 940,000', party: 'Demo Buyer Two' },
  { key: 'done', ref: 'DEMO-D-2205', status: 'cleared', days: 8, amount: 'AED 2,750,000', party: 'Demo Buyer Four' },
]

export function checklist(t: Messages, done: number): Record<ChecklistKey, ChecklistPart> {
  return {
    identity: { label: t.status.part.identity, done: done >= 1 },
    owners: { label: t.status.part.owners, done: done >= 2 },
    sourceOfFunds: { label: t.status.part.sourceOfFunds, done: done >= 3 },
    screening: { label: t.status.part.screening, done: done >= 4 },
  }
}

/** Evidence ids on the record demo's file spine, so risk reasons link to real anchors. */
const REASON_TARGETS: Record<RiskLevel, readonly string[]> = {
  low: ['identity', 'screening', 'upload'],
  medium: ['match', 'identity', 'upload'],
  high: ['match', 'upload', 'identity'],
}

export function riskReasons(t: Messages, level: RiskLevel): RiskReason[] {
  return t.status.reasons[level].map((text, index) => ({
    id: `${level}-${index}`,
    text,
    href: `#evidence-${REASON_TARGETS[level][index] ?? 'match'}`,
  }))
}

export const HASHES = {
  decision: '5c7e21b90f4a8d36e1b2c3d4a5f60718293a4b5c6d7e8f9012a3b4c5d6e7f809',
  match: 'a91f03c27be4d5108c6f2a3b9d0e1f4a5b6c7d8e9f0a1b2c3d4e5f6a7b8c9d0e',
  screening: '3d8b6f1e0a9c4b27d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b1c2d3e4f5a6b7c8',
  upload: 'e40a7c9d1b2f38465a6b7c8d9e0f1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f',
  identity: '7f2c5a8e4d1b09637a8b9c0d1e2f3a4b5c6d7e8f9a0b1c2d3e4f5a6b7c8d9e0f',
  link: '0b6d9e3fa2c81574b9c0d1e2f3a4b5c6d7e8f9a0b1c2d3e4f5a6b7c8d9e0f1a2',
  /* The spine of every entry kind (RecordKinds): its own entries, so its own fingerprints (spine-hashes.test.tsx). */
  matchDecision: '88608005e90b3e79575759d15068bb279df91c615f40d7bf26b674108dafafc7',
  report: '6030d77c475d6a32d97c2e1a4e86d1cf9791718f8a006ad0d5de4332a13cb089',
  share: '8ff35e7d1d027d7e0d5adb86e67f9d5b6d5db146492ffe3c41f37ec9a7322809',
} as const
