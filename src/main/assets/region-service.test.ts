/** Real workspace indexes with a controlled Markdown adapter exercise record
 * ownership and revision history independently of filesystem lock permissions. */
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { RegionRecord, WorkspaceIndex } from '../../shared/domain/models'
import type { UpdateRegionInput } from '../../shared/contracts/ipc'
import { WorkspaceRepository } from '../storage/workspace-repository'
import { MarkdownNoteService } from '../notes/markdown-note-service'
import type { AtomicMarkdownUpdateInput } from '../memory/atomic-markdown-editor'
import { RegionService } from './region-service'

const roots: string[] = []
afterEach(async () => { vi.restoreAllMocks(); await Promise.all(roots.splice(0).map(root => rm(root, { recursive: true, force: true }))) })

async function fixture(beforeProjection: () => Promise<void> = async () => {}) {
  const root = await mkdtemp(join(tmpdir(), 'knowex-region-review-')); roots.push(root)
  const a = join(root, 'a'), b = join(root, 'b')
  let selected = a
  const repository = new WorkspaceRepository({ getWorkspacePath: async () => selected } as never)
  for (const path of [a, b]) {
    selected = path
    await repository.upsertDocument({ id: 'doc-1', title: path === a ? 'Original paper' : 'Other paper', source: 'local', sourceName: 'fixture.pdf', kind: 'pdf', openedAt: new Date().toISOString() })
  }
  selected = a
  const projections: Array<{ root: string; text: string }> = []
  const notes = new MarkdownNoteService(repository, () => ({ update: async (input: AtomicMarkdownUpdateInput) => { await beforeProjection(); projections.push({ root: input.root, text: await input.transform('') }); return { committed: true } } }) as never)
  const assets = { withPreview: vi.fn(async asset => asset), save: vi.fn(async () => ({ ...record().asset, kind: 'snapshot' as const, relativePath: 'assets/regions/fixture.png' })), delete: vi.fn(async () => {}) }
  const signals = { publishRegionUpdate: vi.fn(async () => []), publishZoteroImports: vi.fn(async () => []) }
  const service = new RegionService(repository, assets as never, notes, signals as never)
  return { repository, service, assets, notes, signals, projections, a, b, select: (path: string) => { selected = path } }
}

function record(): RegionRecord {
  const stamp = '2026-10-16T00:00:00.000Z'
  return { asset: { id: 'asset-1', kind: 'note', createdAt: stamp, anchor: { documentId: 'doc-1', pageOrSlide: 1, rect: { x: .1, y: .1, width: .2, height: .1 }, zoomAtCapture: 1 } }, note: { id: 'note-1', assetId: 'asset-1', title: 'Original', annotation: 'Initial version', tags: ['one', 'two'], conversation: [], createdAt: stamp, updatedAt: stamp } }
}

function edit(annotation: string, tags = ['one', 'two']): UpdateRegionInput { return { regionId: 'note-1', title: 'Original', annotation, tags, conversation: [] } }

