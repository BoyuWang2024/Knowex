/** Real indexes with synthetic HTTP responses verify Zotero export ownership
 * and concurrency without writing to any account or reading user credentials. */
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { DocumentRecord, RegionRecord } from '../../shared/domain/models'
import { WorkspaceRepository } from '../storage/workspace-repository'
import { ZoteroWebApi } from './zotero-web-api'

const roots: string[] = []
afterEach(async () => { vi.unstubAllGlobals(); vi.restoreAllMocks(); await Promise.all(roots.splice(0).map(root => rm(root, { recursive: true, force: true }))) })

async function fixture() {
  const root = await mkdtemp(join(tmpdir(), 'knowex-zotero-export-')); roots.push(root)
  const a = join(root, 'a'), b = join(root, 'b')
  let selected = a
  const repository = new WorkspaceRepository({ getWorkspacePath: async () => selected } as never)
  const stamp = new Date().toISOString()
  const document: DocumentRecord = { id: 'doc-1', title: 'Original paper', source: 'zotero', sourceName: 'fixture.pdf', kind: 'pdf', zoteroParentItemKey: 'PARENT01', openedAt: stamp }
  const region: RegionRecord = { asset: { id: 'asset-1', kind: 'note', createdAt: stamp, anchor: { documentId: document.id, pageOrSlide: 1, rect: { x: .1, y: .1, width: .1, height: .1 }, zoomAtCapture: 1 } }, note: { id: 'note-1', assetId: 'asset-1', title: 'Synthetic evidence', annotation: 'Original workspace note', tags: [], conversation: [], createdAt: stamp, updatedAt: stamp } }
  await repository.upsertDocument(document); await repository.addRegion(region)
  selected = b
  await repository.upsertDocument({ ...document, title: 'Other paper' }); await repository.addRegion({ ...region, note: { ...region.note, annotation: 'Other workspace note' } })
  selected = a
  const fetchMock = vi.fn(async (_url: string, options: RequestInit) => options.method === 'GET'
    ? new Response(JSON.stringify({ data: { key: 'NOTEKEY1', version: 2, parentItem: 'PARENT01' } }), { status: 200 })
    : options.method === 'PUT' ? new Response(null, { status: 204 }) : new Response(JSON.stringify({ success: { '0': 'NOTEKEY1' } }), { status: 200 }))
  vi.stubGlobal('fetch', fetchMock)
  const api = new ZoteroWebApi({ getZoteroCredentials: async () => ({ userId: '12345', apiKey: 'synthetic-key' }) } as never, repository)
  return { a, b, repository, api, fetchMock, select: (path: string) => { selected = path } }
}

