/** Resume metadata regression tests: restart reads, workspace isolation and malformed/old records. */
import { describe, expect, it } from 'vitest'
import { parseReadingResume, readReadingResume, saveReadingResume, type ReadingResume } from './reading-resume'
const value: ReadingResume = { version: 1, documentId: 'paper', page: 7, scale: 1.5, view: 'ask', activeRegionId: 'note' }
describe('reading resume', () => {
  it('restores the last session and retains individual document positions', () => {
    const data = new Map<string, string>()
    const storage = { getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => { data.set(key, value) } }
    saveReadingResume(storage, 'workspace-a', value)
    saveReadingResume(storage, 'workspace-a', { ...value, documentId: 'second', page: 2 })
    expect(readReadingResume(storage, 'workspace-a')?.documentId).toBe('second')
    expect(readReadingResume(storage, 'workspace-a', 'paper')).toEqual(value)
    expect(readReadingResume(storage, 'workspace-b')).toBeUndefined()
  })
  it('does not restore corrupted, unknown-version or invalid coordinates', () => {
    expect(parseReadingResume('{')).toBeUndefined()
    expect(parseReadingResume(null)).toBeUndefined()
    for (const patch of [{ version: 2 }, { page: 0 }, { page: 1.5 }, { scale: 99 }, { view: 'other' }, { documentId: 2 }]) {
      expect(parseReadingResume(JSON.stringify({ ...value, ...patch }))).toBeUndefined()
    }
  })
  it('tolerates unavailable storage without breaking startup', () => {
    expect(readReadingResume({ getItem: () => { throw new Error('unavailable') } }, 'workspace')).toBeUndefined()
  })
})
