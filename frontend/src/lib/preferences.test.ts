import { beforeEach, describe, expect, it, vi } from 'vitest'
import { readStringArrayPreference, writeStringArrayPreference } from './preferences'

const KEY = 'list.pinnedEpics.TEST'
const STORAGE_KEY = `tablon.${KEY}`

describe('string array preferences', () => {
  beforeEach(() => {
    window.localStorage.clear()
  })

  it('round-trips values under the tablon prefix', () => {
    writeStringArrayPreference(KEY, ['epic-a', 'epic-b'])
    expect(window.localStorage.getItem(STORAGE_KEY)).toBe('["epic-a","epic-b"]')
    expect(readStringArrayPreference(KEY)).toEqual(['epic-a', 'epic-b'])
  })

  it('returns an empty list when the preference is absent', () => {
    expect(readStringArrayPreference(KEY)).toEqual([])
  })

  it('returns an empty list for corrupt JSON', () => {
    window.localStorage.setItem(STORAGE_KEY, '{not json')
    expect(readStringArrayPreference(KEY)).toEqual([])
  })

  it('returns an empty list for non-array values', () => {
    for (const raw of ['"epic-a"', '{"epic":true}', '42', 'null']) {
      window.localStorage.setItem(STORAGE_KEY, raw)
      expect(readStringArrayPreference(KEY), raw).toEqual([])
    }
  })

  it('filters non-strings and duplicate values', () => {
    window.localStorage.setItem(STORAGE_KEY, '["epic-a",1,null,"epic-b","epic-a",{},""]')
    expect(readStringArrayPreference(KEY)).toEqual(['epic-a', 'epic-b'])
  })

  it('never throws when storage reads fail', () => {
    const spy = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('access denied')
    })
    expect(() => readStringArrayPreference(KEY)).not.toThrow()
    expect(readStringArrayPreference(KEY)).toEqual([])
    spy.mockRestore()
  })

  it('never throws when storage writes fail', () => {
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota exceeded')
    })
    expect(() => writeStringArrayPreference(KEY, ['epic-a'])).not.toThrow()
    spy.mockRestore()
  })
})
