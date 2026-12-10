import type { ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import * as ui from './index'
import type { ColumnDef } from '@tanstack/react-table'

const html = (node: ReactElement) => renderToStaticMarkup(node)

describe('cards', () => {
  it('index card carries a sector tab at the leading inset', () => {
    const out = html(
      <ui.IndexCard tab="Buyer file" sector="lagoon" selected>
        Demo Holdings Ltd
      </ui.IndexCard>,
    )
    expect(out).toContain('Buyer file')
    expect(out).toContain('bg-lagoon-100')
    expect(out).toContain('text-lagoon-700')
    expect(out).toContain('start-[var(--tab-inset)]')
    expect(out).toContain('rounded-index')
    expect(out).toContain('outline-cobalt-500')
  })
  it('every sector has a tab style', () => {
    for (const sector of ui.SECTORS) {
      expect(html(<ui.IndexTab sector={sector}>x</ui.IndexTab>)).toContain(`bg-${sector}-100`)
    }
  })
  it('summary card shows a tabular figure on a tint with no border', () => {
    const out = html(<ui.SummaryCard tone="hold" label="Due today" figure={3} note="2 partial matches" />)
    expect(out).toContain('bg-hold-50')
    expect(out).toContain('text-figure')
    expect(out).toContain('tabular-nums')
    expect(out).not.toContain('border')
  })
  it('decision card renders its two actions', () => {
    const out = html(
      <ui.DecisionCard
        title="Decide on this buyer"
        primaryAction={<ui.Button>Record decision</ui.Button>}
        secondaryAction={<ui.Button variant="secondary">Ask for more</ui.Button>}
      />,
    )
    expect(out).toContain('bg-cobalt-50')
    expect(out.match(/<button/g)?.length).toBe(2)
  })
  it('row, evidence and floating cards render', () => {
    expect(html(<ui.RowCard status="hold" statusLabel="On hold">row</ui.RowCard>)).toContain('bg-hold-500')
    expect(html(<ui.EvidenceCard>e</ui.EvidenceCard>)).toContain('rounded-evidence')
    expect(html(<ui.FloatingLayer>f</ui.FloatingLayer>)).toContain('shadow-floating')
  })
})

describe('controls', () => {
  it('button variants, loading and disabled', () => {
    expect(html(<ui.Button>Send link</ui.Button>)).toContain('bg-cobalt-600')
    const loading = html(
      <ui.Button loading loadingLabel="Sending link">
        Send link
      </ui.Button>,
    )
    expect(loading).toContain('aria-busy="true"')
    expect(loading).toContain('Sending link')
    expect(html(<ui.Button disabled>Send link</ui.Button>)).toContain('disabled=""')
    for (const variant of ['primary', 'brand', 'secondary', 'quiet', 'destructive-quiet'] as const) {
      expect(html(<ui.Button variant={variant}>x</ui.Button>)).toContain(`data-variant="${variant}"`)
    }
    expect(
      html(
        <ui.Button asChild>
          <a href="/deals/new">New deal</a>
        </ui.Button>,
      ),
    ).toMatch(/^<a [^>]*href="\/deals\/new"/)
  })
  it('small buttons are drawn 32px tall and take touches on a 44px area, on every pointer', () => {
    const small = html(
      <ui.Button size="sm" variant="quiet">
        Edit
      </ui.Button>,
    )
    expect(small).toContain('data-size="sm"')
    expect(small).toMatch(/class="[^"]*\bh-8\b/)
    expect(small).toMatch(/class="[^"]*\brelative\b/)
    expect(small).toMatch(/class="[^"]*after:absolute after:inset-x-0 after:top-1\/2 after:h-11 after:-translate-y-1\/2/)
    /* Its look does not grow on a phone: the area does the work. */
    expect(small).not.toContain('min-h-11')
    const asLink = html(
      <ui.Button size="sm" variant="quiet" asChild>
        <a href="/deals">Deals</a>
      </ui.Button>,
    )
    expect(asLink).toMatch(/^<a [^>]*class="[^"]*after:h-11/)
    /* The other sizes keep growing to 44px on coarse pointers. */
    expect(html(<ui.Button>Send link</ui.Button>)).toContain('[@media(pointer:coarse)]:min-h-11')
    const icon = html(
      <ui.IconButton label="Copy reference" size="sm">
        c
      </ui.IconButton>,
    )
    expect(icon).toMatch(/class="[^"]*\brelative size-8 after:absolute after:start-1\/2 after:top-1\/2 after:size-11/)
    expect(icon).not.toContain('min-h-11')
  })
  it('field wires label, hint and error to the input', () => {
    const out = html(
      <ui.Field label="Passport number" hint="As printed on the photo page." error="Enter the number without spaces.">
        <ui.Input mono />
      </ui.Field>,
    )
    const id = /<label[^>]*for="([^"]+)"/.exec(out)?.[1]
    expect(id).toBeTruthy()
    expect(out).toContain(`<input id="${id}"`)
    expect(out).toContain('aria-invalid="true"')
    const describedBy = /aria-describedby="([^"]+)"/.exec(out)?.[1]?.split(' ') ?? []
    expect(describedBy).toHaveLength(2)
    for (const ref of describedBy) expect(out).toContain(`id="${ref}"`)
    expect(out).toContain('Enter the number without spaces.')
  })
  it('other controls render', () => {
    const out = html(
      <div>
        <ui.Field label="Notes">
          <ui.Textarea />
        </ui.Field>
        <ui.Field label="Nationality">
          <ui.Select placeholder="Choose a country" options={[{ value: 'ae', label: 'United Arab Emirates' }]} />
        </ui.Field>
        <ui.Checkbox label="I agree" hint="You can withdraw later." />
        <ui.Field group label="Buyer type">
          <ui.RadioGroup defaultValue="person" options={[{ value: 'person', label: 'A person' }, { value: 'company', label: 'A company' }]} />
        </ui.Field>
        <ui.Switch label="Dense mode" />
        <ui.Link href="#evidence-1">Partial match on the UN list</ui.Link>
      </div>,
    )
    expect(out).toContain('<textarea')
    expect(out).toContain('role="combobox"')
    expect(out).toContain('role="checkbox"')
    expect(out).toContain('role="radiogroup"')
    expect(out).toContain('role="switch"')
    expect(out).toContain('<legend')
  })
})

