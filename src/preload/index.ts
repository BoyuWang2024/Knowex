import { contextBridge, ipcRenderer } from 'electron'
import type { KnowexApi } from '../shared/contracts/ipc'
import { IPC_CHANNELS } from '../shared/contracts/channels'

const api: KnowexApi = {
  workspace: {
    get: () => ipcRenderer.invoke(IPC_CHANNELS.workspaceGet),
    choose: () => ipcRenderer.invoke(IPC_CHANNELS.workspaceChoose),
    paths: (documentId) => ipcRenderer.invoke(IPC_CHANNELS.workspacePaths, documentId),
    open: () => ipcRenderer.invoke(IPC_CHANNELS.workspaceOpen),
    revealNote: (documentId) => ipcRenderer.invoke(IPC_CHANNELS.workspaceRevealNote, documentId)
  },
  document: {
    open: () => ipcRenderer.invoke(IPC_CHANNELS.documentOpen),
    openRecent: (documentId) => ipcRenderer.invoke(IPC_CHANNELS.documentOpenRecent, documentId),
    list: () => ipcRenderer.invoke(IPC_CHANNELS.documentList)
  },
  region: {
    create: (input) => ipcRenderer.invoke(IPC_CHANNELS.regionCreate, input),
    createMarkup: (input) => ipcRenderer.invoke(IPC_CHANNELS.regionCreateMarkup, input),
    update: (input) => ipcRenderer.invoke(IPC_CHANNELS.regionUpdate, input),
    delete: (regionId) => ipcRenderer.invoke(IPC_CHANNELS.regionDelete, regionId),
    list: (documentId) => ipcRenderer.invoke(IPC_CHANNELS.regionList, documentId)
  },
  ai: {
    getSettings: () => ipcRenderer.invoke(IPC_CHANNELS.aiGetSettings),
    saveSettings: (input) => ipcRenderer.invoke(IPC_CHANNELS.aiSaveSettings, input),
    ask: (input) => ipcRenderer.invoke(IPC_CHANNELS.aiAsk, input)
  },
  zotero: {
    check: () => ipcRenderer.invoke(IPC_CHANNELS.zoteroCheck),
    list: () => ipcRenderer.invoke(IPC_CHANNELS.zoteroList),
    open: (attachmentKey, options) => ipcRenderer.invoke(IPC_CHANNELS.zoteroOpen, attachmentKey, options),
    getSettings: () => ipcRenderer.invoke(IPC_CHANNELS.zoteroGetSettings),
    saveSettings: (input) => ipcRenderer.invoke(IPC_CHANNELS.zoteroSaveSettings, input),
    export: (documentId) => ipcRenderer.invoke(IPC_CHANNELS.zoteroExport, documentId)
  },
  onboarding: {
    get: () => ipcRenderer.invoke(IPC_CHANNELS.onboardingGet),
    complete: () => ipcRenderer.invoke(IPC_CHANNELS.onboardingComplete)
  },
  language: {
    get: () => ipcRenderer.invoke(IPC_CHANNELS.languageGet),
    set: (language) => ipcRenderer.invoke(IPC_CHANNELS.languageSet, language),
    onChanged: (listener) => {
      const handler = (_event: Electron.IpcRendererEvent, language: Parameters<typeof listener>[0]): void => listener(language)
      ipcRenderer.on(IPC_CHANNELS.languageChanged, handler)
      return () => ipcRenderer.removeListener(IPC_CHANNELS.languageChanged, handler)
    }
  },
  menu: {
    onCommand: (listener) => {
      const handler = (_event: Electron.IpcRendererEvent, command: Parameters<typeof listener>[0]): void => listener(command)
      ipcRenderer.on(IPC_CHANNELS.menuCommand, handler)
      return () => ipcRenderer.removeListener(IPC_CHANNELS.menuCommand, handler)
    }
  }
}

contextBridge.exposeInMainWorld('knowex', api)