describe('Zotero export workspace', () => {
  it('accepts a nested per-item success response as well as the legacy key map', async () => {
    const { a, api, repository, fetchMock } = await fixture()
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ successful: { '0': { key: 'NOTEKEY1', data: { itemType: 'note' } } }, unchanged: {}, failed: {} })))
    await expect(api.exportDocument('doc-1')).resolves.toBe(1)
    expect((await repository.getDocument('doc-1', a)).zoteroExportNoteKey).toBe('NOTEKEY1')
  })

  it('records a remote creation in the original workspace after selection changes', async () => {
    const { a, b, api, repository, fetchMock, select } = await fixture()
    fetchMock.mockImplementationOnce(async () => { select(b); return new Response(JSON.stringify({ success: { '0': 'NOTEKEY1' } })) })
    await expect(api.exportDocument('doc-1')).resolves.toBe(1)
    expect(await repository.getDocument('doc-1', a)).toMatchObject({ title: 'Original paper', zoteroExportNoteKey: 'NOTEKEY1' })
    expect(await repository.getDocument('doc-1', b)).toMatchObject({ title: 'Other paper' })
    expect((await repository.getDocument('doc-1', b)).zoteroExportNoteKey).toBeUndefined()
    expect(String(fetchMock.mock.calls[0][1].body)).toContain('Original workspace note')
    expect(String(fetchMock.mock.calls[0][1].body)).not.toContain('Other workspace note')
  })

  it('merges the export receipt without replacing newer document metadata', async () => {
    const { a, api, repository, fetchMock } = await fixture()
    fetchMock.mockImplementationOnce(async () => {
      await repository.upsertDocument({ ...await repository.getDocument('doc-1'), title: 'New paper title', collectionPath: ['Updated collection'] })
      return new Response(JSON.stringify({ success: { '0': 'NOTEKEY1' } }))
    })
    await api.exportDocument('doc-1')
    expect(await repository.getDocument('doc-1', a)).toMatchObject({ title: 'New paper title', collectionPath: ['Updated collection'], zoteroExportNoteKey: 'NOTEKEY1' })
  })

  it('serializes overlapping exports of one document instead of creating two notes', async () => {
    const { api, fetchMock } = await fixture()
    await expect(Promise.all([api.exportDocument('doc-1'), api.exportDocument('doc-1')])).resolves.toEqual([1, 1])
    expect(fetchMock.mock.calls.map(([, options]) => options.method)).toEqual(['POST', 'GET', 'PUT'])
  })

  it('rejects an old import workflow before exporting the newly selected workspace', async () => {
    const { a, b, api, fetchMock, select } = await fixture()
    select(b)
    await expect(api.exportDocument('doc-1', a)).rejects.toThrow(/workspace changed/i)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('keeps the saved note key after a cloud version conflict without retrying or creating', async () => {
    const { a, api, repository, fetchMock } = await fixture()
    await repository.upsertDocument({ ...await repository.getDocument('doc-1'), zoteroExportNoteKey: 'NOTEKEY1' })
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ data: { key: 'NOTEKEY1', version: 2, parentItem: 'PARENT01' } })))
      .mockResolvedValueOnce(new Response('', { status: 412 }))
    await expect(api.exportDocument('doc-1')).rejects.toThrow('同步 Zotero')
    expect((await repository.getDocument('doc-1', a)).zoteroExportNoteKey).toBe('NOTEKEY1')
    expect(fetchMock.mock.calls.map(([, options]) => options.method)).toEqual(['GET', 'PUT'])
  })

  it('repairs a failed local receipt in the same session without creating another remote note', async () => {
    const { a, api, repository, fetchMock } = await fixture()
    vi.spyOn(repository, 'recordZoteroExport').mockRejectedValueOnce(new Error('index locked'))
    await expect(api.exportDocument('doc-1')).rejects.toThrow('Zotero 已创建笔记 NOTEKEY1')
    expect((await repository.getDocument('doc-1', a)).zoteroExportNoteKey).toBeUndefined()
    await expect(api.exportDocument('doc-1')).resolves.toBe(1)
    expect((await repository.getDocument('doc-1', a)).zoteroExportNoteKey).toBe('NOTEKEY1')
    expect(fetchMock.mock.calls.map(([, options]) => options.method)).toEqual(['POST', 'GET', 'PUT'])
  })

  it('does not send a cloud update after selection changes during the version read', async () => {
    const { b, api, repository, fetchMock, select } = await fixture()
    await repository.upsertDocument({ ...await repository.getDocument('doc-1'), zoteroExportNoteKey: 'NOTEKEY1' })
    fetchMock.mockImplementationOnce(async () => { select(b); return new Response(JSON.stringify({ data: { key: 'NOTEKEY1', version: 2 } })) })
    await expect(api.exportDocument('doc-1')).rejects.toThrow(/workspace changed/i)
    expect(fetchMock.mock.calls.map(([, options]) => options.method)).toEqual(['GET'])
  })

  it('rejects a queued export after switching while still recording the completed first export', async () => {
    const { a, b, api, repository, fetchMock, select } = await fixture()
    fetchMock.mockImplementationOnce(async () => { select(b); return new Response(JSON.stringify({ success: { '0': 'NOTEKEY1' } })) })
    const results = await Promise.allSettled([api.exportDocument('doc-1'), api.exportDocument('doc-1')])
    expect(results[0]).toMatchObject({ status: 'fulfilled', value: 1 })
    expect(results[1]).toMatchObject({ status: 'rejected', reason: expect.objectContaining({ message: expect.stringMatching(/workspace changed/i) }) })
    expect((await repository.getDocument('doc-1', a)).zoteroExportNoteKey).toBe('NOTEKEY1')
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
})
