import { describe, expect, it } from 'vitest'
import { blockedByFullLabel, blockedBySummary, isBlocked } from './blocking'
import type { IssueRef } from './types'

function ref(identifier: string, id = identifier): IssueRef {
  return {
    id,
    identifier,
    title: `Issue ${identifier}`,
    status: 'todo',
  }
}

describe('blocking helpers', () => {
  it('reports no blocks for an empty list', () => {
    expect(isBlocked({ blocked_by: [] })).toBe(false)
    expect(blockedByFullLabel([])).toBe('')
    expect(blockedBySummary([])).toBe('')
  })

  it('treats a missing blocked_by field as not blocked', () => {
    expect(isBlocked({})).toBe(false)
  })

  it('formats a single blocker', () => {
    const blockers = [ref('TABLON-12')]
    expect(isBlocked({ blocked_by: blockers })).toBe(true)
    expect(blockedByFullLabel(blockers)).toBe('Blocked by TABLON-12')
    expect(blockedBySummary(blockers)).toBe('Blocked by TABLON-12')
  })

  it('formats multiple blockers with full list and summary', () => {
    const blockers = [ref('TABLON-12'), ref('TABLON-15'), ref('TABLON-18')]
    expect(blockedByFullLabel(blockers)).toBe('Blocked by TABLON-12, TABLON-15, TABLON-18')
    expect(blockedBySummary(blockers)).toBe('Blocked by TABLON-12 +2')
  })

  it('does not mutate the blockers array', () => {
    const blockers = Object.freeze([Object.freeze(ref('TABLON-12')), Object.freeze(ref('TABLON-15'))])
    expect(blockedByFullLabel(blockers as IssueRef[])).toBe('Blocked by TABLON-12, TABLON-15')
    expect(blockedBySummary(blockers as IssueRef[])).toBe('Blocked by TABLON-12 +1')
    expect(blockers).toHaveLength(2)
  })
})
