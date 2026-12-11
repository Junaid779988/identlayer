/**
 * Brief 6.7: an empty state is "one abstract illustration (section 6.9), one
 * sentence on what belongs here, one button to create it". Brief 17: "Empty
 * states invite the next step". The button only makes sense where the person
 * reading can create the record there and then; many lists fill on their own
 * (an agent adds a party, a screening finds a match, a broker shares a file)
 * or must not invite the act at all (a report is raised on a suspicion, never
 * because a list is empty).
 *
 * This lists every `<EmptyState>` in the app (surfaces pass, 10 December
 * 2026) with what its button creates, or why it has none, and fails when one
 * is added, removed, gains or loses its `action`, so the choice is made on
 * purpose each time. Each button that creates is shown only to someone who
 * may create (the page's own `canWrite`, `canManage`, `canPrepare`,
 * `mayPrepare` or `canExport`), and is read-only for everyone else.
 */
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

const src = path.resolve(import.meta.dirname, '..')

function files(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) return files(full)
    return /\.tsx$/.test(entry.name) && !/\.test\.tsx$/.test(entry.name) ? [full] : []
  })
}
const rel = (file: string): string => path.relative(src, file).split(path.sep).join('/')

/** Each `<EmptyState ...>` element's text, up to its end at brace depth zero. */
function elements(source: string): string[] {
  const found: string[] = []
  for (const match of source.matchAll(/<EmptyState\b/g)) {
    let depth = 0
    let index = (match.index ?? 0) + match[0].length
    for (; index < source.length; index++) {
      const char = source[index]
      if (char === '{') depth++
      else if (char === '}') depth--
      else if (depth === 0 && (source.startsWith('/>', index) || char === '>')) break
    }
    found.push(source.slice(match.index, index))
  }
  return found
}

type Entry =
  /** The button creates the record (or opens the form that does, on the same page). */
  | { creates: string }
  /**
   * The empty state's one button is the create form's own toggle, rendered
   * right under it (and centred, `FormDisclosure inEmptyState`), so the page
   * never shows two buttons with the same words. The element has no `action`.
   */
  | { createsBelow: string }
  /** The button gets the person out of a dead end: try again, go home, find the page. */
  | { recovers: string }
  /** No button, and why. */
  | { readOnly: string }

