import { dialog, ipcMain, shell } from 'electron'
import { access } from 'node:fs/promises'
import { join } from 'node:path'
import { z } from 'zod'
import { IPC_CHANNELS } from '../../shared/contracts/channels'
import type { AppServices } from '../app-services'

export function registerWorkspaceHandlers({ config, repository }: AppServices): void {
  ipcMain.handle(IPC_CHANNELS.workspaceGet, async () => {
    const path = await config.getWorkspacePath()
    return { path, ready: Boolean(path) }
  })

  ipcMain.handle(IPC_CHANNELS.workspaceChoose, async () => {
    const language = await config.getLanguage()
    const selection = await dialog.showOpenDialog({
      title: language === 'zh-CN' ? '选择 Knowex 工作区' : 'Choose a Knowex Workspace',
      properties: ['openDirectory', 'createDirectory']
    })
    if (selection.canceled || !selection.filePaths[0]) {
      const path = await config.getWorkspacePath()
      return { path, ready: Boolean(path) }
    }
    await config.setWorkspacePath(selection.filePaths[0])
    await repository.ensureWorkspace()
    return { path: selection.filePaths[0], ready: true }
  })

  ipcMain.handle(IPC_CHANNELS.workspacePaths, async (_, documentId: unknown) => {
    const workspacePath = await config.getWorkspacePath()
    const parsedDocumentId = documentId == null ? undefined : z.string().min(1).parse(documentId)
    return {
      workspacePath,
      notesDirectory: workspacePath ? join(workspacePath, 'notes') : null,
      documentNotePath: workspacePath && parsedDocumentId ? join(workspacePath, 'notes', `${parsedDocumentId}.md`) : null
    }
  })

  ipcMain.handle(IPC_CHANNELS.workspaceOpen, async () => {
    const workspacePath = await repository.ensureWorkspace()
    const error = await shell.openPath(workspacePath)
    if (error) throw new Error(error)
  })

  ipcMain.handle(IPC_CHANNELS.workspaceRevealNote, async (_, documentId: unknown) => {
    const id = z.string().min(1).parse(documentId)
    const workspacePath = await repository.ensureWorkspace()
    const notePath = join(workspacePath, 'notes', `${id}.md`)
    try {
      await access(notePath)
      shell.showItemInFolder(notePath)
    } catch {
      const error = await shell.openPath(join(workspacePath, 'notes'))
      if (error) throw new Error(error)
    }
  })
}
