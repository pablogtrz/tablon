import { describe, expect, it } from 'vitest'
import { patchIssueStatus } from './issue-status'
import type { Issue, IssueStatus } from './types'

function issue(id: string, status: IssueStatus): Issue {
  return {
    id,
    identifier: `TST-${id}`,
    project_id: 'project',
    epic_id: null,
    title: `Issue ${id}`,
    description: '',
    status,
    priority: 'none',
    agent_id: null,
    blocked_by: [],
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
  }
}

describe('patchIssueStatus', () => {
  it('replaces only the matching issue', () => {
    const issues = [issue('1', 'todo'), issue('2', 'todo')]
    const next = patchIssueStatus(issues, '2', 'done')

    expect(next).not.toBe(issues)
    expect(next[0]).toBe(issues[0])
    expect(next[1]).toEqual({ ...issues[1], status: 'done' })
    expect(issues[1].status).toBe('todo')
  })

  it('returns the same array when no issue matches', () => {
    const issues = [issue('1', 'todo')]
    expect(patchIssueStatus(issues, 'missing', 'done')).toBe(issues)
  })

  it('returns the same array when the status is unchanged', () => {
    const issues = [issue('1', 'todo')]
    expect(patchIssueStatus(issues, '1', 'todo')).toBe(issues)
  })

  it('does not mutate the input array or issue objects', () => {
    const issues = Object.freeze([Object.freeze(issue('1', 'todo')), issue('2', 'backlog')])

    const next = patchIssueStatus(issues as Issue[], '2', 'in-progress')

    expect(issues[1].status).toBe('backlog')
    expect(next).not.toBe(issues)
    expect(next[1].status).toBe('in-progress')
  })
})