/** `<file>#<n>`: the n-th EmptyState in the file, counted from 0. */
const REGISTER: Record<string, Entry> = {
  // Creates
  'app/app/(main)/deals/page.tsx#0': { creates: 'Start a deal (the new-deal wizard).' },
  'app/app/(main)/page.tsx#0': { creates: 'Start a deal, from the workspace home.' },
  'app/app/(main)/parties/page.tsx#0': { creates: 'Start a deal: a party is added on a deal (not for viewers).' },
  'app/app/(main)/settings/api/page.tsx#0': { createsBelow: '"Make a key", the key form toggle, centred under it (owner or admin, canManage). Kept in one place in the tree so the key shown once survives the list filling.' },
  'app/app/(main)/settings/api/page.tsx#1': { createsBelow: '"Add an endpoint", the endpoint form toggle, centred under it (canManage).' },
  'app/dealer/(sales)/(main)/page.tsx#0': { creates: 'Record a sale.' },
  'app/dealer/officer/(main)/suppliers/page.tsx#0': { createsBelow: '"Open supplier file", in its own section right below (officer or deputy, mayPrepare); a second button with the same words would repeat it.' },
  'app/provider/(staff)/(main)/page.tsx#0': { creates: 'Open an engagement (staff who may write, canWrite).' },
  'components/console/screens/InspectionScreen.tsx#0': { creates: 'Export a pack: jumps to the export form above (only on the canExport branch).' },
  'components/console/screens/TrainingScreen.tsx#1': { creates: 'Add a course: jumps to the course form below (canPrepare).' },
  'components/console/screens/PolicyScreen.tsx#0': { creates: 'Write or upload the policy: jumps to the editor above (canPrepare).' },
  'design-demo/ShellDemo.tsx#1': { creates: 'Style guide example of an empty state with its button.' },
  'design-demo/ShellDemo.tsx#2': { creates: 'Style guide example of an empty state with its button.' },

  // Recovers
  'app/admin/error.tsx#0': { recovers: 'Try again.' },
  'app/app/error.tsx#0': { recovers: 'Try again.' },
  'app/console/error.tsx#0': { recovers: 'Try again.' },
  'app/dealer/(sales)/error.tsx#0': { recovers: 'Try again.' },
  'app/dealer/officer/error.tsx#0': { recovers: 'Try again.' },
  'app/desk/error.tsx#0': { recovers: 'Try again.' },
  'app/developer/error.tsx#0': { recovers: 'Try again.' },
  'components/shell/GlobalErrorBody.tsx#0': { recovers: 'Try again, from the root error page (`app/global-error.tsx` draws this body).' },
  'app/onboarding/error.tsx#0': { recovers: 'Try again.' },
  'app/provider/(staff)/error.tsx#0': { recovers: 'Try again.' },
  'app/provider/officer/error.tsx#0': { recovers: 'Try again.' },
  'app/desk/console/parts.tsx#0': { recovers: 'To the desk queue or the client list, when no client console is open to this officer.' },
  'components/sectors/engagement.tsx#0': { recovers: 'Home, when the engagement workspace is closed for the organisation.' },
  'components/shell/NotFound.tsx#0': { recovers: 'Home, from a 404.' },
  'components/shell/PlannedPage.tsx#0': { recovers: 'Home, from a page not built yet.' },

  // Read-only
  'app/admin/(main)/desks/page.tsx#0': { readOnly: 'A desk is made on an organisation page, not here; the sentence says where.' },
  'app/admin/(main)/page.tsx#0': { readOnly: 'Organisations come from sign-up; the operator does not create them.' },
  'app/app/(main)/settings/api/page.tsx#2': { readOnly: 'Deliveries are sent by the platform when something changes; nobody creates one.' },
  'app/app/(main)/settings/api/page.tsx#3': { readOnly: 'The call log fills when a key is used; nobody creates a call here.' },
  'app/console/(main)/page.tsx#0': { readOnly: 'Waiting on client lists links already out; a link is sent from a deal.' },
  'app/console/(main)/page.tsx#1': { readOnly: 'The queue fills from recorded facts; an officer never creates queue items.' },
  'app/console/(main)/queue/page.tsx#0': { readOnly: 'The queue fills from recorded facts.' },
  'app/dealer/(sales)/(main)/customers/page.tsx#0': { readOnly: 'A customer is added by recording a sale, from the sales home.' },
  'app/dealer/officer/(main)/customers/page.tsx#0': { readOnly: 'Customers come from sales staff recording a sale; the officer does not add them.' },
  'app/dealer/officer/(main)/page.tsx#0': { readOnly: 'A report is raised on a suspicion or drafted by a rule, never invited by an empty list (rule 1 and rule 3).' },
  'app/desk/(main)/console/page.tsx#0': { readOnly: 'Waiting on client lists links already out.' },
  'app/desk/(main)/console/page.tsx#1': { readOnly: "The client's queue fills from recorded facts." },
  'app/desk/(main)/page.tsx#0': { readOnly: 'A client appears when the operator assigns the officer.' },
  'app/desk/(main)/queue/page.tsx#0': { readOnly: 'Closed until the officer is a named officer; nothing to create.' },
  'app/desk/(main)/queue/page.tsx#1': { readOnly: "The desk queue fills from clients' queues." },
  'app/dev/outbox/page.tsx#0': { readOnly: 'Development outbox: mail appears when the app sends it.' },
  'app/developer/(main)/brokers/page.tsx#0': { readOnly: 'Brokers appear when they share a file; the developer cannot create one.' },
  'app/developer/(main)/page.tsx#0': { readOnly: 'Files are shared by brokers after the buyer agrees.' },
  'app/developer/(main)/page.tsx#1': { readOnly: 'No search result; nothing to create.' },
  'app/developer/(main)/projects/page.tsx#0': { readOnly: 'Projects appear from shared files.' },
  'app/provider/officer/(main)/page.tsx#0': { readOnly: 'Engagements are opened by staff, not by the officer.' },
  'components/console/screens/AuditScreen.tsx#0': { readOnly: 'The audit log is evidence; nobody creates an entry by hand (rule 2).' },
  'components/console/screens/CourseScreen.tsx#0': { readOnly: 'People are added under Team in the workspace, by the owner or admin.' },
  'components/console/screens/DecisionsScreen.tsx#0': { readOnly: 'A deal waits for a decision once its parties have sent their details.' },
  'components/console/screens/MatchesScreen.tsx#0': { readOnly: 'Matches come from screening.' },
  'components/console/screens/MonitoringScreen.tsx#0': { readOnly: 'Results come from list changes.' },
  'components/console/screens/PartiesScreen.tsx#0': { readOnly: 'Parties are added by agents on a deal.' },
  'components/console/screens/ReportsScreen.tsx#0': { readOnly: 'A report is raised on a suspicion with the "Raise a report" form, never invited by an empty list (rule 1).' },
  'components/console/screens/RiskScreen.tsx#0': { readOnly: 'A version is made by saving the builder, the whole section above; the sentence points to it.' },
  'components/console/screens/TrainingScreen.tsx#0': { readOnly: 'People are added under Team in the workspace, by the owner or admin.' },
  'components/dealer/parts.tsx#0': { readOnly: 'The dealer workspace is closed for this organisation.' },
  'components/reuse/ReusedIdentities.tsx#0': { readOnly: 'Reuse is the party’s choice at another brokerage.' },
  'design-demo/ShellDemo.tsx#0': { readOnly: 'Style guide example of an empty state that fills on its own.' },
}

