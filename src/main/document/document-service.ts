/** Opens selected sources into stable records, binding every result to its workspace.
 * Presentation caches use the existing document identity, never a shared basename;
 * reopening preserves index metadata and never changes annotation identity. */
import { dialog } from 'electron'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { basename, extname, join, resolve } from 'node:path'
import type { DocumentKind, DocumentRecord, OpenDocumentResult } from '../../shared/domain/models'
import { WorkspaceRepository } from '../storage/workspace-repository'
import { PresentationConverter } from './presentation-converter'
import { ConfigStore } from '../storage/config-store'
import { serializeFileOperation } from '../storage/file-operation-queue'

export class DocumentService {
  constructor(
    private readonly repository: WorkspaceRepository,
    private readonly converter: PresentationConverter,
    private readonly config: ConfigStore
  ) {}

  async openFromDialog(): Promise<OpenDocumentResult | null> {
    const workspacePath = await this.repository.ensureWorkspace()
    const language = await this.config.getLanguage()
    const selection = await dialog.showOpenDialog({
      title: language === 'zh-CN' ? '打开科研文献' : 'Open a Research Document',
      properties: ['openFile'],
      filters: [
        { name: language === 'zh-CN' ? '科研文献' : 'Research Documents', extensions: ['pdf', 'ppt', 'pptx'] },
        { name: 'PDF', extensions: ['pdf'] },
        { name: 'PowerPoint', extensions: ['ppt', 'pptx'] }
      ]
    })
    if (selection.canceled || !selection.filePaths[0]) return null
    return this.openLocal(selection.filePaths[0], workspacePath)
  }

  async openLocal(sourcePath: string, expectedWorkspacePath?: string): Promise<OpenDocumentResult> {
    const workspacePath = await this.repository.ensureWorkspace()
    if (expectedWorkspacePath && workspacePath !== expectedWorkspacePath) throw new Error('Workspace changed while opening the document. Retry in the current workspace.')
    const extension = extname(sourcePath).toLowerCase().slice(1)
    if (!['pdf', 'ppt', 'pptx'].includes(extension)) throw new Error('Knowex supports PDF, PPT, and PPTX files.')

    const kind = extension as DocumentKind
    const id = stableDocumentId(`local:${resolve(sourcePath).toLowerCase()}`)
    const readablePath = kind === 'pdf'
      ? sourcePath
      : await this.converter.convert(sourcePath, join(workspacePath, '.knowex', 'imports', id))

    const document: DocumentRecord = {
      id,
      title: basename(sourcePath, extname(sourcePath)),
      kind,
      source: 'local',
      sourcePath: readablePath,
      sourceName: basename(sourcePath),
      openedAt: new Date().toISOString()
    }
    const bytes = await this.readDocumentFile(readablePath)
    const saved = await this.repository.editDocument(id, current => ({ ...current, ...document }), workspacePath)
    return this.result(saved, bytes, workspacePath)
  }

  async openRecent(documentId: string): Promise<OpenDocumentResult> {
    const workspacePath = await this.repository.ensureWorkspace()
    const document = await this.repository.getDocument(documentId, workspacePath)
    if (!document.sourcePath) throw new Error('The local copy for this document is unavailable. Open it from its source again.')
    const bytes = await this.readDocumentFile(document.sourcePath)
    const reopened = await this.repository.editDocument(documentId, current => {
      if (!current) throw new Error('This document is not present in the current workspace.')
      return { ...current, openedAt: new Date().toISOString() }
    }, workspacePath)
    return this.result(reopened, bytes, workspacePath)
  }

  async importBytes(options: {
    identity: string
    title: string
    filename: string
    bytes: Uint8Array
    zoteroItemKey: string
    zoteroParentItemKey?: string
    collectionPath?: string[]
  }, expectedWorkspacePath?: string): Promise<OpenDocumentResult> {
    const workspacePath = await this.repository.ensureWorkspace()
    if (expectedWorkspacePath && workspacePath !== expectedWorkspacePath) throw new Error('Workspace changed while importing the document. Retry in the current workspace.')
    const id = stableDocumentId(options.identity)
    const storedPath = join(workspacePath, '.knowex', 'imports', `${id}.pdf`)
    // The attachment file and its index commit share one import queue. The
    // repository independently merges current metadata under its index queue.
    return serializeFileOperation(storedPath, async () => {
      if (await this.repository.ensureWorkspace() !== workspacePath) throw new Error('Workspace changed while importing the document. Retry in the current workspace.')
      await copyFileToBuffer(options.bytes, `${storedPath}.tmp`, storedPath)
      const document = await this.repository.editDocument(id, existing => ({
        ...existing,
        id,
        title: options.title || basename(options.filename, extname(options.filename)),
        kind: 'pdf',
        source: 'zotero',
        sourcePath: storedPath,
        sourceName: options.filename,
        zoteroItemKey: options.zoteroItemKey,
        zoteroParentItemKey: options.zoteroParentItemKey,
        zoteroExportNoteKey: existing?.zoteroExportNoteKey,
        collectionPath: options.collectionPath ?? existing?.collectionPath,
        openedAt: new Date().toISOString()
      }), workspacePath)
      return this.result(document, options.bytes, workspacePath)
    })
  }

  private async readDocumentFile(path: string): Promise<Uint8Array> {
    try { return await readFile(path) }
    catch (error) {
      const code = (error as NodeJS.ErrnoException).code
      if (code !== 'ENOENT' && code !== 'EACCES' && code !== 'EPERM') throw error
      const en = await this.config.getLanguage() === 'en-US'
      throw new Error(en ? `Cannot open “${basename(path)}”. Check its location and access, then open it again. Existing notes are retained.` : `无法打开“${basename(path)}”。请检查文件是否移动或无权访问，再从当前位置打开。已有笔记仍保留。`)
    }
  }

  private async result(document: DocumentRecord, bytes: Uint8Array, workspacePath: string): Promise<OpenDocumentResult> {
    return {
      workspacePath,
      document,
      bytes: new Uint8Array(bytes),
      regions: await this.repository.listRegions(document.id, workspacePath)
    }
  }
}

export function stableDocumentId(identity: string): string {
  return `doc-${createHash('sha256').update(identity).digest('hex').slice(0, 24)}`
}

async function copyFileToBuffer(bytes: Uint8Array, temporaryPath: string, finalPath: string): Promise<void> {
  const { writeFile, rename } = await import('node:fs/promises')
  await writeFile(temporaryPath, bytes)
  await rename(temporaryPath, finalPath)
}
