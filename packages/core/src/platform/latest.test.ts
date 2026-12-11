import { describe, expect, it } from 'vitest'
import { createLocalStore } from './local-store'
import { latestOf, newestFirstOf } from './latest'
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
