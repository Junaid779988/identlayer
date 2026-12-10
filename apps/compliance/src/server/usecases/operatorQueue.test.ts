/**
 * The operator queue (/admin/operator): the clean-ups recorded by _undo.ts
 * after a failed step, how many times the app tried each, and an operator's
 * "done", which is a new event on the platform's chain and never a change to
 * the task's own event.
 */
import type { Caller } from '@identlayer/core'
import { beforeEach, describe, expect, it } from 'vitest'
import { seededHarness, TEST_BASE_URL, TEST_CLOCK, type Harness } from '../../test/harness'
import { createMemoryGateways } from '../gateways'
import { createLocalHost } from '../local-host'
import { seedDemo } from '../seed'
import { createSystemPort } from '../system'
import { DEMO_ORGS } from '../personas'
import { OPERATOR_TASK_DONE_EVENT, operatorTaskId, triesFromSummary } from '../system-account'
import { takeBackAccount, UNDO_ATTEMPTS } from './_undo'
import { markOperatorTaskDone, operatorQueueForPlatform, UseCaseError } from './index'

const PLATFORM = DEMO_ORGS.platform.id
const ADMIN: Caller = { userId: 'user-demo-platform-admin', orgId: PLATFORM, role: 'admin', orgType: 'platform' }
const LEFT_BEHIND = 'user-demo-left-behind'

let h: Harness
beforeEach(async () => {
  h = await seededHarness()
  h.host.setNow(h.now)
})

async function code(promise: Promise<unknown>): Promise<string> {
  try {
    await promise
    return 'ok'
  } catch (error) {
    return error instanceof UseCaseError ? error.code : 'error'
  }
}

const failingAccounts = { remove: async () => Promise.reject(new Error('Demo sign-in service is down')) }

/** A sign-up whose account could not be taken back: tried UNDO_ATTEMPTS times, then recorded. */
async function leaveAccountBehind(userId = LEFT_BEHIND): Promise<void> {
  expect(await takeBackAccount({ accounts: failingAccounts, system: h.system }, { userId, orgId: null, at: h.now })).toBe('recorded')
}

const platformChain = () => h.host.store.events.list(ADMIN, PLATFORM)