describe('status and record components', () => {
  it('status pill always has an icon and a label', () => {
    for (const status of ui.STATUSES) {
      const out = html(<ui.StatusPill status={status} label={`label-${status}`} />)
      expect(out).toContain('<svg')
      expect(out).toContain(`label-${status}`)
    }
    expect(html(<ui.StatusPill status="progress" label="In progress" />)).toContain('bg-cobalt-50')
  })
  it('match state names the call with icon plus label, and keeps check-circle for a call that clears', () => {
    const icons = new Map<string, string>()
    for (const state of ui.MATCH_STATES) {
      const out = html(<ui.MatchState state={state} label={`label-${state}`} />)
      expect(out).toContain(`data-match-state="${state}"`)
      expect(out).toContain(`data-status="${ui.matchStatus[state]}"`)
      expect(out).toContain(`label-${state}`)
      expect(out).toContain('stroke-width="1.75"')
      icons.set(state, /lucide-([a-z-]+)/.exec(out)?.[1] ?? '')
    }
    /* Brief 6.3: check-circle is Cleared's icon. Only "not the same person", which clears the match, carries it. */
    expect([...icons].filter(([, icon]) => icon.includes('check')).map(([state]) => state)).toEqual(['false_positive'])
    expect(new Set(icons.values()).size).toBe(ui.MATCH_STATES.length)
  })
  it('risk meter fills one segment and shows at most three reasons as links', () => {
    const reasons = [1, 2, 3, 4].map((n) => ({ id: `r${n}`, text: `Reason ${n}`, href: `#evidence-${n}` }))
    const out = html(
      <ui.RiskMeter level="medium" labels={{ low: 'Low', medium: 'Medium', high: 'High' }} summary="Risk: medium" reasons={reasons} />,
    )
    expect(out).toContain('bg-hold-500')
    expect(out).not.toContain('bg-cleared-500')
    expect(out).not.toContain('bg-declined-500')
    expect(out.match(/<a /g)?.length).toBe(3)
    expect(out).not.toContain('Reason 4')
  })
  it('risk meter links each reason to its record, and says when a link opens the factor instead', () => {
    const out = html(
      <ui.RiskMeter
        level="high"
        labels={{ low: 'Low', medium: 'Medium', high: 'High' }}
        summary="Risk: high"
        reasons={[
          { id: 'cash', text: 'Paid in cash', href: '/deal#payment-1', evidence: 'payment' },
          { id: 'channel', text: 'Not met in person', href: '#factor-channel', evidence: 'factor', note: 'No single record' },
        ]}
      />,
    )
    expect(out).toContain('href="/deal#payment-1"')
    expect(out).toContain('data-evidence="payment"')
    expect(out).toContain('href="#factor-channel"')
    expect(out).toContain('data-evidence="factor"')
    expect(out.match(/No single record/g)?.length).toBe(1)
  })
  it('file spine lists newest first with short hashes', () => {
    const out = html(
      <ui.FileSpine
        label="File spine"
        expandHashLabel="Show full hash"
        collapseHashLabel="Show short hash"
        entries={[
          { id: 'old', at: '2026-03-02T09:58:00Z', timeLabel: '09:58', actor: 'Demo Agent', summary: 'Link sent', hash: 'b'.repeat(64) },
          { id: 'new', at: '2026-03-02T10:42:00Z', timeLabel: '10:42', actor: 'System', summary: 'Partial match', hash: 'a91f03c2' + 'c'.repeat(56) },
        ]}
      />,
    )
    expect(out.indexOf('Partial match')).toBeLessThan(out.indexOf('Link sent'))
    expect(out).toContain('>a91f03c2<')
    expect(out).not.toContain('a91f03c2c')
    expect(out).toContain('aria-expanded="false"')
    expect(out).toContain('border-s')
    expect(out).not.toContain('il-spine-in"')
  })
  it('progress ring draws four parts', () => {
    const out = html(
      <ui.ProgressRing
        summary="2 of 4 checks complete"
        showList
        parts={{
          identity: { label: 'Identity', done: true },
          owners: { label: 'Owners', done: true },
          sourceOfFunds: { label: 'Source of funds', done: false },
          screening: { label: 'Screening', done: false },
        }}
      />,
    )
    expect(out.match(/<circle/g)?.length).toBeGreaterThanOrEqual(4)
    expect(out.match(/var\(--cobalt-500\)/g)?.length).toBe(2)
    expect(out).toContain('Source of funds')
  })
  it('progress ring leaves a part that is not needed undrawn and unfilled', () => {
    const none = html(
      <ui.ProgressRing
        summary="0 of 3 checks done"
        showList
        parts={{
          identity: { label: 'Identity', done: false },
          owners: { label: 'Owners: not needed', done: true, notNeeded: true },
          sourceOfFunds: { label: 'Source of funds', done: false },
          screening: { label: 'Screening', done: false },
        }}
      />,
    )
    /* No step done: no cobalt arc at all, three quarters drawn, the fourth left out. */
    expect(none).not.toContain('var(--cobalt-500)')
    expect(none.match(/data-part=/g)?.length).toBe(3)
    expect(none).not.toContain('data-part="owners"')
    expect(none).toContain('data-not-needed="true"')
    expect(none).toContain('lucide-circle-minus')
    expect(none).not.toContain('lucide-circle-check')
    expect(none).toMatch(/>0<\/span>/)
    const all = html(
      <ui.ProgressRing
        summary="3 of 3 checks done"
        parts={{
          identity: { label: 'Identity', done: true },
          owners: { label: 'Owners', done: false, notNeeded: true },
          sourceOfFunds: { label: 'Source of funds', done: true },
          screening: { label: 'Screening', done: true },
        }}
      />,
    )
    expect(all.match(/var\(--cobalt-500\)/g)?.length).toBe(3)
    expect(all).toMatch(/>3<\/span>/)
  })
  it('stepper marks the current step', () => {
    const out = html(
      <ui.Stepper
        label="Progress"
        positionLabel="Step 2 of 4"
        current={1}
        steps={['Welcome', 'Identity', 'Owners', 'Funds'].map((label) => ({ id: label, label }))}
      />,
    )
    expect(out.match(/aria-current="step"/g)?.length).toBe(1)
    expect(out.match(/data-state="done"/g)?.length).toBe(1)
    expect(out.match(/data-state="upcoming"/g)?.length).toBe(2)
  })
  it('deadline chip changes tone', () => {
    expect(html(<ui.DeadlineChip businessDaysRemaining={5} label="5 business days" />)).toContain('data-tone="calm"')
    expect(html(<ui.DeadlineChip businessDaysRemaining={2} label="2 business days" />)).toContain('bg-hold-50')
    expect(html(<ui.DeadlineChip businessDaysRemaining={0} label="Due today" />)).toContain('bg-declined-50')
  })
  it('upload tile is a button with hints', () => {
    const out = html(
      <ui.UploadTile title="Drop a file here or choose one" hint="PDF, JPG or PNG, up to 10 MB" removeLabel={(n) => `Remove ${n}`} accept=".pdf,image/*" />,
    )
    expect(out).toContain('border-dashed')
    expect(out).toContain('bg-mist')
    expect(out).toContain('<button')
    expect(out).toContain('type="file"')
  })
  it('empty state and illustrations render without gradients', () => {
    for (const name of Object.keys(ui.illustrations) as ui.IllustrationName[]) {
      const Illustration = ui.illustrations[name]
      const out = html(<Illustration />)
      expect(out).toContain('<svg')
      expect(out).not.toMatch(/gradient/i)
      expect(out).toContain('aria-hidden="true"')
    }
    const out = html(
      <ui.EmptyState
        illustration={<ui.FilesIllustration />}
        message="No deals yet. Start one and send your first buyer link."
        action={<ui.Button>New deal</ui.Button>}
      />,
    )
    expect(out.match(/<button/g)?.length).toBe(1)
  })
  it('completion check has a name', () => {
    expect(html(<ui.CompletionCheck label="Submitted" />)).toContain('aria-label="Submitted"')
  })
})

