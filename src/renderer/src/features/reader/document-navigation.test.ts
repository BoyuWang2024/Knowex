/** PDF contract tests cover integer destinations, broken named links, text
 * search failures and cancellation without loading a browser/PDF worker. */
import { describe, expect, it, vi } from 'vitest'
import { readOutlineEntries, searchDocumentText } from './document-navigation'

function fixture() {
  return {
    numPages: 3,
    getOutline: vi.fn(async (): Promise<unknown[]> => []),
    getDestination: vi.fn(async (_name: string): Promise<unknown[]> => [0]),
    getPageIndex: vi.fn(async (_reference: unknown) => 1),
    getPage: vi.fn(async (page: number) => ({ getTextContent: vi.fn(async () => ({ items: [{ str: `Synthetic evidence page ${page}` }] })) }))
  }
}

describe('reader navigation', () => {
  it('resolves zero-based integer destinations without treating them as PDF references', async () => {
    const doc = fixture()
    doc.getOutline.mockResolvedValue([{ title: 'First', dest: [0], items: [] }, { title: 'Third', dest: [2], items: [] }, { title: 'Invalid', dest: [9], items: [] }])
    expect(await readOutlineEntries(doc as never)).toEqual([{ title: 'First', page: 1, depth: 0 }, { title: 'Third', page: 3, depth: 0 }, { title: 'Invalid', page: undefined, depth: 0 }])
    expect(doc.getPageIndex).not.toHaveBeenCalled()
  })
  it('retains later and nested outline entries after a broken named destination', async () => {
    const doc = fixture(); doc.getDestination.mockRejectedValue(new Error('broken destination'))
    doc.getOutline.mockResolvedValue([{ title: 'Broken', dest: 'missing', items: [{ title: 'Child', dest: [{ num: 4, gen: 0 }], items: [] }] }, { title: 'Later', dest: [0], items: [] }])
    expect(await readOutlineEntries(doc as never)).toEqual([{ title: 'Broken', page: undefined, depth: 0 }, { title: 'Child', page: 2, depth: 1 }, { title: 'Later', page: 1, depth: 0 }])
  })
  it('stops a cancelled outline before resolving destinations', async () => {
    const doc = fixture(), controller = new AbortController()
    doc.getOutline.mockImplementation(async () => { controller.abort(); return [{ title: 'Late', dest: 'late', items: [] }] })
    await expect(readOutlineEntries(doc as never, controller.signal)).rejects.toMatchObject({ name: 'AbortError' })
    expect(doc.getDestination).not.toHaveBeenCalled()
  })
  it('stops cancelled searches before consuming page text or requesting the next page', async () => {
    const doc = fixture(), controller = new AbortController(), text = vi.fn(async () => ({ items: [{ str: 'evidence' }] }))
    doc.getPage.mockImplementationOnce(async () => { controller.abort(); return { getTextContent: text } })
    await expect(searchDocumentText(doc as never, 'evidence', controller.signal)).rejects.toMatchObject({ name: 'AbortError' })
    expect(text).not.toHaveBeenCalled(); expect(doc.getPage).toHaveBeenCalledTimes(1)
  })
  it('returns one-based searchable results and performs no reads for an empty query', async () => {
    const doc = fixture()
    expect(await searchDocumentText(doc as never, '  ')).toEqual([])
    expect(doc.getPage).not.toHaveBeenCalled()
    const found = await searchDocumentText(doc as never, 'evidence')
    expect(found.map(result => result.page)).toEqual([1, 2, 3])
    expect(found.every(result => result.exact && result.terms.includes('evidence'))).toBe(true)
  })
  it('reports page failures so the UI can stop its spinner and offer a retry', async () => {
    const doc = fixture(); doc.getPage.mockRejectedValueOnce(new Error('page unavailable'))
    await expect(searchDocumentText(doc as never, 'evidence')).rejects.toThrow('page unavailable')
    expect(doc.getPage).toHaveBeenCalledTimes(1)
    expect(await searchDocumentText(doc as never, 'evidence')).toHaveLength(3)
  })
})
