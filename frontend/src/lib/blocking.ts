import type { IssueRef } from './types'

export function isBlocked(issue: { blocked_by?: IssueRef[] }): boolean {
  return (issue.blocked_by?.length ?? 0) > 0
}

export function blockedByFullLabel(blockers: IssueRef[]): string {
  if (blockers.length === 0) return ''
  return `Blocked by ${blockers.map((blocker) => blocker.identifier).join(', ')}`
}

export function blockedBySummary(blockers: IssueRef[]): string {
  if (blockers.length === 0) return ''
  const first = blockers[0].identifier
  if (blockers.length === 1) return `Blocked by ${first}`
  return `Blocked by ${first} +${blockers.length - 1}`
}