describe('data table', () => {
  type Row = { id: string; unit: string; amount: number }
  const columns: ColumnDef<Row>[] = [
    { accessorKey: 'id', header: 'Reference', meta: { mono: true } satisfies ui.DataTableColumnMeta },
    { accessorKey: 'unit', header: 'Unit', enableSorting: false },
    { accessorKey: 'amount', header: 'Amount', meta: { mono: true, align: 'end' } satisfies ui.DataTableColumnMeta },
  ]
  const data: Row[] = [
    { id: 'DEMO-002', unit: 'Creek Vista 702', amount: 60000 },
    { id: 'DEMO-001', unit: 'Marina Gate 1804', amount: 3450000 },
  ]
  const labels = { sort: 'Sort', sortedAscending: 'Sorted ascending', sortedDescending: 'Sorted descending' }
  it('sorts and marks the sorted header', () => {
    const out = html(
      <ui.DataTable caption="Deals" data={data} columns={columns} labels={labels} initialSorting={[{ id: 'amount', desc: true }]} />,
    )
    expect(out.indexOf('DEMO-001')).toBeLessThan(out.indexOf('DEMO-002'))
    expect(out).toContain('aria-sort="descending"')
    expect(out.match(/aria-sort="none"/g)?.length).toBe(1)
    expect(out).toContain('font-mono')
    expect(out).toContain('text-end')
    expect(out).toContain('<caption')
  })
  it('says when columns are out of view, only while some are (console pass)', () => {
    expect(ui.hidesColumns({ scrollWidth: 900, clientWidth: 350, scrollStart: 0 })).toBe(true)
    expect(ui.hidesColumns({ scrollWidth: 900, clientWidth: 350, scrollStart: 548 })).toBe(true)
    expect(ui.hidesColumns({ scrollWidth: 900, clientWidth: 350, scrollStart: 550 })).toBe(false)
    expect(ui.hidesColumns({ scrollWidth: 351, clientWidth: 350, scrollStart: 0 })).toBe(false)
    expect(ui.hidesColumns({ scrollWidth: 900, clientWidth: 350, scrollStart: -100 })).toBe(true)
    /* The server's first render measures nothing, so it shows no hint and no focus stop. */
    const out = html(<ui.DataTable caption="Deals" data={data} columns={columns} labels={{ ...labels, moreColumns: 'Scroll sideways for more columns' }} />)
    expect(out).not.toContain('Scroll sideways for more columns')
    expect(out).toContain('data-overflows="false"')
    expect(out).not.toContain('tabindex')
  })
  it('shows the empty message', () => {
    expect(html(<ui.DataTable caption="Deals" data={[]} columns={columns} labels={labels} empty="No deals match." />)).toContain(
      'No deals match.',
    )
  })
})

