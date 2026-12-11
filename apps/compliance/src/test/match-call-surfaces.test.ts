/**
 * Every surface that displays a screening match call, and how each reads the
 * call's standing (calls pass, 11 December 2026). A call on a list entry that
 * has since changed must read "Needs a new call" everywhere, with the earlier
 * call kept visible, from one reading: callStandingOf (server/usecases/
 * _facts.ts) over core matchCallStanding on the server, callStandingView
 * (components/console/callStanding.ts) on screen.
 *
 * The test finds every source file that touches a call (draws one, reads the
 * stored calls, or reads a call's standing) and fails on one not listed in
 * SURFACES, so a new surface has to say how it shows the standing. Each listed
 * file must contain the markers its entry names.
 *
 * Which pages draw the shared screens: the console (brokerage, and a provider
 * through the same screens and CONSOLE_ROUTES), the desk's client console
 * (/desk/console, the same screens) and the dealer officer's customer and
 * supplier files. APP_ROUTES below holds each page to the screen it mounts.
 *
 * The engine half (canProceed and the sanctions reports read the earlier call
 * until a new one is made) is question 270 and is listed as such.
 */
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { callStandingView } from '../components/console/callStanding'

const SRC = path.resolve(import.meta.dirname, '..')

type Surface = { where: string; markers: string[]; why: string }

/** Every file that touches a match call, keyed by its path under src. */
const SURFACES: Record<string, Surface> = {
  'components/console/screens/MatchesScreen.tsx': { where: 'console, desk and provider match list (waiting and decided, cards and table)', markers: ['callStandingView', "review.earlierCall"], why: 'draws the call and its standing' },
  'components/console/screens/PartyScreen.tsx': { where: 'console, desk and provider party page, screening section', markers: ['callStandingView', 'CallStandingState'], why: 'draws the call and its standing' },
  'components/console/screens/MatchScreen.tsx': { where: 'console, desk and provider match review', markers: ['callStandingView', "review.earlierCall", 'call-standing'], why: 'draws the call, its standing and the call history' },
  'components/dealer/officer.tsx': { where: 'dealer customer file and supplier file (DealerMatchList)', markers: ['callStandingView', 'CallStandingState'], why: 'draws the call and its standing' },
  'components/console/CallStandingState.tsx': { where: 'shared row state', markers: ['review.earlierCall'], why: 'the row drawing the party page and dealer files share' },
  'components/console/callStanding.ts': { where: 'shared reading', markers: ['needs_new_call'], why: 'the one on-screen reading' },
  'components/inspection/parts.tsx': { where: 'inspection pack preview', markers: ['matchCallsNeedingNewCall'], why: 'counts calls and those needing a new call' },
  'design-demo/StatusSection.tsx': { where: '/design catalogue', markers: ['MatchState'], why: 'draws the four states with no record behind them: no standing to read' },
  'server/usecases/_facts.ts': { where: 'matchesFor, needsCall, callStandingOf', markers: ['export async function callStandingOf', 'matchCallStanding'], why: 'the one server reading' },
  'server/usecases/matchesForOfficer.ts': { where: 'match list, party page and review data', markers: ['callStandingOf', 'matchCallStanding'], why: 'returns `standing` and each history call with its list version' },
  'server/usecases/_dealer.ts': { where: 'dealer file rows (dealerMatchRows)', markers: ['callStandingOf'], why: 'returns `standing` on each row' },
  'server/usecases/inspection.ts': { where: 'inspection pack (index, preview, PDF and party files)', markers: ['callStandingOf', 'entryChangedSince', 'needsNewCallLine'], why: 'exports every call with whether its entry changed since' },
  'server/usecases/monitoringForOfficer.ts': { where: 'monitoring rescreen rows', markers: ['compareRescreen'], why: 'counts changed matches by the same entry hash rule (core applyPriorDecisions, which matchCallStanding agrees with); draws no call' },
  'server/usecases/_riskEvidence.ts': { where: 'risk reason links', markers: ['matchDecisions.get'], why: 'turns a call into a link to its review; draws no call' },
  'server/system.ts': { where: 'engine facts (sanctions decisions for canProceed)', markers: ['matchDecisions.list'], why: 'question 270: the engine still reads the earlier call until a new one' },
}

/** Which page mounts which surface, so each place a call is shown is named. */
const APP_ROUTES: Record<string, string> = {
  'app/console/(main)/matches/page.tsx': 'MatchesScreen',
  'app/console/(detail)/parties/[id]/page.tsx': 'PartyScreen',
  'app/console/(detail)/matches/[partyId]/[reference]/page.tsx': 'MatchScreen',
  'app/desk/(main)/console/matches/page.tsx': 'MatchesScreen',
  'app/desk/console/parties/[id]/page.tsx': 'PartyScreen',
  'app/desk/console/matches/[partyId]/[reference]/page.tsx': 'MatchScreen',
  'app/dealer/officer/customers/[id]/page.tsx': 'DealerMatchList',
  'app/dealer/officer/suppliers/[id]/page.tsx': 'DealerMatchList',
}

/** What marks a file as touching a call. */
const TOUCHES = /matches\.call\.|\bMatchState\b|matchStatus\[|matchDecisions\.(list|get|insert)|callStandingOf|callStandingView|matchCallsNeedingNewCall|CallStandingState|matchCallStanding/

function walk(dir: string, found: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) walk(full, found)
    else if (/\.(ts|tsx)$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) && !full.includes(`${path.sep}test${path.sep}`)) found.push(full)
  }
  return found
}

describe('every surface that shows a match call reads its standing one way (calls pass)', () => {
  it('lists every file that touches a call, and no file that does not', () => {
    const touching = walk(SRC)
      .filter((file) => TOUCHES.test(fs.readFileSync(file, 'utf8')))
      .map((file) => path.relative(SRC, file).split(path.sep).join('/'))
      .filter((file) => !file.startsWith('messages/'))
      .sort()
    expect(touching).toEqual(Object.keys(SURFACES).sort())
  })

  it.each(Object.entries(SURFACES))('%s holds its markers', (file, surface) => {
    const text = fs.readFileSync(path.join(SRC, file), 'utf8')
    for (const marker of surface.markers) expect(text, `${file} (${surface.where})`).toContain(marker)
  })

  it.each(Object.entries(APP_ROUTES))('%s mounts %s', (file, screen) => {
    expect(fs.readFileSync(path.join(SRC, file), 'utf8')).toContain(screen)
  })

  it('no surface draws the latest call straight from the record: it goes through callStandingView (history rows name each call as made)', () => {
    const byHand = Object.keys(SURFACES).filter((file) => /\.tsx$/.test(file) && /matches\.call\.\$\{match\.decision/.test(fs.readFileSync(path.join(SRC, file), 'utf8')))
    expect(byHand).toEqual([])
  })
})

describe('callStandingView', () => {
  it('waits with no call', () => {
    expect(callStandingView({ state: 'none' }, null)).toEqual({ state: 'waiting', label: 'review.waiting', earlierCall: null, waiting: true })
  })
  it('shows the call in force', () => {
    expect(callStandingView({ state: 'in_force' }, 'partial')).toEqual({ state: 'partial', label: 'matches.call.partial', earlierCall: null, waiting: false })
  })
  it('reads "needs a new call" on a changed entry and keeps the earlier call visible', () => {
    expect(callStandingView({ state: 'needs_new_call' }, 'false_positive')).toEqual({ state: 'waiting', label: 'review.needsNewCall', earlierCall: 'false_positive', waiting: true })
    expect(callStandingView({ state: 'needs_new_call' }, 'confirmed').earlierCall).toBe('confirmed')
  })
})
