/**
 * The developer portal's home and projects (brief 7.4): a card per project
 * with its files this month, and "this month" beside "all time" on
 * /developer/projects (docs pass). "This month" is the Dubai calendar month,
 * like every business date (`today(ctx)`); the month edge is built from the
 * real date, so the test does not hang on one calendar.
 */
import { dubaiDate } from '@identlayer/core'
import { beforeEach, describe, expect, it } from 'vitest'
import { seededHarness, type Harness } from '../../test/harness'
import { DEMO_ORGS } from '../personas'
import { developerHome, projectsForDeveloper, projectsFromSharedFiles, sharedFilesForDeveloper, UseCaseError } from './index'
import type { SharedBuyerFile } from './buyerFiles'

const REALTY = DEMO_ORGS.realty.id

let h: Harness
beforeEach(async () => {
  h = await seededHarness()
})

/** The first instant of the Dubai month that holds `now` (UTC+4, no daylight saving), as UTC. */
function dubaiMonthStart(now: Date): Date {
  const [year, month] = dubaiDate(now).split('-').map(Number) as [number, number]
  return new Date(Date.UTC(year, month - 1, 1, 0, 0, 0) - 4 * 60 * 60 * 1000)
}

function file(community: string | null, sharedAt: Date, extra: Partial<SharedBuyerFile> = {}): SharedBuyerFile {
  return {
    fileId: `DEMO-FILE-${community ?? 'none'}-${sharedAt.toISOString()}`,
    fileNumber: 'DEMO-0001',
    fromOrgId: REALTY,
    brokerage: 'Demo Realty',
    sharedAt: sharedAt.toISOString(),
    summary: { community, unit: '1', buyer: 'Demo Buyer', status: 'cleared' } as SharedBuyerFile['summary'],
    intact: true,
    ...extra,
  }
}

describe('projects from shared files', () => {
  it('counts a file this month by its Dubai date, keeps every file in all time, and leaves out files that cannot be shown', () => {
    const now = new Date()
    const start = dubaiMonthStart(now)
    const month = dubaiDate(now).slice(0, 7)
    const firstMinute = new Date(start.getTime() + 60_000) // 00:01 in Dubai on the 1st; still the previous UTC day
    const lastMinuteBefore = new Date(start.getTime() - 60_000) // 23:59 in Dubai on the previous month's last day
    const projects = projectsFromSharedFiles(
      [
        file('Creek Vista Demo', firstMinute),
        file('Creek Vista Demo', lastMinuteBefore),
        file('Marina Demo', lastMinuteBefore),
        file(null, firstMinute),
        file('Refused Demo', firstMinute, { summary: null, intact: false }),
      ],
      month,
    )
    const counts = Object.fromEntries(projects.map((row) => [row.community ?? 'not recorded', [row.filesThisMonth, row.files]]))
    expect(counts).toEqual({ 'Creek Vista Demo': [1, 2], 'not recorded': [1, 1], 'Marina Demo': [0, 1] })
    /* Newest share first: the project shared only last month is last. */
    expect(projects.at(-1)?.community).toBe('Marina Demo')
  })
})

describe('the developer home', () => {
  it('gives a card per project with the same counts as the projects page, reading each file once', async () => {
    const developer = h.as('developer-owner')
    const before = (await h.host.store.accessLog.list(REALTY)).length
    const home = await developerHome(developer)
    const afterHome = (await h.host.store.accessLog.list(REALTY)).length
    /* One read per shown file, as on the files list alone: the cards do not read the files a second time. */
    expect(afterHome - before).toBe(home.files.filter((row) => row.intact).length)
    expect(home.month).toBe(dubaiDate(h.now).slice(0, 7))
    expect(home.projects).toEqual(await projectsForDeveloper(developer))
    expect(home.projects.map((row) => row.community).sort()).toEqual(['Creek Vista', 'Marina Gate 2'])
    /* The seed shares its files at the seed clock, which is "now" here: every file is this month's. */
    for (const row of home.projects) expect(row.filesThisMonth).toBe(row.files)
    expect(home.projects.reduce((sum, row) => sum + row.files, 0)).toBe((await sharedFilesForDeveloper(developer)).filter((row) => row.summary !== null).length)
  })

  it('a month later, the same files are all time and none this month', async () => {
    const later = new Date(h.now.getTime() + 40 * 24 * 60 * 60 * 1000)
    h.now = later
    const home = await developerHome(h.as('developer-owner'))
    expect(home.projects.length).toBeGreaterThan(0)
    for (const row of home.projects) {
      expect(row.files).toBeGreaterThan(0)
      expect(row.filesThisMonth).toBe(0)
    }
  })

  it('shows no project cards while a search narrows the files, and refuses anyone outside a developer organisation', async () => {
    const home = await developerHome(h.as('developer-owner'), { query: 'creek' })
    expect(home.files.length).toBeGreaterThan(0)
    expect(home.projects).toEqual([])
    for (const persona of ['officer', 'agent', 'owner'] as const) {
      await expect(developerHome(h.as(persona))).rejects.toBeInstanceOf(UseCaseError)
    }
  })
})