function inventory(): Map<string, boolean> {
  const found = new Map<string, boolean>()
  for (const file of [...files(path.join(src, 'app')), ...files(path.join(src, 'components')), ...files(path.join(src, 'design-demo'))]) {
    elements(fs.readFileSync(file, 'utf8')).forEach((element, index) => found.set(`${rel(file)}#${index}`, /\baction=/.test(element)))
  }
  return found
}

describe('empty states (brief 6.7)', () => {
  const found = inventory()

  it('lists every EmptyState in the app, and nothing that is gone', () => {
    expect([...found.keys()].sort()).toEqual(Object.keys(REGISTER).sort())
  })

  it('has a button exactly where the register says one creates or recovers', () => {
    const mismatched = [...found].filter(([key, hasAction]) => {
      const entry = REGISTER[key]
      if (entry === undefined) return false
      return hasAction !== ('creates' in entry || 'recovers' in entry)
    })
    expect(mismatched).toEqual([])
  })

  it('gives a reason for every entry', () => {
    for (const entry of Object.values(REGISTER)) expect(Object.values(entry)[0]?.length ?? 0).toBeGreaterThan(5)
  })

  it('gives the four record lists of this pass a button that creates', () => {
    for (const key of ['app/provider/(staff)/(main)/page.tsx#0', 'components/console/screens/InspectionScreen.tsx#0']) {
      expect(REGISTER[key]).toHaveProperty('creates')
      expect(found.get(key)).toBe(true)
    }
    for (const key of ['app/app/(main)/settings/api/page.tsx#0', 'app/app/(main)/settings/api/page.tsx#1']) expect(REGISTER[key]).toHaveProperty('createsBelow')
    /* The API forms: one toggle each, right after the list or its empty state, centred while the list is empty. */
    const api = fs.readFileSync(path.join(src, 'app/app/(main)/settings/api/page.tsx'), 'utf8')
    expect(api).toContain('{keyCreate(settings.keys.length === 0)}')
    expect(api).toContain('{endpointCreate(settings.endpoints.length === 0)}')
    expect(api.match(/<FormDisclosure /g)?.length).toBe(2)
  })

  it('shows a creating button only to someone who may create', () => {
    const guards: Record<string, RegExp> = {
      'app/provider/(staff)/(main)/page.tsx': /workspace\.canWrite \? \(\s*<Button asChild variant="secondary">\s*<NextLink href="\/provider\/engagements\/new" data-testid="empty-open-engagement"/,
      'components/console/screens/TrainingScreen.tsx': /action=\{view\.canPrepare \? <EmptyStateJump target="add-course"/,
      'components/console/screens/PolicyScreen.tsx': /action=\{view\.canPrepare \? <EmptyStateJump target="editor"/,
    }
    for (const [file, guard] of Object.entries(guards)) expect(fs.readFileSync(path.join(src, file), 'utf8')).toMatch(guard)
    // API settings: the keys and endpoints sections sit inside the canManage branch.
    const api = fs.readFileSync(path.join(src, 'app/app/(main)/settings/api/page.tsx'), 'utf8')
    expect(api.indexOf('!settings.canManage ?')).toBeGreaterThan(-1)
    expect(api.indexOf('!settings.canManage ?')).toBeLessThan(api.indexOf('{keyCreate('))
    // Inspection: the history is rendered after the canExport refusal returns.
    const inspection = fs.readFileSync(path.join(src, 'components/console/screens/InspectionScreen.tsx'), 'utf8')
    expect(inspection.indexOf('if (!view.canExport)')).toBeLessThan(inspection.indexOf('empty-export-pack'))
  })

  it('jumps only to ids that exist on the same page', () => {
    const targets: [string, string, RegExp][] = [
      ['components/console/screens/InspectionScreen.tsx', 'export-pack', /id="export-pack"/],
      ['components/console/screens/TrainingScreen.tsx', 'add-course', /id="add-course"/],
      ['components/console/screens/PolicyScreen.tsx', 'editor', /<Section id="editor"/],
    ]
    for (const [file, target, id] of targets) {
      const source = fs.readFileSync(path.join(src, file), 'utf8')
      expect(source).toContain(`target="${target}"`)
      expect(source).toMatch(id)
    }
  })
})
