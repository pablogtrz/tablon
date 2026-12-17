import { afterEach, describe, expect, it, vi } from 'vitest'
import { getIssue, listIssues } from './api'

const legacyIssue = {
  id: 'issue-1',
  identifier: 'OLD-1',
  project_id: 'project-1',
  epic_id: null,
  title: 'Issue from an older backend',
  description: '',
  status: 'todo',
  priority: 'medium',
  agent_id: null,
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
}

function mockJson(body: unknown) {
  const fetchMock = vi.fn(
    async () =>
      new Response(JSON.stringify(body), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
  )
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('issue response normalization', () => {
  it('defaults blocked_by on legacy list responses', async () => {
    mockJson({ items: [legacyIssue] })

    const page = await listIssues('project-1')

    expect(page.items[0].blocked_by).toEqual([])
  })

  it('defaults blocked_by on legacy single-issue responses', async () => {
    mockJson(legacyIssue)

    const issue = await getIssue('OLD-1')

    expect(issue.blocked_by).toEqual([])
  })
})