describe('the operator queue', () => {
  it('shows each task with its tries, the person and where they belong, waiting', async () => {
    await leaveAccountBehind()
    const [item, ...rest] = await operatorQueueForPlatform(h.as('platform-admin'))
    expect(rest).toEqual([])
    expect(item).toMatchObject({ kind: 'remove_account', userId: LEFT_BEHIND, at: h.now.toISOString(), tries: UNDO_ATTEMPTS, organisations: [], done: null })
  })

  it('names the organisations a person still belongs to', async () => {
    await h.system.recordOperatorTask({ kind: 'remove_membership', orgId: DEMO_ORGS.realty.id, userId: 'user-demo-officer', at: h.now, tries: UNDO_ATTEMPTS })
    const [item] = await operatorQueueForPlatform(h.as('platform-admin'))
    expect(item?.organisations).toEqual([DEMO_ORGS.realty.name])
    expect(item?.name).not.toBeNull()
  })

  it('records a task as done with a new event, and leaves the task event as it was', async () => {
    await leaveAccountBehind()
    const before = await platformChain()
    const [task] = await operatorQueueForPlatform(h.as('platform-admin'))
    if (task === undefined) throw new Error('expected a task')

    h.host.setNow(new Date(h.now.getTime() + 60_000))
    await markOperatorTaskDone(h.as('platform-admin'), { taskId: task.id })

    const after = await platformChain()
    expect(after.slice(0, before.length)).toEqual(before)
    const added = after.slice(before.length)
    expect(added).toEqual([expect.objectContaining({ kind: OPERATOR_TASK_DONE_EVENT, subjectType: 'operator_task', subjectId: task.id, actor: ADMIN.userId, officerOnly: false })])
    expect((await h.host.store.events.verify(PLATFORM)).ok).toBe(true)

    const [done] = await operatorQueueForPlatform(h.as('platform-admin'))
    expect(done?.done).toMatchObject({ actor: ADMIN.userId, actorName: 'Adam Demo' })
  })

  it('refuses a second "done" for the same task, and writes nothing', async () => {
    await leaveAccountBehind()
    const [task] = await operatorQueueForPlatform(h.as('platform-admin'))
    if (task === undefined) throw new Error('expected a task')
    await markOperatorTaskDone(h.as('platform-admin'), { taskId: task.id })
    const count = (await platformChain()).length
    expect(await code(markOperatorTaskDone(h.as('platform-admin'), { taskId: task.id }))).toBe('conflict')
    expect(await platformChain()).toHaveLength(count)
  })

  it('answers not_found for a task that is not on record, and writes nothing', async () => {
    await leaveAccountBehind()
    const count = (await platformChain()).length
    expect(await code(markOperatorTaskDone(h.as('platform-admin'), { taskId: operatorTaskId('remove_account', 'user-demo-nobody', h.now.toISOString()) }))).toBe('not_found')
    expect(await code(markOperatorTaskDone(h.as('platform-admin'), { taskId: '' }))).toBe('invalid_input')
    expect(await platformChain()).toHaveLength(count)
  })

  it('lists waiting tasks first, then those done', async () => {
    await leaveAccountBehind('user-demo-left-one')
    h.host.setNow(new Date(h.now.getTime() + 1_000))
    await takeBackAccount({ accounts: failingAccounts, system: h.system }, { userId: 'user-demo-left-two', orgId: null, at: new Date(h.now.getTime() + 1_000) })
    const [first] = await operatorQueueForPlatform(h.as('platform-admin'))
    if (first === undefined) throw new Error('expected a task')
    await markOperatorTaskDone(h.as('platform-admin'), { taskId: first.id })
    const order = (await operatorQueueForPlatform(h.as('platform-admin'))).map((item) => [item.userId, item.done === null])
    expect(order).toEqual([
      ['user-demo-left-two', true],
      ['user-demo-left-one', false],
    ])
  })

  it('writes one "done" when several operators record the same task at the same moment', async () => {
    await leaveAccountBehind()
    const [task] = await operatorQueueForPlatform(h.as('platform-admin'))
    if (task === undefined) throw new Error('expected a task')
    const count = (await platformChain()).length
    const outcomes = await Promise.all(Array.from({ length: 5 }, () => code(markOperatorTaskDone(h.as('platform-admin'), { taskId: task.id }))))
    expect(outcomes.filter((outcome) => outcome === 'ok')).toHaveLength(1)
    expect(outcomes.filter((outcome) => outcome === 'conflict')).toHaveLength(4)
    expect((await platformChain()).filter((event) => event.kind === OPERATOR_TASK_DONE_EVENT)).toHaveLength(1)
    expect(await platformChain()).toHaveLength(count + 1)
  })

  it('names the organisation a membership is to be taken out of, among several the person belongs to', async () => {
    const person = 'user-demo-officer'
    const before = await h.system.organisationsOfPerson(person)
    expect(before.length).toBeGreaterThan(0)
    await h.host.store.memberships.insert(DEMO_ORGS.estates.id, { userId: person, role: 'officer', mfaRequired: true })
    await h.system.recordOperatorTask({ kind: 'remove_membership', orgId: DEMO_ORGS.estates.id, userId: person, at: h.now, tries: UNDO_ATTEMPTS })
    const [item] = await operatorQueueForPlatform(h.as('platform-admin'))
    expect(item?.organisations?.length).toBeGreaterThan(1)
    expect(item?.withoutApproval).toEqual([DEMO_ORGS.estates.name])
    expect(item?.tries).toBe(UNDO_ATTEMPTS)
  })

  it('is closed to everyone outside the platform team, who write nothing', async () => {
    await leaveAccountBehind()
    const [task] = await operatorQueueForPlatform(h.as('platform-admin'))
    if (task === undefined) throw new Error('expected a task')
    const count = (await platformChain()).length
    for (const persona of ['owner', 'officer', 'agent', 'managed-officer', 'developer-owner', 'viewer'] as const) {
      expect(await code(operatorQueueForPlatform(h.as(persona)))).toBe('not_permitted')
      expect(await code(markOperatorTaskDone(h.as(persona), { taskId: task.id }))).toBe('not_permitted')
    }
    expect(await platformChain()).toHaveLength(count)
  })
})

describe('the tries a task records', () => {
  it('is zero when the removal was not tried, because the person\'s organisations could not be read', async () => {
    const system = { ...h.system, organisationsOfPerson: async () => Promise.reject(new Error('Demo database is down')) }
    expect(await takeBackAccount({ accounts: failingAccounts, system }, { userId: LEFT_BEHIND, orgId: null, at: h.now })).toBe('recorded')
    expect((await h.system.operatorTasks()).map((task) => task.tries)).toEqual([0])
  })

  it('reads the tries back from the summary, and none from a task written before tries were kept', () => {
    expect(triesFromSummary('An account left without an organisation after a failed step, to remove by hand. Tried 3 times')).toBe(3)
    expect(triesFromSummary('An account left without an organisation after a failed step, to remove by hand. Tried once')).toBe(1)
    expect(triesFromSummary('An account left without an organisation after a failed step, to remove by hand. Not tried')).toBe(0)
    expect(triesFromSummary('An account left without an organisation after a failed step, to remove by hand')).toBeNull()
  })
})

describe('the operator queue demo seed', () => {
  it('records an account and a membership for the platform team only when asked', async () => {
    const host = await createLocalHost()
    await seedDemo(host, { clock: TEST_CLOCK, gateways: createMemoryGateways(), baseUrl: TEST_BASE_URL, operatorDemo: true })
    const tasks = await createSystemPort(host.store).operatorTasks()
    expect(tasks.map((task) => [task.kind, task.tries, task.done])).toEqual([
      ['remove_account', UNDO_ATTEMPTS, null],
      ['remove_membership', 0, null],
    ])
    expect(tasks.every((task) => task.userId.startsWith('user-demo-'))).toBe(true)
    expect(await h.system.operatorTasks()).toEqual([])
  })
})
