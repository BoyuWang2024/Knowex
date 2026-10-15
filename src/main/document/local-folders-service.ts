/** Read-only browsing beneath OS-picked roots; the workspace stores references,
 * while DocumentService owns document identities, conversion and opening. */
import { dialog } from 'electron'
import { createHash } from 'node:crypto'
import { readdir, realpath, stat } from 'node:fs/promises'
import { basename, extname, isAbsolute, join, relative, resolve } from 'node:path'
import type { DocumentKind, LocalFolder, LocalFolderEntry, LocalFolderListing, OpenDocumentResult } from '../../shared/domain/models'
import type { ConfigStore } from '../storage/config-store'
import type { WorkspaceRepository } from '../storage/workspace-repository'
import type { DocumentService } from './document-service'

export interface LocalFolderLocation { folderId: string; relativePath: string }
const DOCUMENT_KINDS = new Set(['pdf', 'ppt', 'pptx'])
const ENTRY_LIMIT = 1000

export class LocalFoldersService {
  constructor(private readonly repository: WorkspaceRepository, private readonly documents: DocumentService, private readonly config: ConfigStore) {}

  list(): Promise<LocalFolder[]> { return this.repository.listLocalFolders() }

  async addFromDialog(): Promise<LocalFolder[]> {
    const workspace = await this.repository.ensureWorkspace()
    const language = await this.config.getLanguage()
    const choice = await dialog.showOpenDialog({ title: language === 'zh-CN' ? '添加资料文件夹' : 'Add library folders', properties: ['openDirectory', 'multiSelections'] })
    if (choice.canceled || !choice.filePaths.length) return this.repository.listLocalFolders(workspace)
    const folders = await Promise.all(choice.filePaths.map(async value => {
      const path = await realpath(value)
      if (!(await stat(path)).isDirectory()) throw new Error('Choose a folder. / 请选择文件夹。')
      const identity = process.platform === 'win32' ? path.toLowerCase() : path
      return { id: 'folder-' + createHash('sha256').update(identity).digest('hex').slice(0, 24), name: basename(path) || path, path, addedAt: new Date().toISOString() }
    }))
    await this.repository.addLocalFolders(folders, workspace)
    return this.repository.listLocalFolders(workspace)
  }

  async remove(folderId: string): Promise<LocalFolder[]> {
    await this.repository.removeLocalFolder(folderId)
    return this.list()
  }

  async browse(input: LocalFolderLocation): Promise<LocalFolderListing> {
    const { folder } = await this.context(input.folderId)
    const path = await confinedPath(folder.path, input.relativePath)
    const files = await readdir(path, { withFileTypes: true })
    const entries: LocalFolderEntry[] = []
    for (const file of files) {
      const relativePath = relative(folder.path, join(path, file.name)).replaceAll('\\', '/')
      if (file.isDirectory()) entries.push({ name: file.name, relativePath, kind: 'folder' })
      else if (file.isFile()) {
        const kind = extname(file.name).slice(1).toLowerCase()
        if (DOCUMENT_KINDS.has(kind)) entries.push({ name: file.name, relativePath, kind: 'document', documentKind: kind as DocumentKind })
      }
      // Symlink entries are not traversed from the tree; direct requests are
      // separately checked against the real registered root below.
    }
    entries.sort((a, b) => Number(b.kind === 'folder') - Number(a.kind === 'folder') || a.name.localeCompare(b.name, 'zh-CN', { numeric: true }))
    return { entries: entries.slice(0, ENTRY_LIMIT), truncated: entries.length > ENTRY_LIMIT }
  }

  async open(input: LocalFolderLocation): Promise<OpenDocumentResult> {
    const { folder, workspace } = await this.context(input.folderId)
    const path = await confinedPath(folder.path, input.relativePath)
    if (!(await stat(path)).isFile() || !DOCUMENT_KINDS.has(extname(path).slice(1).toLowerCase())) throw new Error('Choose a PDF, PPT or PPTX document. / 请选择 PDF、PPT 或 PPTX 文档。')
    return this.documents.openLocal(path, workspace)
  }

  private async context(folderId: string): Promise<{ folder: LocalFolder; workspace: string }> {
    const workspace = await this.repository.ensureWorkspace()
    const folder = (await this.repository.listLocalFolders(workspace)).find(item => item.id === folderId)
    if (!folder) throw new Error('Folder is not registered in this workspace. / 当前工作区未添加此文件夹。')
    return { folder, workspace }
  }
}

async function confinedPath(root: string, input: string): Promise<string> {
  if (isAbsolute(input) || /[:\0]/.test(input) || input.split(/[\\/]/).includes('..')) throw new Error('Invalid relative library path.')
  const path = await realpath(resolve(root, input)).catch(() => { throw new Error('Folder or file is unavailable. Add its current location again. / 文件夹或文件已移动或不可用，请重新添加当前位置。') })
  const offset = relative(root, path)
  if (isAbsolute(offset) || offset === '..' || offset.startsWith('..\\') || offset.startsWith('../')) throw new Error('Library path is outside the selected folder.')
  return path
}
