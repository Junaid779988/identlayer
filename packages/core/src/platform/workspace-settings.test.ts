import { describe, expect, it } from 'vitest'
import {
  DEFAULT_WORKSPACE_SETTINGS,
  LINK_LIFETIME_MAX_HOURS,
  CONSOLE_VIEW_COOKIE,
  dealViewFor,
  linkLifetimeFor,
  notificationAllowed,
  resolveWorkspaceSettings,
  VIEW_PREFERENCE_COOKIE,
  withDealView,
  VIEW_PREFERENCE_MAX_PEOPLE,
} from './workspace-settings'

describe('workspace settings', () => {
  it('fills in the defaults for nothing stored', () => {
    expect(resolveWorkspaceSettings(undefined)).toEqual(DEFAULT_WORKSPACE_SETTINGS)
    expect(resolveWorkspaceSettings(null)).toEqual(DEFAULT_WORKSPACE_SETTINGS)
    expect(resolveWorkspaceSettings('x')).toEqual(DEFAULT_WORKSPACE_SETTINGS)
  })

  it('keeps a lifetime only from the choices and drops unknown keys', () => {
    expect(resolveWorkspaceSettings({ linkLifetimeHours: 168, extra: 1 })).toEqual({ ...DEFAULT_WORKSPACE_SETTINGS, linkLifetimeHours: 168 })
    expect(resolveWorkspaceSettings({ linkLifetimeHours: 1000 }).linkLifetimeHours).toBe(72)
    expect(resolveWorkspaceSettings({ linkLifetimeHours: '168' }).linkLifetimeHours).toBe(72)
  })

  it('reads each notification preference and treats anything unreadable as on', () => {
    const stored = { notifications: { agentUpdates: false, officerReminders: 'no' } }
    expect(notificationAllowed(stored, 'agentUpdates')).toBe(false)
    expect(notificationAllowed(stored, 'officerReminders')).toBe(true)
    expect(notificationAllowed(undefined, 'developerFileShared')).toBe(true)
  })

  it('gives a new link the asked lifetime, else the default, never past the ceiling', () => {
    expect(linkLifetimeFor({ linkLifetimeHours: 24 }, undefined)).toBe(24)
    expect(linkLifetimeFor({ linkLifetimeHours: 24 }, 48)).toBe(48)
    expect(linkLifetimeFor({}, undefined)).toBe(72)
    expect(linkLifetimeFor({}, 10_000)).toBe(LINK_LIFETIME_MAX_HOURS)
  })
})

describe('the deals view per person', () => {
  it('is cards until a person chooses, and each person keeps their own', () => {
    expect(dealViewFor(undefined, 'user-a')).toBe('cards')
    let cookie = withDealView(undefined, 'user-a', 'table')
    cookie = withDealView(cookie, 'user-b', 'cards')
    expect(dealViewFor(cookie, 'user-a')).toBe('table')
    expect(dealViewFor(cookie, 'user-b')).toBe('cards')
    cookie = withDealView(cookie, 'user-a', 'cards')
    expect(dealViewFor(cookie, 'user-a')).toBe('cards')
  })

  it('ignores a tampered cookie and keeps only the latest people', () => {
    expect(dealViewFor('user-a~table.bad id~table.user-c~grid', 'user-c')).toBe('cards')
    expect(dealViewFor('user-a~table.bad id~table', 'user-a')).toBe('table')
    let cookie = ''
    for (let index = 0; index < VIEW_PREFERENCE_MAX_PEOPLE + 3; index += 1) cookie = withDealView(cookie, `user-${index}`, 'table')
    expect(cookie.split('.')).toHaveLength(VIEW_PREFERENCE_MAX_PEOPLE)
    expect(dealViewFor(cookie, 'user-0')).toBe('cards')
    expect(withDealView(cookie, 'not valid', 'table')).toBe(cookie)
  })
})

describe('the console view per person', () => {
  it('has its own cookie, apart from the deals view', () => {
    expect(CONSOLE_VIEW_COOKIE).not.toBe(VIEW_PREFERENCE_COOKIE)
    expect(CONSOLE_VIEW_COOKIE).toMatch(/^[a-z_]+$/)
  })
})
