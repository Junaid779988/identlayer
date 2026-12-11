/**
 * The match review's back link follows `from` only to a page on the list, under
 * the review's own base and, on the console, only to a page the officer's
 * sector stays on (dealer pass; sector pass). A foreign or external path is ignored.
 */
import { describe, expect, it } from 'vitest'
import { matchReturnOf, withMatchReturn } from './return-paths'

describe('match review return paths', () => {
  it('follows the dealer officer customer and supplier files', () => {
    expect(matchReturnOf('/dealer/officer/customers/party-demo-1')).toEqual({ kind: 'dealerCustomer', href: '/dealer/officer/customers/party-demo-1' })
    expect(matchReturnOf('/dealer/officer/suppliers/DEMO_supplier-2')).toEqual({ kind: 'dealerSupplier', href: '/dealer/officer/suppliers/DEMO_supplier-2' })
  })

  it('ignores external, foreign and malformed paths', () => {
    const refused = [
      undefined,
      null,
      '',
      ['/dealer/officer/customers/a', '/dealer/officer/customers/b'],
      'https://example.com/dealer/officer/customers/a',
      '//example.com/dealer/officer/customers/a',
      '/\\example.com',
      '\\\\example.com/dealer/officer/customers/a',
      'javascript:alert(1)',
      '/dealer/officer/customers/a?next=https://example.com',
      '/dealer/officer/customers/a#x',
      '/dealer/officer/customers/../../admin',
      '/dealer/officer/customers/a/../../../app',
      '/dealer/officer/customers/%2F%2Fexample.com',
      '/dealer/officer/customers/',
      '/dealer/officer/customers/a/b',
      '/dealer/officer/customers/a\n',
      ' /dealer/officer/customers/a',
      '/dealer/customers/a',
      '/dealer/officer/sales/a',
      '/app/parties/a',
      '/console/parties/a/b',
      '/console/decisions/',
      '/console/matches',
      '/console/monitoring/x',
      '/admin',
      '/desk/console/matches',
      `/dealer/officer/customers/${'a'.repeat(129)}`,
    ]
    for (const value of refused) expect(matchReturnOf(value as string | undefined), JSON.stringify(value)).toBeNull()
  })

  it('adds only a path on the list to the review address', () => {
    expect(withMatchReturn('/console/matches/p/DEMO-1', '/dealer/officer/customers/c1')).toBe('/console/matches/p/DEMO-1?from=%2Fdealer%2Fofficer%2Fcustomers%2Fc1')
    expect(withMatchReturn('/console/matches/p/DEMO-1', 'https://example.com')).toBe('/console/matches/p/DEMO-1')
  })

  it("follows the console pages that link to a review, each only under the review's own base (sector pass)", () => {
    const console = { base: '/console', sector: 'brokerage' } as const
    const desk = { base: '/desk/console', sector: 'brokerage' } as const
    expect(matchReturnOf('/console', console)).toEqual({ kind: 'home', href: '/console' })
    expect(matchReturnOf('/console/queue', console)).toEqual({ kind: 'queue', href: '/console/queue' })
    expect(matchReturnOf('/console/monitoring', console)).toEqual({ kind: 'monitoring', href: '/console/monitoring' })
    expect(matchReturnOf('/console/parties/party-demo-1', console)).toEqual({ kind: 'party', href: '/console/parties/party-demo-1' })
    expect(matchReturnOf('/console/decisions/deal-demo-1', console)).toEqual({ kind: 'decision', href: '/console/decisions/deal-demo-1' })
    expect(matchReturnOf('/desk/console/parties/party-demo-1', desk)).toEqual({ kind: 'party', href: '/desk/console/parties/party-demo-1' })
    expect(matchReturnOf('/desk/console', desk)).toEqual({ kind: 'home', href: '/desk/console' })
    /* Never across surfaces, and a dealer file only on the console for a dealer. */
    expect(matchReturnOf('/desk/console/parties/party-demo-1', console)).toBeNull()
    expect(matchReturnOf('/console/parties/party-demo-1', desk)).toBeNull()
    expect(matchReturnOf('/dealer/officer/customers/c1', console)).toBeNull()
    expect(matchReturnOf('/dealer/officer/customers/c1', { base: '/console', sector: 'dealer' })).toEqual({ kind: 'dealerCustomer', href: '/dealer/officer/customers/c1' })
    expect(matchReturnOf('/dealer/officer/customers/c1', { base: '/desk/console', sector: 'dealer' })).toBeNull()
    expect(matchReturnOf('/console/parties/party-demo-1', { base: '/console', sector: 'dealer' })).toBeNull()
    expect(matchReturnOf('/console/parties/a?x=1', console)).toBeNull()
    expect(matchReturnOf('/console/parties/../admin', console)).toBeNull()
    expect(withMatchReturn('/console/matches/p/DEMO-1', '/console/parties/p')).toBe('/console/matches/p/DEMO-1?from=%2Fconsole%2Fparties%2Fp')
  })

  it('follows, for a provider officer on the console, only the console page they stay on: the party page (review of the sector pass)', () => {
    /* The console home, queue, monitoring and a decision page send a provider officer to their own files (config/console-sector.ts), so a back link there would read "Back to the deal" and lead through a redirect. */
    const provider = { base: '/console', sector: 'provider' } as const
    expect(matchReturnOf('/console/parties/party-demo-1', provider)).toEqual({ kind: 'party', href: '/console/parties/party-demo-1' })
    for (const from of ['/console', '/console/queue', '/console/monitoring', '/console/decisions/deal-demo-1', '/dealer/officer/customers/c1']) expect(matchReturnOf(from, provider), from).toBeNull()
    /* On the desk the client console is the desk's own surface: every desk page is followed whatever the client's sector. */
    expect(matchReturnOf('/desk/console/decisions/deal-demo-1', { base: '/desk/console', sector: 'provider' })).toEqual({ kind: 'decision', href: '/desk/console/decisions/deal-demo-1' })
  })
})
