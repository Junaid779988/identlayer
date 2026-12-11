/**
 * Doors review (11 December 2026): the question 265 note sits on the page's
 * mist background, so a mist fill drew no container at all (the doors
 * screens showed bare indented text). It is drawn as the other notes on the
 * deal page are (ReadOnlyNote): a canvas card with a line border.
 */
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { OfficerNeededNote } from './OfficerNeededNote'
import type { WorkspaceT } from './parts'

const t = ((key: string) => key) as unknown as WorkspaceT

describe('OfficerNeededNote', () => {
  it('draws nothing while an officer is named', () => {
    expect(renderToStaticMarkup(<OfficerNeededNote t={t} state={{ waiting: false }} />)).toBe('')
  })

  it('is a visible card on the mist page: canvas fill and a line border, not mist on mist', () => {
    const html = renderToStaticMarkup(<OfficerNeededNote t={t} state={{ waiting: true, youName: false, awaitingCheck: false }} />)
    const note = /<div class="([^"]+)"[^>]*data-testid="links-wait-for-officer"/.exec(html)
    expect(note).not.toBeNull()
    const classes = note![1]!.split(' ')
    expect(classes).toContain('bg-canvas')
    expect(classes).toContain('border')
    expect(classes).toContain('border-line')
    expect(classes).not.toContain('bg-mist')
  })

  it('says the approval waits for the check, with no way to name another officer, once one is named (officers pass)', () => {
    const html = renderToStaticMarkup(<OfficerNeededNote t={t} state={{ waiting: true, youName: true, awaitingCheck: true }} />)
    expect(html).toContain('link.noOfficer.titleCheck')
    expect(html).toContain('link.noOfficer.bodyCheck')
    expect(html).not.toContain('/onboarding/officer')
    expect(html).not.toContain('link.noOfficer.askOwner')
  })

  it('names a customer on a sale, and on the desk asks the owner of the client, never "your owner" (leftovers pass)', () => {
    const sale = renderToStaticMarkup(<OfficerNeededNote t={t} state={{ waiting: true, youName: false, awaitingCheck: false }} who="sale" />)
    expect(sale).toContain('link.noOfficer.bodySale')
    expect(sale).toContain('link.noOfficer.askOwner')
    const desk = renderToStaticMarkup(<OfficerNeededNote t={t} state={{ waiting: true, youName: false, awaitingCheck: false }} who="any" client />)
    expect(desk).toContain('link.noOfficer.titleClient')
    expect(desk).toContain('link.noOfficer.bodyAny')
    expect(desk).toContain('link.noOfficer.askClientOwner')
    expect(desk).not.toContain('link.noOfficer.askOwner')
    expect(desk).not.toContain('/onboarding/officer')
    const check = renderToStaticMarkup(<OfficerNeededNote t={t} state={{ waiting: true, youName: true, awaitingCheck: true }} who="any" client />)
    expect(check).toContain('link.noOfficer.titleCheckClient')
    expect(check).toContain('link.noOfficer.bodyCheckAny')
    expect(check).not.toContain('askClientOwner')
  })
})
