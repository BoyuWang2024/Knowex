/** Context-isolated bridge; exposes typed IPC calls but no credentials or business logic. */
import { contextBridge, ipcRenderer } from 'electron'
import type { KnowexApi } from '../shared/contracts/ipc'
import { IPC_CHANNELS } from '../shared/contracts/channels'
import { agentIPCEventSchema } from '../shared/contracts/schemas/agent'

const api: KnowexApi = {
  window: {
    control: command => ipcRenderer.invoke(IPC_CHANNELS.windowControl, command),
    openDocument: (documentId, onlyIfOutside) => ipcRenderer.invoke(IPC_CHANNELS.windowDocument, { documentId, onlyIfOutside })
  },
  library: {
    list: () => ipcRenderer.invoke(IPC_CHANNELS.libraryList),
    mutate: input => ipcRenderer.invoke(IPC_CHANNELS.libraryMutate, input)
  },
  skills: {
    list: () => ipcRenderer.invoke(IPC_CHANNELS.skillsList),
    detail: id => ipcRenderer.invoke(IPC_CHANNELS.skillsDetail, id),
    preview: input => ipcRenderer.invoke(IPC_CHANNELS.skillsPreview, input),
    install: input => ipcRenderer.invoke(IPC_CHANNELS.skillsInstall, input),
    setEnabled: input => ipcRenderer.invoke(IPC_CHANNELS.skillsSetEnabled, input),
    remove: id => ipcRenderer.invoke(IPC_CHANNELS.skillsRemove, id),
    run: input => ipcRenderer.invoke(IPC_CHANNELS.skillsRun, input),
    cancel: requestId => ipcRenderer.invoke(IPC_CHANNELS.skillsCancel, requestId),
    search: query => ipcRenderer.invoke(IPC_CHANNELS.skillsSearch, { query }),
    save: input => ipcRenderer.invoke(IPC_CHANNELS.skillsSave, input),
    history: () => ipcRenderer.invoke(IPC_CHANNELS.skillsHistory),
    readSaved: id => ipcRenderer.invoke(IPC_CHANNELS.skillsReadSaved, id)
  },
  folders: {
    list: () => ipcRenderer.invoke(IPC_CHANNELS.foldersList),
    add: () => ipcRenderer.invoke(IPC_CHANNELS.foldersAdd),
    remove: folderId => ipcRenderer.invoke(IPC_CHANNELS.foldersRemove, folderId),
    browse: input => ipcRenderer.invoke(IPC_CHANNELS.foldersBrowse, input),
    open: input => ipcRenderer.invoke(IPC_CHANNELS.foldersOpen, input)
  },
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
    list: (documentId) => ipcRenderer.invoke(IPC_CHANNELS.regionList, documentId),
    listTrash: (documentId) => ipcRenderer.invoke(IPC_CHANNELS.regionTrashList, documentId),
    restore: (regionId) => ipcRenderer.invoke(IPC_CHANNELS.regionRestore, regionId),
    purge: (regionId) => ipcRenderer.invoke(IPC_CHANNELS.regionPurge, regionId)
  },
  memory: {
    getSettings: () => ipcRenderer.invoke(IPC_CHANNELS.memoryGetSettings),
    saveSettings: (input) => ipcRenderer.invoke(IPC_CHANNELS.memorySaveSettings, input),
    getStatus: () => ipcRenderer.invoke(IPC_CHANNELS.memoryGetStatus),
    remember: (input) => ipcRenderer.invoke(IPC_CHANNELS.memoryRemember, input),
    getFact: (input) => ipcRenderer.invoke(IPC_CHANNELS.memoryGetFact, input),
    listFacts: () => ipcRenderer.invoke(IPC_CHANNELS.memoryListFacts),
    recall: (input) => ipcRenderer.invoke(IPC_CHANNELS.memoryRecall, input),
    entity: (input) => ipcRenderer.invoke(IPC_CHANNELS.memoryEntity, input),
    correct: (input) => ipcRenderer.invoke(IPC_CHANNELS.memoryCorrect, input),
    updateNotability: (input) => ipcRenderer.invoke(IPC_CHANNELS.memoryUpdateNotability, input),
    forget: (input) => ipcRenderer.invoke(IPC_CHANNELS.memoryForget, input),
    purge: (input) => ipcRenderer.invoke(IPC_CHANNELS.memoryPurge, input),
    checkConsistency: () => ipcRenderer.invoke(IPC_CHANNELS.memoryCheckConsistency),
    rebuildIndex: (input) => ipcRenderer.invoke(IPC_CHANNELS.memoryRebuildIndex, input),
    deleteDerivedIndex: () => ipcRenderer.invoke(IPC_CHANNELS.memoryDeleteDerivedIndex),
    revealSource: (input) => ipcRenderer.invoke(IPC_CHANNELS.memoryRevealSource, input),
    listActivity: () => ipcRenderer.invoke(IPC_CHANNELS.memoryActivityList),
    activitySummary: () => ipcRenderer.invoke(IPC_CHANNELS.memoryActivitySummary),
    retryActivity: (jobId) => ipcRenderer.invoke(IPC_CHANNELS.memoryActivityRetry, { jobId }),
    clearActivity: () => ipcRenderer.invoke(IPC_CHANNELS.memoryActivityClear),
    synthesize: (input) => ipcRenderer.invoke(IPC_CHANNELS.memorySynthesize, input),
    previewBackfill: (input) => ipcRenderer.invoke(IPC_CHANNELS.memoryBackfillPreview, input),
    startBackfill: (input) => ipcRenderer.invoke(IPC_CHANNELS.memoryBackfillStart, input),
    getBackfillStatus: () => ipcRenderer.invoke(IPC_CHANNELS.memoryBackfillStatus),
    pauseBackfill: runId => ipcRenderer.invoke(IPC_CHANNELS.memoryBackfillPause, { runId }),
    resumeBackfill: runId => ipcRenderer.invoke(IPC_CHANNELS.memoryBackfillResume, { runId }),
    cancelBackfill: runId => ipcRenderer.invoke(IPC_CHANNELS.memoryBackfillCancel, { runId }),
    diagnostics: () => ipcRenderer.invoke(IPC_CHANNELS.memoryDiagnostics),
    onChanged: (listener) => {
      const handler = (): void => listener()
      ipcRenderer.on(IPC_CHANNELS.memoryChanged, handler)
      return () => ipcRenderer.removeListener(IPC_CHANNELS.memoryChanged, handler)
    },
    onActivityChanged: (listener) => {
      const handler = (): void => listener()
      ipcRenderer.on(IPC_CHANNELS.memoryActivityChanged, handler)
      return () => ipcRenderer.removeListener(IPC_CHANNELS.memoryActivityChanged, handler)
    }
  },
  video: {
    open: (input) => ipcRenderer.invoke(IPC_CHANNELS.videoOpen, input),
    openLocal: () => ipcRenderer.invoke(IPC_CHANNELS.videoOpenLocal),
    openRecent: (videoId) => ipcRenderer.invoke(IPC_CHANNELS.videoOpenRecent, videoId),
    list: () => ipcRenderer.invoke(IPC_CHANNELS.videoList),
    updatePosition: (input) => ipcRenderer.invoke(IPC_CHANNELS.videoUpdatePosition, input),
    captureFrame: (input) => ipcRenderer.invoke(IPC_CHANNELS.videoCaptureFrame, input),
    ask: (input) => ipcRenderer.invoke(IPC_CHANNELS.videoAsk, input),
    startAgentAsk: (input) => ipcRenderer.invoke(IPC_CHANNELS.videoAgentAskStart, input),
    completeAgentAsk: (input) => ipcRenderer.invoke(IPC_CHANNELS.videoAgentAskComplete, input),
    cancel: (requestId) => ipcRenderer.invoke(IPC_CHANNELS.videoCancelAsk, { requestId }),
    listKnowledge: (videoId) => ipcRenderer.invoke(IPC_CHANNELS.videoKnowledgeList, videoId),
    saveConversation: (input) => ipcRenderer.invoke(IPC_CHANNELS.videoConversationSave, input),
    updateKnowledge: (input) => ipcRenderer.invoke(IPC_CHANNELS.videoKnowledgeUpdate, input),
    importTranscript: (input) => ipcRenderer.invoke(IPC_CHANNELS.videoTranscriptImport, input),
    transcriptWindow: (input) => ipcRenderer.invoke(IPC_CHANNELS.videoTranscriptWindow, input)
  },
  ai: {
    translate: input => ipcRenderer.invoke(IPC_CHANNELS.aiTranslate, input),
    getSettings: () => ipcRenderer.invoke(IPC_CHANNELS.aiGetSettings),
    listConnections: () => ipcRenderer.invoke(IPC_CHANNELS.aiGetSettings).then((settings) => settings.connections),
    getProviderPresets: () => ipcRenderer.invoke(IPC_CHANNELS.aiGetProviderPresets),
    saveSettings: (input) => ipcRenderer.invoke(IPC_CHANNELS.aiSaveSettings, input),
    saveConnection: (input) => ipcRenderer.invoke(IPC_CHANNELS.aiSaveConnection, input),
    setActiveConnection: (connectionId) => ipcRenderer.invoke(IPC_CHANNELS.aiSetActiveConnection, { connectionId }),
    deleteConnection: (connectionId) => ipcRenderer.invoke(IPC_CHANNELS.aiDeleteConnection, { connectionId }),
    testConnection: (input) => ipcRenderer.invoke(IPC_CHANNELS.aiTestConnection, input),
    discoverModels: (input) => ipcRenderer.invoke(IPC_CHANNELS.aiDiscoverModels, input),
    verifyTextCapability: (input) => ipcRenderer.invoke(IPC_CHANNELS.aiVerifyTextCapability, input),
    verifyImageCapability: (input) => ipcRenderer.invoke(IPC_CHANNELS.aiVerifyImageCapability, input),
    detectLocalTools: (input) => ipcRenderer.invoke(IPC_CHANNELS.aiDetectLocalTools, input),
    testLocalTool: (input) => ipcRenderer.invoke(IPC_CHANNELS.aiTestLocalTool, input),
    ask: (input) => ipcRenderer.invoke(IPC_CHANNELS.aiAsk, input),
    recognizeImage: (input) => ipcRenderer.invoke(IPC_CHANNELS.aiRecognizeImage, input),
    cancel: (requestId) => ipcRenderer.invoke(IPC_CHANNELS.aiCancel, { requestId }),
    agent: {
      start: (input) => ipcRenderer.invoke(IPC_CHANNELS.aiAgentStart, input),
      cancel: (requestId) => ipcRenderer.invoke(IPC_CHANNELS.aiAgentCancel, { requestId }),
      subscribe: (listener) => {
        const handler = (_event: Electron.IpcRendererEvent, payload: unknown): void => {
          const parsed = agentIPCEventSchema.safeParse(payload)
          if (parsed.success) listener(parsed.data)
        }
        ipcRenderer.on(IPC_CHANNELS.aiAgentEvent, handler)
        return () => ipcRenderer.removeListener(IPC_CHANNELS.aiAgentEvent, handler)
      }
    }
  },
  research: {
    search: input => ipcRenderer.invoke(IPC_CHANNELS.researchSearch, input),
    cancel: requestId => ipcRenderer.invoke(IPC_CHANNELS.researchCancel, { requestId })
  },
  exa: {
    getSettings: () => ipcRenderer.invoke(IPC_CHANNELS.exaGetSettings),
    saveSettings: (input) => ipcRenderer.invoke(IPC_CHANNELS.exaSaveSettings, input),
    testConnection: () => ipcRenderer.invoke(IPC_CHANNELS.exaTestConnection),
    search: (input) => ipcRenderer.invoke(IPC_CHANNELS.exaSearch, input),
    getContent: (input) => ipcRenderer.invoke(IPC_CHANNELS.exaGetContent, input),
    openSource: (url) => ipcRenderer.invoke(IPC_CHANNELS.exaOpenSource, { url })
  },
  preferences: {
    get: () => ipcRenderer.invoke(IPC_CHANNELS.preferencesGet),
    save: (input) => ipcRenderer.invoke(IPC_CHANNELS.preferencesSave, input)
  },
  zotero: {
    check: () => ipcRenderer.invoke(IPC_CHANNELS.zoteroCheck),
    list: () => ipcRenderer.invoke(IPC_CHANNELS.zoteroList),
    open: (attachmentKey, options) => ipcRenderer.invoke(IPC_CHANNELS.zoteroOpen, attachmentKey, options),
    getSyncPreference: (attachmentKey) => ipcRenderer.invoke(IPC_CHANNELS.zoteroSyncPreferenceGet, attachmentKey),
    saveSyncPreference: (input) => ipcRenderer.invoke(IPC_CHANNELS.zoteroSyncPreferenceSave, input),
    getSettings: () => ipcRenderer.invoke(IPC_CHANNELS.zoteroGetSettings),
    saveSettings: (input) => ipcRenderer.invoke(IPC_CHANNELS.zoteroSaveSettings, input),
    export: (documentId) => ipcRenderer.invoke(IPC_CHANNELS.zoteroExport, documentId)
  },
  onboarding: {
    get: () => ipcRenderer.invoke(IPC_CHANNELS.onboardingGet),
    complete: () => ipcRenderer.invoke(IPC_CHANNELS.onboardingComplete)
  },
  help: {
    getUserGuide: (language) => ipcRenderer.invoke(IPC_CHANNELS.helpGetUserGuide, { language }),
    showAbout: () => ipcRenderer.invoke(IPC_CHANNELS.helpShowAbout)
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
  clipboard: {
    onImage: (listener) => {
      const handler = (_event: Electron.IpcRendererEvent, dataUrl: string): void => listener(dataUrl)
      ipcRenderer.on(IPC_CHANNELS.clipboardImage, handler)
      return () => ipcRenderer.removeListener(IPC_CHANNELS.clipboardImage, handler)
    }
  },
  menu: {
    open: (input) => ipcRenderer.invoke(IPC_CHANNELS.menuOpen, input),
    onCommand: (listener) => {
      const handler = (_event: Electron.IpcRendererEvent, command: Parameters<typeof listener>[0]): void => listener(command)
      ipcRenderer.on(IPC_CHANNELS.menuCommand, handler)
      return () => ipcRenderer.removeListener(IPC_CHANNELS.menuCommand, handler)
    }
  }
}

contextBridge.exposeInMainWorld('knowex', api)
