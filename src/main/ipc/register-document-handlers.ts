import { ipcMain } from 'electron'
import { z } from 'zod'
import { IPC_CHANNELS } from '../../shared/contracts/channels'
import type { AppServices } from '../app-services'

export function registerDocumentHandlers({ documents, repository }: AppServices): void {
  ipcMain.handle(IPC_CHANNELS.documentOpen, () => documents.openFromDialog())
  ipcMain.handle(IPC_CHANNELS.documentOpenRecent, (_, documentId: unknown) => documents.openRecent(z.string().min(1).parse(documentId)))
  ipcMain.handle(IPC_CHANNELS.documentList, () => repository.listDocuments())
}
