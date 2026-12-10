/**
 * The match review's back link follows `from` only to a dealer officer's file
 * (dealer pass). A foreign or external path is ignored.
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
      '/console/parties/a',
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
})
