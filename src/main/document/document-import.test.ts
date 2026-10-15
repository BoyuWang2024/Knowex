/** Synthetic bytes and real temporary indexes verify imported-file ownership
 * and concurrent reopen behavior without Zotero, LibreOffice or user files. */
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises'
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
