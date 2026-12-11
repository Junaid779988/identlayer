import { describe, expect, it } from 'vitest'
import { createLocalStore } from './local-store'
import { latestAcross, latestOf, newestFirstAcross, newestFirstOf } from './latest'
import { countryListShapeOk, CountryListShapeError } from '../engine/countries'

const at = '2026-12-11T10:00:00.000Z'

describe('latestOf and newestFirstOf (ratings pass)', () => {
  it('picks the greatest createdAt', () => {
    const rows = [{ id: 'b', createdAt: '2026-12-11T09:00:00.000Z' }, { id: 'a', createdAt: at }, { id: 'c', createdAt: '2026-12-10T09:00:00.000Z' }]
    expect(latestOf(rows)?.id).toBe('a')
    expect(newestFirstOf(rows).map((row) => row.id)).toEqual(['a', 'b', 'c'])
  })

  it('on a tie in the same millisecond, takes the row listed last (the order it was appended in), whatever its id', () => {
    /* "z" sorts after "a" by id, and is listed first: append order wins, not the id. */
    const rows = [{ id: 'z', createdAt: at }, { id: 'a', createdAt: at }]
    expect(latestOf(rows)?.id).toBe('a')
    expect(newestFirstOf(rows).map((row) => row.id)).toEqual(['a', 'z'])
    expect(latestOf([...rows].reverse())?.id).toBe('z')
  })

  it('newestFirstOf(rows)[0] is always latestOf(rows)', () => {
    const rows = [
      { id: '1', createdAt: at },
      { id: '2', createdAt: '2026-12-11T09:00:00.000Z' },
      { id: '3', createdAt: at },
      { id: '4', createdAt: at },
      { id: '5', createdAt: '2026-12-09T09:00:00.000Z' },
    ]
    expect(newestFirstOf(rows)[0]).toBe(latestOf(rows))
    expect(newestFirstOf(rows).map((row) => row.id)).toEqual(['4', '3', '1', '2', '5'])
    expect(latestOf([])).toBeUndefined()
    expect(newestFirstOf([])).toEqual([])
  })

  it('reads two ratings the local store wrote in the same millisecond as the store lists them: the second is the latest', async () => {
    const store = await createLocalStore({ now: () => new Date(at) })
    const org = { id: 'org-demo-tie' }
    const base = { subjectType: 'party', subjectId: 'party-demo-tie', score: 10, factors: [], engineVersion: '0.1.0', packVersion: 'demo' }
    await store.riskAssessments.append(org.id, { ...base, rating: 'low' })
    await store.riskAssessments.append(org.id, { ...base, rating: 'high' })
    const listed = await store.riskAssessments.list(org.id, { subjectId: 'party-demo-tie' })
    expect(listed.map((row) => row.createdAt)).toEqual([at, at])
    expect(latestOf(listed)?.rating).toBe('high')
    expect(newestFirstOf(listed)[0]?.rating).toBe('high')
  })
})

describe('the local store repeats the database shape check on country_list (ratings pass)', () => {
  const base = { subjectType: 'party', subjectId: 'party-demo-shape', score: 10, rating: 'low', factors: [], engineVersion: '0.1.0', packVersion: 'demo' }
  const good = { sourceName: 'Demo list', asOf: '2026-06-19', countries: ['IR'] }

  it('takes null, no list, and a list with sourceName, asOf and countries', async () => {
    const store = await createLocalStore()
    await expect(store.riskAssessments.append('org-demo-shape', { ...base })).resolves.toMatchObject({ rating: 'low' })
    await expect(store.riskAssessments.append('org-demo-shape', { ...base, countryList: null })).resolves.toMatchObject({ countryList: null })
    await expect(store.riskAssessments.append('org-demo-shape', { ...base, countryList: good })).resolves.toMatchObject({ countryList: good })
  })

  it.each([
    ['an array', [good]],
    ['a string', 'Demo list'],
    ['no sourceName', { asOf: '2026-06-19', countries: [] }],
    ['a date that is not a string', { sourceName: 'Demo list', asOf: 20260619, countries: [] }],
    ['countries that are not an array', { sourceName: 'Demo list', asOf: '2026-06-19', countries: 'IR' }],
  ])('refuses %s, as the database does, and writes nothing', async (_label, countryList) => {
    const store = await createLocalStore()
    await expect(store.riskAssessments.append('org-demo-shape', { ...base, countryList } as never)).rejects.toBeInstanceOf(CountryListShapeError)
    expect(await store.riskAssessments.list('org-demo-shape')).toEqual([])
    expect(countryListShapeOk(countryList)).toBe(false)
  })
})

