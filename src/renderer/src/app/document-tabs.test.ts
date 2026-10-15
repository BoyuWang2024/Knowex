/** Open-tab metadata must be isolated, resilient to stale ids and remember an
 * intentionally empty tab strip rather than resurrecting the legacy last file. */
import { describe, expect, it } from 'vitest'
import { readDocumentTabs, saveDocumentTabs, closeDocumentTab } from './document-tabs'

describe('document tabs', () => {
  const storage = () => { const data = new Map<string, string>(); return { getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => { data.set(key, value) } } }
  it('restores ordered unique existing tabs independently per workspace', () => {
    const store = storage()
    saveDocumentTabs(store, 'A', { ids: ['two', 'one', 'two', 'gone'], activeId: 'two' })
    saveDocumentTabs(store, 'B', { ids: ['one'], activeId: 'one' })
    expect(readDocumentTabs(store, 'A', ['one', 'two'])).toEqual({ ids: ['two', 'one'], activeId: 'two' })
    expect(readDocumentTabs(store, 'B', ['one', 'two'])).toEqual({ ids: ['one'], activeId: 'one' })
  })
  it('distinguishes no saved tabs from closing every tab and rejects corrupt storage', () => {
    const store = storage()
    expect(readDocumentTabs(store, 'A', ['one'])).toBeUndefined()
    saveDocumentTabs(store, 'A', { ids: [] })
    expect(readDocumentTabs(store, 'A', ['one'])).toEqual({ ids: [], activeId: undefined })
    expect(readDocumentTabs({ getItem: () => '{invalid' }, 'A', [])).toBeUndefined()
  })
  it('closing an inactive tab keeps selection and closing active chooses its neighbour', () => {
    expect(closeDocumentTab({ ids: ['a', 'b', 'c'], activeId: 'b' }, 'a')).toEqual({ ids: ['b', 'c'], activeId: 'b' })
    expect(closeDocumentTab({ ids: ['a', 'b', 'c'], activeId: 'b' }, 'b')).toEqual({ ids: ['a', 'c'], activeId: 'c' })
    expect(closeDocumentTab({ ids: ['a'], activeId: 'a' }, 'a')).toEqual({ ids: [], activeId: undefined })
  })
})
