import { ipcMain } from 'electron'
import { z } from 'zod'
import { saveZoteroSettingsInputSchema, saveZoteroSyncPreferenceInputSchema, zoteroOpenOptionsSchema } from '../../shared/contracts/ipc'
import { IPC_CHANNELS } from '../../shared/contracts/channels'
import type { AppServices } from '../app-services'

export function registerZoteroHandlers({ config, regions, zotero, zoteroWeb }: AppServices): void {
  ipcMain.handle(IPC_CHANNELS.zoteroCheck, () => zotero.checkConnection())
  ipcMain.handle(IPC_CHANNELS.zoteroList, () => zotero.listAttachments())
  ipcMain.handle(IPC_CHANNELS.zoteroOpen, async (_, key: unknown, options: unknown) => {
    const attachmentKey = z.string().min(1).parse(key)
    const parsedOptions = zoteroOpenOptionsSchema.parse(options)
    const result = await zotero.openAttachment(attachmentKey)
    let importedCount = 0
    let exportedCount = 0
    if (parsedOptions.importAnnotations) {
      const imported = await zotero.listImportedRecords(attachmentKey, result.document.zoteroParentItemKey)
      importedCount = await regions.importZotero(result.document.id, imported)
    }
    if (parsedOptions.exportKnowex) exportedCount = await zoteroWeb.exportDocument(result.document.id)
    return { result, importedCount, exportedCount }
  })
  ipcMain.handle(IPC_CHANNELS.zoteroSyncPreferenceGet, (_, key: unknown) => config.getZoteroSyncPreference(z.string().regex(/^[A-Z0-9]{8}$/i).parse(key)))
  ipcMain.handle(IPC_CHANNELS.zoteroSyncPreferenceSave, (_, input: unknown) => config.saveZoteroSyncPreference(saveZoteroSyncPreferenceInputSchema.parse(input)))
  ipcMain.handle(IPC_CHANNELS.zoteroGetSettings, () => config.getZoteroSettings())
  ipcMain.handle(IPC_CHANNELS.zoteroSaveSettings, (_, input: unknown) => config.saveZoteroSettings(saveZoteroSettingsInputSchema.parse(input)))
  ipcMain.handle(IPC_CHANNELS.zoteroExport, (_, documentId: unknown) => zoteroWeb.exportDocument(z.string().min(1).parse(documentId)))
}
