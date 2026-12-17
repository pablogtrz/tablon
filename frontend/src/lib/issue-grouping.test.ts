import { describe, expect, it } from 'vitest'
import { collapsedGroupsKey, groupIssues, toggleCollapsedGroup } from './issue-grouping'
import type { Epic, Issue, IssueStatus } from './types'

function issue(id: string, status: IssueStatus, epicID: string | null = null, agentID: string | null = null): Issue {
  return {
    id,
    identifier: `TST-${id}`,
    project_id: 'project',
    epic_id: epicID,
    title: `Issue ${id}`,
    description: '',
    status,
    priority: 'none',
    agent_id: agentID,
    blocked_by: [],
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
  }
}

function epic(id: string, title: string): Epic {
  return {
    id,
    project_id: 'project',
    title,
    description: '',
    status: 'in-progress',
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
  }
}

const epics = [epic('epic-a', 'Alpha'), epic('epic-b', 'Beta')]

describe('issue grouping', () => {
  it('returns one group when grouping is off', () => {
    const issues = [issue('1', 'todo'), issue('2', 'done')]
    expect(groupIssues(issues, 'none', epics)).toEqual([
      { key: 'all', label: 'All issues', issues, kind: 'all' },
    ])
  })

  it('groups by status in canonical order and hides empty groups', () => {
    const issues = [
      issue('1', 'done'),
      issue('2', 'todo'),
      issue('3', 'todo'),
      issue('4', 'in-review'),
    ]
    const groups = groupIssues(issues, 'status', epics)
    expect(groups.map((group) => group.key)).toEqual(['todo', 'in-review', 'done'])
    expect(groups[0].issues.map((item) => item.id)).toEqual(['2', '3'])
  })

  it('groups by epic and collects unassigned issues', () => {
    const issues = [
      issue('1', 'todo', 'epic-b'),
      issue('2', 'todo', 'epic-a'),
      issue('3', 'todo', null),
      issue('4', 'todo', 'missing-epic'),
    ]
    const groups = groupIssues(issues, 'epic', epics)
    expect(groups.map((group) => group.key)).toEqual(['epic-a', 'epic-b', 'no-epic'])
    expect(groups[2].issues.map((item) => item.id)).toEqual(['3', '4'])
  })

  it('floats pinned epics first and keeps each group stable', () => {
    const pinned = new Set(['epic-c'])
    const many = [epic('epic-a', 'Alpha'), epic('epic-b', 'Beta'), epic('epic-c', 'Gamma')]
    const issues = [
      issue('1', 'todo', 'epic-a'),
      issue('2', 'todo', 'epic-b'),
      issue('3', 'todo', 'epic-c'),
      issue('4', 'todo'),
    ]
    const groups = groupIssues(issues, 'epic', many, pinned)
    expect(groups.map((group) => group.key)).toEqual(['epic-c', 'epic-a', 'epic-b', 'no-epic'])
  })

  it('keeps multiple pins in epic order rather than click order', () => {
    const many = [epic('epic-a', 'Alpha'), epic('epic-b', 'Beta'), epic('epic-c', 'Gamma')]
    const issues = [
      issue('1', 'todo', 'epic-a'),
      issue('2', 'todo', 'epic-b'),
      issue('3', 'todo', 'epic-c'),
    ]
    // Gamma was pinned before Beta; the epic list order wins.
    const groups = groupIssues(issues, 'epic', many, new Set(['epic-c', 'epic-b']))
    expect(groups.map((group) => group.key)).toEqual(['epic-b', 'epic-c', 'epic-a'])
  })

  it('never pins the no-epic bucket and ignores unknown epic ids', () => {
    const issues = [
      issue('1', 'todo', 'epic-a'),
      issue('2', 'todo', 'epic-b'),
      issue('3', 'todo'),
    ]
    const groups = groupIssues(issues, 'epic', epics, new Set(['no-epic', 'missing-epic']))
    expect(groups.map((group) => group.key)).toEqual(['epic-a', 'epic-b', 'no-epic'])
  })

  it('leaves non-epic grouping modes unaffected by pins', () => {
    const issues = [issue('1', 'todo', null, 'zeta'), issue('2', 'done', null, 'alpha')]
    const pinned = new Set(['epic-a'])
    expect(groupIssues(issues, 'none', epics, pinned)).toEqual(groupIssues(issues, 'none', epics))
    expect(groupIssues(issues, 'status', epics, pinned)).toEqual(
      groupIssues(issues, 'status', epics),
    )
    expect(groupIssues(issues, 'agent', epics, pinned)).toEqual(
      groupIssues(issues, 'agent', epics),
    )
  })

  it('groups by agent alphabetically and keeps unassigned last', () => {
    const issues = [
      issue('1', 'todo', null, 'zeta'),
      issue('2', 'todo', null, 'alpha'),
      issue('3', 'todo'),
      issue('4', 'todo', null, 'zeta'),
    ]
    const groups = groupIssues(issues, 'agent', epics)
    expect(groups.map((group) => group.key)).toEqual(['alpha', 'zeta', 'unassigned'])
    expect(groups[1].issues.map((item) => item.id)).toEqual(['1', '4'])
  })
})

describe('collapsed group preferences', () => {
  it('scopes the storage key by project and grouping mode', () => {
    expect(collapsedGroupsKey('TAB-1', 'status')).toBe('list.collapsedGroups.TAB-1.status')
    expect(collapsedGroupsKey('TAB-2', 'status')).toBe('list.collapsedGroups.TAB-2.status')
    expect(collapsedGroupsKey('TAB-1', 'epic')).toBe('list.collapsedGroups.TAB-1.epic')
    expect(collapsedGroupsKey('TAB-1', 'agent')).toBe('list.collapsedGroups.TAB-1.agent')
    expect(collapsedGroupsKey('TAB-1', 'status')).not.toBe(collapsedGroupsKey('TAB-1', 'epic'))
    expect(collapsedGroupsKey('TAB-1', 'agent')).not.toBe(collapsedGroupsKey('TAB-2', 'agent'))
  })

  it('adds and removes a key without mutating the input', () => {
    const original = ['todo'] as const
    const added = toggleCollapsedGroup(original, 'done')
    expect(added).toEqual(['todo', 'done'])
    expect(original).toEqual(['todo'])

    const removed = toggleCollapsedGroup(added, 'todo')
    expect(removed).toEqual(['done'])
    expect(added).toEqual(['todo', 'done'])
  })

  it('does not introduce duplicate keys', () => {
    expect(toggleCollapsedGroup([], 'todo')).toEqual(['todo'])
    expect(toggleCollapsedGroup(['todo'], 'todo')).toEqual([])
    expect(toggleCollapsedGroup(['todo', 'done'], 'todo')).toEqual(['done'])
    expect(toggleCollapsedGroup(['todo', 'done'], 'done')).toEqual(['todo'])
  })
})