describe('shell and overlays', () => {
  const labels: ui.AppShellLabels = {
    navigation: 'Main',
    collapse: 'Collapse sidebar',
    expand: 'Expand sidebar',
    openMenu: 'Open menu',
    closeMenu: 'Close menu',
    skipToContent: 'Skip to content',
  }
  const sections: ui.RailSection[] = [
    { id: 'work', items: [{ id: 'home', label: 'Home', href: '/', icon: <svg />, active: true }] },
    { id: 're', label: 'Real estate', sector: 'lagoon', items: [{ id: 'deals', label: 'Deals', href: '/deals', icon: <svg /> }] },
  ]
  it('app shell renders the rail with a 3px sector dot', () => {
    const out = html(
      <ui.AppShell brand="identlayer" sections={sections} labels={labels}>
        <ui.PageHeader title="Good morning, Sara" subtitle="Four things need you today" action={<ui.Button>New deal</ui.Button>} />
      </ui.AppShell>,
    )
    expect(out).toContain('w-[var(--rail)]')
    expect(out).toContain('size-[3px]')
    expect(out).toContain('bg-lagoon-500')
    expect(out).toContain('aria-current="page"')
    expect(out).toContain('<h1')
    expect(out).toContain('Skip to content')
  })
  it('collapsed rail is 72px and keeps link names', () => {
    const out = html(
      <ui.AppShell brand="identlayer" sections={sections} labels={labels} defaultCollapsed>
        x
      </ui.AppShell>,
    )
    expect(out).toContain('w-[var(--rail-collapsed)]')
    expect(out).toContain('aria-label="Deals"')
  })
  it('page header can carry the dense toggle', () => {
    const out = html(
      <ui.PageHeader title="Deals" denseToggle={{ label: 'Dense table', checked: true, onCheckedChange: () => {} }} />,
    )
    expect(out).toContain('role="switch"')
    expect(out).toContain('Dense table')
  })
  it('tabs, dialog, menu, tooltip, toast and palette mount on the server', () => {
    const out = html(
      <ui.TooltipProvider>
        <ui.ToastProvider closeLabel="Dismiss" regionLabel="Notifications">
          <ui.Tabs label="Queue filter" tabs={[{ value: 'today', label: 'Today', count: 4 }, { value: 'week', label: 'This week' }]} />
          <ui.Dialog title="Record decision" closeLabel="Close" trigger={<ui.Button>Record decision</ui.Button>} />
          <ui.DropdownMenu trigger={<ui.Button variant="secondary">More</ui.Button>} items={[{ id: 'a', label: 'Export' }]} />
          <ui.Tooltip content="Copy reference">
            <ui.IconButton label="Copy reference">c</ui.IconButton>
          </ui.Tooltip>
          <ui.CommandPalette title="Command palette" placeholder="Search" emptyMessage="Nothing matches." groups={[]} />
          <ui.BrandScope accent="#7a1f5c">
            <ui.Button variant="brand">Start identity check</ui.Button>
          </ui.BrandScope>
        </ui.ToastProvider>
      </ui.TooltipProvider>,
    )
    expect(out).toContain('role="tablist"')
    expect(out).toContain('aria-haspopup="dialog"')
    expect(out).toContain('aria-haspopup="menu"')
    expect(out).toContain('--brand-accent:#7a1f5c')
  })
  it('brand scope falls back to cobalt for a colour that fails contrast', () => {
    const out = html(<ui.BrandScope accent="#FFD400">x</ui.BrandScope>)
    expect(out).toContain('data-brand-accent="fallback"')
    expect(out).not.toContain('--brand-accent')
  })
})