describe('rows read from more than one list: createdAt, then the source key, then id (stale pass)', () => {
  const earlier = '2026-12-11T09:00:00.000Z'

  it('takes the newest createdAt first, whatever list it came from', () => {
    const sources = [
      { key: 'a', rows: [{ id: 'a1', createdAt: earlier }] },
      { key: 'b', rows: [{ id: 'b1', createdAt: at }] },
    ]
    expect(newestFirstAcross(sources).map((row) => row.id)).toEqual(['b1', 'a1'])
    expect(latestAcross([...sources].reverse())?.id).toBe('b1')
  })

  it('on a same-millisecond tie between two lists, takes the greater source key, in either order the lists are given', () => {
    const party = { key: 'party:DEMO-2', rows: [{ id: 'zzz', createdAt: at }] }
    const supplier = { key: 'party:DEMO-1', rows: [{ id: 'aaa', createdAt: at }] }
    expect(latestAcross([party, supplier])?.id).toBe('zzz')
    expect(latestAcross([supplier, party])?.id).toBe('zzz')
    expect(newestFirstAcross([supplier, party]).map((row) => row.id)).toEqual(['zzz', 'aaa'])
  })

  it('within one list keeps append order, so one list alone gives latestOf and newestFirstOf', () => {
    const rows = [{ id: 'z', createdAt: at }, { id: 'a', createdAt: at }, { id: 'm', createdAt: earlier }]
    expect(latestAcross([{ key: 'only', rows }])).toBe(latestOf(rows))
    expect(newestFirstAcross([{ key: 'only', rows }])).toEqual(newestFirstOf(rows))
    /* With another list beside it the order inside the list is unchanged. */
    const other = { key: 'aaa', rows: [{ id: 'q', createdAt: at }] }
    expect(newestFirstAcross([{ key: 'only', rows }, other]).map((row) => row.id)).toEqual(['a', 'z', 'q', 'm'])
  })

  it('orders the rows of a key given twice by id alone, the same in any order, and never in a circle', () => {
    const one = { key: 'same', rows: [{ id: 'z', createdAt: at }, { id: 'a', createdAt: at }] }
    const two = { key: 'same', rows: [{ id: 'm', createdAt: at }] }
    expect(newestFirstAcross([one, two]).map((row) => row.id)).toEqual(['z', 'm', 'a'])
    expect(newestFirstAcross([two, one]).map((row) => row.id)).toEqual(['z', 'm', 'a'])
  })

  it('gives the same order for every arrangement of the same lists', () => {
    const lists = [
      { key: 'k1', rows: [{ id: '1', createdAt: at }, { id: '2', createdAt: earlier }] },
      { key: 'k2', rows: [{ id: '3', createdAt: at }, { id: '4', createdAt: at }] },
      { key: 'k3', rows: [{ id: '5', createdAt: earlier }] },
    ]
    const orders = [
      [0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0],
    ].map((order) => newestFirstAcross(order.map((index) => lists[index]!)).map((row) => row.id).join(','))
    expect(new Set(orders).size).toBe(1)
    expect(orders[0]).toBe('4,3,1,5,2')
    expect(latestAcross([])).toBeUndefined()
  })
})
