/** Synthetic local API replies and a disposable attachment verify diagnostics,
 * workspace propagation and the explicit annotation query required by Zotero 10.
 * Fixtures reflect observed live behavior without storing user library data. */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { mkdtemp, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import type { DocumentService } from '../document/document-service'
import { ZoteroLocalApi } from './zotero-local-api'

describe('Zotero Local API diagnostics', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('imports explicitly queried annotations across pages alongside notes without duplicates', async () => {
    const annotations = Array.from({ length: 102 }, (_, index) => ({
      key: `ANNO${String(index).padStart(4, '0')}`,
      data: { itemType: 'annotation', annotationType: 'highlight', annotationText: `Evidence ${index}`, annotationComment: `Comment ${index}`, annotationPosition: JSON.stringify({ pageIndex: index }), annotationColor: '#5fb236', tags: [{ tag: 'checked' }] }
    }))
    const note = { key: 'NOTE0001', data: { itemType: 'note', note: '<p>A parent note</p>' } }
    vi.stubGlobal('fetch', vi.fn(async (input: string | URL | Request) => {
      const url = new URL(String(input))
      const start = Number(url.searchParams.get('start') || 0)
      if (url.pathname.endsWith('/ATTACH01/children')) {
        // Observed Zotero 10 behavior: annotations need an explicit item type.
        return Response.json(url.searchParams.get('itemType') === 'annotation' ? annotations.slice(start, start + 100) : [])
      }
      if (url.pathname.endsWith('/PARENT01/children')) return Response.json([note, note, { key: 'EXPORT01', data: { itemType: 'note', note: '<p>Knowex Annotations</p>' } }])
      throw new Error('Unexpected test URL')
    }))
    const records = await new ZoteroLocalApi({} as DocumentService).listImportedRecords('ATTACH01', 'PARENT01')
    expect(records).toHaveLength(103)
    expect(new Set(records.map(record => record.key)).size).toBe(103)
    expect(records).toContainEqual(expect.objectContaining({ key: 'ANNO0101', page: 102, selectedText: 'Evidence 101', annotation: 'Comment 101', tags: ['checked'], color: 'green', externalKind: 'highlight' }))
    expect(records).toContainEqual(expect.objectContaining({ key: 'NOTE0001', annotation: 'A parent note', externalKind: 'note' }))
    expect(records.some(record => record.key === 'EXPORT01')).toBe(false)
  })

  it('passes the workflow workspace through local metadata and attachment reads', async () => {
    const root = await mkdtemp(join(tmpdir(), 'knowex-zotero-local-'))
    try {
      const path = join(root, 'fixture.pdf')
      await writeFile(path, 'Synthetic PDF')
      vi.stubGlobal('fetch', vi.fn(async (input: string | URL | Request) => {
        const url = String(input)
        if (url.endsWith('/file/view/url')) return new Response(pathToFileURL(path).href)
        if (url.endsWith('/collections')) return new Response('[]')
        return new Response(JSON.stringify({ key: 'ATTACH01', data: { filename: 'fixture.pdf', title: 'Fixture' } }))
      }))
      const documents = { importBytes: vi.fn(async () => ({ workspacePath: 'workspace-a' })) }
      const api = new ZoteroLocalApi(documents as unknown as DocumentService)
      await expect(api.openAttachment('ATTACH01', 'workspace-a')).resolves.toMatchObject({ workspacePath: 'workspace-a' })
      expect(documents.importBytes).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ zoteroItemKey: 'ATTACH01', bytes: new TextEncoder().encode('Synthetic PDF') }), 'workspace-a')
    } finally { await rm(root, { recursive: true, force: true }) }
  })

  it('explains HTTP 403 as a disabled local API', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('', { status: 403 })))
    const api = new ZoteroLocalApi({} as DocumentService)

    await expect(api.checkConnection()).resolves.toMatchObject({
      state: 'disabled'
    })
  })

  it('distinguishes a stopped Zotero process', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('connection refused')))
    const api = new ZoteroLocalApi({} as DocumentService)

    await expect(api.checkConnection()).resolves.toMatchObject({
      state: 'offline'
    })
  })

  it('reports the negotiated local API version', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('', {
      status: 200,
      headers: {
        'Zotero-API-Version': '3',
        'Zotero-Schema-Version': '42'
      }
    })))
    const api = new ZoteroLocalApi({} as DocumentService)

    await expect(api.checkConnection()).resolves.toMatchObject({
      state: 'ready',
      apiVersion: '3',
      schemaVersion: '42'
    })
  })

  it('uses the parent bibliographic title instead of Full Text PDF', async () => {
    vi.stubGlobal('fetch', vi.fn(async (input: string | URL | Request) => {
      const url = String(input)
      if (url.includes('itemType=attachment')) return new Response(JSON.stringify([{
        key: 'ATTACH01',
        data: { key: 'ATTACH01', itemType: 'attachment', parentItem: 'PARENT01', title: 'Full Text PDF', filename: 'Attention Is All you Need.pdf', contentType: 'application/pdf' }
      }]), { status: 200 })
      if (url.includes('itemKey=PARENT01')) return new Response(JSON.stringify([{
        key: 'PARENT01', data: { key: 'PARENT01', itemType: 'conferencePaper', title: 'Attention Is All You Need', date: '2017', creators: [{ lastName: 'Vaswani' }] }
      }]), { status: 200 })
      return new Response('', { status: 404 })
    }))
    const api = new ZoteroLocalApi({} as DocumentService)
    await expect(api.listAttachments()).resolves.toEqual([expect.objectContaining({
      title: 'Attention Is All You Need', attachmentTitle: 'Full Text PDF', creators: 'Vaswani', year: '2017'
    })])
  })
})