describe('RegionService persistence', () => {
  const imported = { key: 'EXTERN01', page: 1, title: 'Imported note', selectedText: 'Synthetic quote', annotation: 'Synthetic comment', tags: ['fixture'], color: 'yellow' as const, externalKind: 'note' }

  it('deduplicates overlapping Zotero imports and duplicate items within the batch', async () => {
    const { repository, service } = await fixture()
    const counts = await Promise.all([service.importZotero('doc-1', [imported, imported]), service.importZotero('doc-1', [imported])])
    expect(counts.reduce((sum, value) => sum + value, 0)).toBe(1)
    expect(await repository.listRegions('doc-1')).toHaveLength(1)
  })

  it('does not recreate an imported note that is already in Trash', async () => {
    const { repository, service } = await fixture()
    await service.importZotero('doc-1', [imported])
    await repository.trashRegion((await repository.listRegions('doc-1'))[0].note.id)
    await expect(service.importZotero('doc-1', [imported])).resolves.toBe(0)
    expect(await repository.listRegions('doc-1')).toEqual([])
    expect(await repository.listTrash('doc-1')).toHaveLength(1)
  })

  it('retries the note projection without duplicating imports or losing the committed Memory signal', async () => {
    const { repository, service, notes, signals } = await fixture()
    const sync = vi.spyOn(notes, 'sync').mockRejectedValueOnce(new Error('projection locked'))
    await expect(service.importZotero('doc-1', [imported])).rejects.toThrow('projection locked')
    expect(signals.publishZoteroImports).toHaveBeenCalledTimes(1)
    await expect(service.importZotero('doc-1', [imported])).resolves.toBe(0)
    expect(sync).toHaveBeenCalledTimes(2)
    expect(signals.publishZoteroImports).toHaveBeenCalledTimes(1)
    expect(await repository.listRegions('doc-1')).toHaveLength(1)
  })

  it('rejects old-workspace and orphan imports before storing any records', async () => {
    const { a, b, repository, service, select } = await fixture()
    select(b)
    await expect(service.importZotero('doc-1', [imported], a)).rejects.toThrow(/workspace changed/i)
    expect(await repository.listRegions('doc-1')).toEqual([])
    await expect(service.importZotero('missing-document', [imported], b)).rejects.toThrow(/document/i)
    expect(await repository.listRegions('missing-document')).toEqual([])
  })

  it('keeps a failed permanent cleanup retryable and prevents restoring a partially deleted snapshot', async () => {
    const { repository, service, assets, notes, a } = await fixture()
    const snapshot = { ...record(), asset: { ...record().asset, kind: 'snapshot' as const, relativePath: 'assets/regions/fixture.png' } }
    await repository.addRegion(snapshot)
    await repository.trashRegion('note-1')
    assets.delete.mockRejectedValueOnce(new Error('image is locked'))
    await expect(service.purge('note-1')).rejects.toThrow('image is locked')
    expect((await repository.listTrash())[0]).toMatchObject({ purgePending: true, region: snapshot })
    await expect(service.restore('note-1')).rejects.toThrow(/cleanup|清理/)
    const reopened = new RegionService(repository, assets as never, notes)
    await reopened.purge('note-1')
    expect(await repository.listTrash()).toEqual([])
    expect(assets.delete).toHaveBeenLastCalledWith(snapshot.asset, a)
  })

  it('keeps an expired failed cleanup visible without blocking other trash records', async () => {
    const { repository, service, assets } = await fixture()
    await repository.addRegion(record())
    await repository.trashRegion('note-1')
    await repository.addRegion({ ...record(), note: { ...record().note, id: 'note-2' } })
    await repository.trashRegion('note-2')
    const persistence = repository as unknown as { mutate(change: (index: WorkspaceIndex) => void): Promise<void> }
    await persistence.mutate(index => { index.trash[0].purgeAfter = '2000-01-01T00:00:00.000Z' })
    assets.delete.mockRejectedValue(new Error('image is locked'))
    const trash = await service.listTrash()
    expect(trash).toHaveLength(2)
    expect(trash.find(entry => entry.region.note.id === 'note-1')).toMatchObject({ purgePending: true })
    assets.delete.mockResolvedValue(undefined)
    expect(await service.purgeExpired()).toBe(1)
    expect((await repository.listTrash()).map(entry => entry.region.note.id)).toEqual(['note-2'])
  })

  it('finishes the original cleanup after a workspace switch without deleting a foreign row', async () => {
    const { repository, service, assets, select, a, b } = await fixture()
    for (const path of [b, a]) { select(path); await repository.addRegion(record()); await repository.trashRegion('note-1') }
    assets.delete.mockImplementationOnce(async () => { select(b) })
    await service.purge('note-1')
    expect((await repository.readIndex(a)).trash).toEqual([])
    expect((await repository.readIndex(b)).trash).toHaveLength(1)
    expect((await repository.readIndex(b)).trash[0].purgePending).toBeUndefined()
  })

  it('retains cleanup intent when the final index write fails after asset removal', async () => {
    const { repository, service, assets } = await fixture()
    await repository.addRegion(record()); await repository.trashRegion('note-1')
    const persistence = repository as unknown as { writeIndex(path: string, index: WorkspaceIndex): Promise<void> }
    const write = persistence.writeIndex.bind(repository)
    let fail = true
    vi.spyOn(persistence, 'writeIndex').mockImplementation(async (path, index) => {
      if (fail && index.trash.length === 0) { fail = false; throw new Error('index write unavailable') }
      await write(path, index)
    })
    await expect(service.purge('note-1')).rejects.toThrow('index write unavailable')
    expect((await repository.listTrash())[0].purgePending).toBe(true)
    await service.purge('note-1')
    expect(assets.delete).toHaveBeenCalledTimes(2)
    expect(await repository.listTrash()).toEqual([])
  })

  it('retries trash and restore after projection failure without losing data or duplicating records', async () => {
    const { repository, service, notes } = await fixture()
    await repository.addRegion(record())
    const sync = vi.spyOn(notes, 'sync')
    sync.mockRejectedValueOnce(new Error('projection unavailable'))
    await expect(service.delete('note-1')).rejects.toThrow('projection unavailable')
    const trashed = (await repository.listTrash())[0]
    expect(trashed.region.note.annotation).toBe('Initial version')
    await service.delete('note-1')
    expect(await repository.listTrash()).toHaveLength(1)
    expect((await repository.listTrash())[0].purgeAfter).toBe(trashed.purgeAfter)
    sync.mockRejectedValueOnce(new Error('projection unavailable'))
    await expect(service.restore('note-1')).rejects.toThrow('projection unavailable')
    await service.restore('note-1')
    expect(await repository.listTrash()).toEqual([])
    expect(await repository.listRegions('doc-1')).toHaveLength(1)
    expect(await repository.getRegion('note-1')).toEqual(record())
  })

  it('keeps every intermediate revision when saves overlap', async () => {
    const { repository, service } = await fixture()
    await repository.addRegion(record())
    await Promise.all([service.update(edit('First revision')), service.update(edit('Second revision'))])
    const saved = await repository.getRegion('note-1')
    expect(saved.note.annotation).toBe('Second revision')
    expect(saved.note.revisions?.map(revision => revision.annotation)).toEqual(['Initial version', 'First revision'])
  })

  it('does not create a revision when normalized content and tags are unchanged', async () => {
    const { repository, service } = await fixture()
    await repository.addRegion(record())
    const saved = await service.update(edit(' Initial version ', ['#one', ' two ', 'one']))
    expect(saved.note.tags).toEqual(['one', 'two'])
    expect(saved.note.revisions ?? []).toEqual([])
  })

  it('rejects a capture whose workspace changed before the index commit', async () => {
    const { repository, service, assets, select, a, b } = await fixture()
    assets.save.mockImplementationOnce(async () => { select(b); return { ...record().asset, kind: 'snapshot' as const, relativePath: 'assets/regions/fixture.png' } })
    await expect(service.create({ ...record().asset.anchor, pngDataUrl: 'data:image/png;base64,fixture' })).rejects.toThrow(/workspace changed/)
    expect((await repository.readIndex(a)).regions).toEqual([])
    expect((await repository.readIndex(b)).regions).toEqual([])
    expect(assets.delete).toHaveBeenCalledWith(expect.anything(), a)
  })

  it('projects a committed edit into its original workspace after the selection changes', async () => {
    const { repository, service, signals, projections, select, a, b } = await fixture()
    await repository.addRegion(record())
    const identity = await repository.getWorkspaceIdentity()
    const persistence = repository as unknown as { writeIndex(path: string, index: WorkspaceIndex): Promise<void> }
    const write = persistence.writeIndex.bind(repository)
    vi.spyOn(persistence, 'writeIndex').mockImplementationOnce(async (path, index) => { await write(path, index); select(b) })
    await service.update(edit('Committed to original'))
    expect(projections).toHaveLength(1)
    expect(projections[0].root).toBe(a)
    expect(projections[0].text).toContain('Committed to original')
    expect((await repository.readIndex(b)).regions).toEqual([])
    expect(signals.publishRegionUpdate).toHaveBeenCalledWith(expect.anything(), expect.anything(), identity.workspaceId)
  })

  it('reads the latest index after waiting for Markdown ownership', async () => {
    let enter!: () => void, release!: () => void
    const entered = new Promise<void>(resolve => { enter = resolve })
    const waiting = new Promise<void>(resolve => { release = resolve })
    const { repository, service, projections } = await fixture(async () => { enter(); await waiting })
    await repository.addRegion(record())
    const first = service.update(edit('Older pending projection'))
    await entered
    await repository.editRegion('note-1', current => ({ ...current, note: { ...current.note, annotation: 'Newer committed version' } }))
    release(); await first
    expect(projections[0].text).toContain('Newer committed version')
    expect(projections[0].text).not.toContain('Older pending projection')
  })

  it('keeps an indexed capture image if a projection failure cannot roll back its original workspace', async () => {
    const { repository, service, notes, assets, select, a, b } = await fixture()
    vi.spyOn(notes, 'sync').mockImplementationOnce(async () => { select(b); throw new Error('projection unavailable') })
    await expect(service.create({ ...record().asset.anchor, pngDataUrl: 'data:image/png;base64,fixture' })).rejects.toThrow('projection unavailable')
    expect((await repository.readIndex(a)).regions).toHaveLength(1)
    expect((await repository.readIndex(b)).regions).toEqual([])
    expect(assets.delete).not.toHaveBeenCalled()
  })
})
