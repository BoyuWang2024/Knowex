/** Trusted document/library actions; native picking authorizes folder roots. */
import { libraryMutationSchema } from '../../shared/contracts/schemas/library'
import { z } from 'zod'
import { localFolderIdSchema, localFolderLocationSchema } from '../../shared/contracts/schemas/library-folders'
import { IPC_CHANNELS } from '../../shared/contracts/channels'
import type { AppServices } from '../app-services'
import { registerTrustedHandler } from './trusted-ipc-sender'

export function registerDocumentHandlers({ documents, repository, folders }: AppServices): void {
  registerTrustedHandler(IPC_CHANNELS.documentOpen, () => documents.openFromDialog())
  registerTrustedHandler(IPC_CHANNELS.documentOpenRecent, (_, documentId: unknown) => documents.openRecent(z.string().min(1).parse(documentId)))
  registerTrustedHandler(IPC_CHANNELS.libraryList, () => repository.listLibraryFolders())
  registerTrustedHandler(IPC_CHANNELS.libraryMutate, (_, input: unknown) => repository.updateLibrary(libraryMutationSchema.parse(input)))
  registerTrustedHandler(IPC_CHANNELS.documentList, () => repository.listDocuments())
  registerTrustedHandler(IPC_CHANNELS.foldersList, () => folders.list())
  registerTrustedHandler(IPC_CHANNELS.foldersAdd, () => folders.addFromDialog())
  registerTrustedHandler(IPC_CHANNELS.foldersRemove, (_, id: unknown) => folders.remove(localFolderIdSchema.parse(id)))
  registerTrustedHandler(IPC_CHANNELS.foldersBrowse, (_, input: unknown) => folders.browse(localFolderLocationSchema.parse(input)))
  registerTrustedHandler(IPC_CHANNELS.foldersOpen, (_, input: unknown) => folders.open(localFolderLocationSchema.parse(input)))
}
