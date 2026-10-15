/** Synthetic bytes and real temporary indexes verify imported-file ownership
 * and concurrent reopen behavior without Zotero, LibreOffice or user files. */
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { WorkspaceRepository } from '../storage/workspace-repository'
import { DocumentService, stableDocumentId } from './document-service'

vi.mock('electron', () => ({ dialog: {} }))
const roots: string[] = []
afterEach(async () => { vi.restoreAllMocks(); await Promise.all(roots.splice(0).map(root => rm(root, { recursive: true, force: true }))) })

async function fixture() {
  const root = await mkdtemp(join(tmpdir(), 'knowex-import-')); roots.push(root)
  const a = join(root, 'a'), b = join(root, 'b')
  let selected = a
  const repository = new WorkspaceRepository({ getWorkspacePath: async () => selected } as never)
  await repository.ensureWorkspace(a); await repository.ensureWorkspace(b)
  return { a, b, repository, service: new DocumentService(repository, {} as never, {} as never), select: (path: string) => { selected = path } }
}

function input(text = 'Synthetic A') {
  return { identity: 'zotero:user:0:ATTACH01', title: text, filename: 'fixture.pdf', bytes: new TextEncoder().encode(text), zoteroItemKey: 'ATTACH01', zoteroParentItemKey: 'PARENT01' }
}

describe('Zotero document import persistence', () => {
  it('retains a newer export receipt and collection while an import is waiting to commit', async () => {
    const { a, service, repository } = await fixture()
    const original = await service.importBytes(input(), a)
    const edit = repository.editDocument.bind(repository)
    vi.spyOn(repository, 'editDocument').mockImplementationOnce(async (id, update, path) => {
      await repository.recordZoteroExport(id, 'PARENT01', 'NOTEKEY1', a)
      await edit(id, current => ({ ...current!, collectionPath: ['Updated collection'] }), a)
      return edit(id, update, path)
    })
    const reopened = await service.importBytes(input('Updated import'), a)
    expect(reopened.document).toMatchObject({ id: original.document.id, zoteroExportNoteKey: 'NOTEKEY1', collectionPath: ['Updated collection'] })
    expect(await repository.getDocument(original.document.id)).toEqual(reopened.document)
  })

  it('reopening a recent document preserves metadata saved during the file read', async () => {
    const { a, service, repository } = await fixture()
    const original = await service.importBytes(input(), a)
    const edit = repository.editDocument.bind(repository)
    vi.spyOn(repository, 'editDocument').mockImplementationOnce(async (id, update, path) => {
      await repository.recordZoteroExport(id, 'PARENT01', 'NOTEKEY1', a)
      await edit(id, current => ({ ...current!, title: 'Updated title' }), a)
      return edit(id, update, path)
    })
    expect((await service.openRecent(original.document.id)).document).toMatchObject({ title: 'Updated title', zoteroExportNoteKey: 'NOTEKEY1' })
  })

  it('rejects an import from a previous workspace before writing its bytes', async () => {
    const { a, b, service, repository, select } = await fixture()
    select(b)
    await expect(service.importBytes(input(), a)).rejects.toThrow(/workspace changed/i)
    expect((await repository.readIndex(b)).documents).toEqual([])
    expect(await readdir(join(b, '.knowex', 'imports'))).toEqual([])
  })

  it('serializes imports of one attachment and keeps each returned record paired with its bytes', async () => {
    const { a, service, repository } = await fixture()
    const outcomes = await Promise.allSettled([service.importBytes(input('Synthetic A'), a), service.importBytes(input('Synthetic B'), a)])
    expect(outcomes.map(outcome => outcome.status)).toEqual(['fulfilled', 'fulfilled'])
    for (const result of outcomes) if (result.status === 'fulfilled') expect(new TextDecoder().decode(result.value.bytes)).toBe(result.value.document.title)
    const saved = await repository.getDocument(stableDocumentId(input().identity))
    expect(saved.title).toBe('Synthetic B')
    expect(await readFile(saved.sourcePath!, 'utf8')).toBe(saved.title)
    expect(await readdir(join(a, '.knowex', 'imports'))).toEqual([`${saved.id}.pdf`])
  })
})

describe('local presentation identity', () => {
  it('keeps same-named presentations from different folders separate when reopening', async () => {
    const { a, repository } = await fixture()
    // Simulate only the converter boundary; records and returned PDF bytes use
    // real files so a shared basename output reproduces the data mix-up.
    const converter = { convert: async (source: string, directory: string) => {
      await mkdir(directory, { recursive: true })
      const path = join(directory, 'deck.pdf')
      await writeFile(path, `%PDF-1.7\n${source}`)
      return path
    } }
    const service = new DocumentService(repository, converter as never, {} as never)
    const firstSource = join(a, 'first', 'deck.pptx'), secondSource = join(a, 'second', 'deck.pptx')
    const first = await service.openLocal(firstSource), second = await service.openLocal(secondSource)
    expect(first.document.id).not.toBe(second.document.id)
    expect(first.document.sourcePath).not.toBe(second.document.sourcePath)
    expect(new TextDecoder().decode((await service.openRecent(first.document.id)).bytes)).toContain(firstSource)
    expect(new TextDecoder().decode((await service.openRecent(second.document.id)).bytes)).toContain(secondSource)
  })

  it('preserves existing document metadata when opening its source again', async () => {
    const { a, repository } = await fixture()
    const path = join(a, 'source.pdf'); await writeFile(path, '%PDF-1.7\nfixture')
    const service = new DocumentService(repository, {} as never, {} as never)
    const first = await service.openLocal(path)
    await repository.editDocument(first.document.id, current => ({ ...current!, collectionPath: ['Reading group'] }), a)
    expect((await service.openLocal(path)).document.collectionPath).toEqual(['Reading group'])
  })

  it('reads a legacy presentation cache and preserves its identity when reconverting', async () => {
    const { a, repository } = await fixture()
    const source = join(a, 'deck.pptx'), legacy = join(a, '.knowex', 'imports', 'deck.pdf')
    const id = stableDocumentId(`local:${source.toLowerCase()}`)
    await writeFile(legacy, '%PDF-1.7\nlegacy')
    await repository.upsertDocument({ id, title: 'deck', kind: 'pptx', source: 'local', sourcePath: legacy, sourceName: 'deck.pptx', openedAt: new Date().toISOString(), collectionPath: ['Existing metadata'] }, a)
    const converter = { convert: async (_source: string, directory: string) => {
      await mkdir(directory, { recursive: true })
      const path = join(directory, 'deck.pdf'); await writeFile(path, '%PDF-1.7\nfresh'); return path
    } }
    const service = new DocumentService(repository, converter as never, {} as never)
    expect(new TextDecoder().decode((await service.openRecent(id)).bytes)).toContain('legacy')
    const fresh = await service.openLocal(source)
    expect(fresh.document).toMatchObject({ id, collectionPath: ['Existing metadata'] })
    expect(fresh.document.sourcePath).not.toBe(legacy)
    expect(await readFile(legacy, 'utf8')).toContain('legacy')
    expect((await repository.readIndex(a)).documents).toHaveLength(1)
    expect(new TextDecoder().decode((await service.openRecent(id)).bytes)).toContain('fresh')
  })
})
