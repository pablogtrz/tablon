import type { Issue, IssueStatus } from './types'

/**
 * Return a new array with one issue's status replaced. Arrays are treated as
 * immutable snapshots: the input is never mutated, and the same reference is
 * returned when nothing changes so callers can skip re-renders.
 */
export function patchIssueStatus(issues: Issue[], id: string, status: IssueStatus): Issue[] {
  const index = issues.findIndex((issue) => issue.id === id)
  if (index === -1 || issues[index].status === status) return issues

  const next = issues.slice()
  next[index] = { ...issues[index], status }
  return next
}