describe('source rules', () => {
  const raw = import.meta.glob<string>('./*.{ts,tsx}', { query: '?raw', import: 'default', eager: true })
  const sources = Object.entries(raw)
    .filter(([f]) => !f.includes('.test.') && !f.endsWith('.d.ts'))
    .map(([f, text]) => ({ f, text }))

  it('finds the source files', () => {
    expect(sources.length).toBeGreaterThan(20)
  })
  it('uses logical properties only', () => {
    const physical = /(?<![\w-])(?:-?(?:ml|mr|pl|pr|left|right)-(?:\d|\[|px|auto)|text-(?:left|right)|border-[lr](?:-|\b)|rounded-[lr]-|float-(?:left|right))/
    for (const { f, text } of sources) {
      const hit = physical.exec(text)
      expect(hit, `${f}: ${hit?.[0]}`).toBeNull()
    }
  })
  it('has no em dashes', () => {
    for (const { f, text } of sources) expect(text.includes('—'), f).toBe(false)
  })
  it('uses only the allowed spacing steps', () => {
    const allowed = new Set(['0', '1', '2', '3', '4', '6', '7', '8', '12', '16', '24', '32', 'px', 'auto'])
    const spacing = /(?<![\w-])-?(?:p[xytbse]?|m[xytbse]?|gap(?:-[xy])?|space-[xy])-(\d+(?:\.\d+)?)(?![\w.])/g
    for (const { f, text } of sources) {
      for (const match of text.matchAll(spacing)) {
        expect(allowed.has(match[1] ?? ''), `${f}: ${match[0]}`).toBe(true)
      }
    }
  })
  it('uses the one shadow only on the floating surface', () => {
    for (const { f, text } of sources) {
      const shadows = text.match(/shadow-[a-z]+/g) ?? []
      for (const s of shadows) expect(s, f).toBe('shadow-floating')
    }
  })
})
