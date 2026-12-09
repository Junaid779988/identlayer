/** Which of the four people wrote an entry of the record, and where a time sits on the clock. Pure. */
import { DEMO } from '../graphics/demo'

export type Lane = 'agent' | 'buyer' | 'identlayer' | 'officer'

export function laneOf(who: string): Lane {
  if (who === DEMO.agent) return 'agent'
  if (who === DEMO.buyer) return 'buyer'
  if (who === DEMO.officer) return 'officer'
  return 'identlayer'
}

/** "10:42" to minutes after midnight. */
export function minutes(time: string): number {
  const [hours = 0, mins = 0] = time.split(':').map(Number)
  return hours * 60 + mins
}
