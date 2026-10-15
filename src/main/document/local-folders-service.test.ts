/** Local library roots are explicitly picked; browsing never escapes them or deletes files. */
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { afterEach, expect, it, vi } from 'vitest'
import { WorkspaceRepository } from '../storage/workspace-repository'
import type { ConfigStore } from '../storage/config-store'
import { LocalFoldersService } from './local-folders-service'

const selection = vi.hoisted(() => ({ paths: [] as string[] }))
vi.mock('electron', () => ({ dialog: { showOpenDialog: async () => ({ canceled: false, filePaths: selection.paths }) } }))
const roots: string[] = []
afterEach(async () => { await Promise.all(roots.splice(0).map(root => rm(root, { recursive: true, force: true }))) })

async function fixture() {
  const root = await mkdtemp(join(tmpdir(), 'knowex-local-folders-')); roots.push(root)
  const workspace = join(root, 'workspace'); await mkdir(workspace)
  const first = join(root, 'articles'); const second = join(root, 'slides')
  await mkdir(join(first, 'nested'), { recursive: true }); await mkdir(second)
  await writeFile(join(first, 'paper.pdf'), 'synthetic pdf fixture')
  await writeFile(join(first, 'ignored.png'), 'not a document')
  await writeFile(join(first, 'nested', 'deck.pptx'), 'synthetic slide fixture')
  let selectedWorkspace = workspace
  const config = { getWorkspacePath: async () => selectedWorkspace, getLanguage: async () => 'zh-CN' } as unknown as ConfigStore
  const repository = new WorkspaceRepository(config)
  const documents = { openLocal: vi.fn(async (path: string, pin?: string) => ({ path, pin })) }
  const service = new LocalFoldersService(repository, documents as never, config)
  selection.paths = [first, second]
  return { root, workspace, first, second, repository, service, documents, config, switchWorkspace: (path: string) => { selectedWorkspace = path } }
}

it('adds multiple roots, deduplicates repeated picks and restores them from the workspace', async () => {
  const { service, repository, config } = await fixture()
  const saved = await service.addFromDialog()
  expect(saved.map(folder => folder.name)).toEqual(['articles', 'slides'])
  expect(await service.addFromDialog()).toEqual(saved)
  const reopened = new LocalFoldersService(new WorkspaceRepository(config), {} as never, config)
  expect(await reopened.list()).toEqual(saved)
  expect((await repository.readIndex()).documents).toEqual([])
})

it('lists nested directories and supported documents, and opens the registered relative file', async () => {
  const { service, first, workspace, documents } = await fixture()
  const [folder] = await service.addFromDialog()
  expect((await service.browse({ folderId: folder.id, relativePath: '' })).entries).toEqual([
    { name: 'nested', relativePath: 'nested', kind: 'folder' },
    { name: 'paper.pdf', relativePath: 'paper.pdf', kind: 'document', documentKind: 'pdf' }
  ])
  expect((await service.browse({ folderId: folder.id, relativePath: 'nested' })).entries[0]).toMatchObject({ relativePath: 'nested/deck.pptx', documentKind: 'pptx' })
  await service.open({ folderId: folder.id, relativePath: 'paper.pdf' })
  expect(documents.openLocal).toHaveBeenCalledWith(join(first, 'paper.pdf'), workspace)
})

it('rejects foreign roots, traversal and links escaping a picked directory', async () => {
  const { service, root, first } = await fixture()
  const [folder] = await service.addFromDialog()
  for (const relativePath of ['../slides', join(root, 'slides'), 'paper.pdf:stream']) await expect(service.browse({ folderId: folder.id, relativePath })).rejects.toThrow()
  await expect(service.open({ folderId: 'missing', relativePath: 'paper.pdf' })).rejects.toThrow()
  await symlink(join(root, 'slides'), join(first, 'escape'), process.platform === 'win32' ? 'junction' : 'dir')
  await expect(service.browse({ folderId: folder.id, relativePath: 'escape' })).rejects.toThrow()
  await expect(service.open({ folderId: folder.id, relativePath: 'ignored.png' })).rejects.toThrow(/PDF/)
})

it('removes only the library entry and isolates roots between workspaces', async () => {
  const { service, first, root, switchWorkspace } = await fixture()
  const [folder] = await service.addFromDialog()
  await service.remove(folder.id)
  expect((await service.list()).map(item => item.id)).not.toContain(folder.id)
  expect(await readFile(join(first, 'paper.pdf'), 'utf8')).toBe('synthetic pdf fixture')
  const next = join(root, 'other-workspace'); await mkdir(next); switchWorkspace(next)
  expect(await service.list()).toEqual([])
  await expect(service.browse({ folderId: folder.id, relativePath: '' })).rejects.toThrow()
})
