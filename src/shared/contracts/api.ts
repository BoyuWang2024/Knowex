/** Typed, renderer-visible API exposed by the context-isolated preload bridge. */
import type {
  AISettingsPublic,
  AIConnectionPublic,
  AIConnectionTestPublic,
  AIProviderPresetPublic,
  AppLanguage,
  AppSettingsPublic,
  CapabilityVerificationPublic,
  DocumentRecord,
  ExaConnectionTestPublic,
  ExaContentPublic,
  ExaSearchPublic,
  ExaSettingsPublic,
  MenuCommand,
  OpenMenuInput,
  OnboardingStatus,
  OpenDocumentResult,
  RegionRecord,
  AskVideoResult,
  CapturedFrame,
  TrashedRegionRecord,
  TranscriptSegment,
  VideoKnowledgeItem,
  VideoRecord,
  WorkspacePaths,
  WorkspaceStatus,
  LocalToolDetectionPublic,
  LocalToolTestPublic,
  ModelDiscoveryResult,
  ZoteroAttachment,
  ZoteroConnectionStatus,
  ZoteroOpenOptions,
  ZoteroOpenResult,
  SaveZoteroSyncPreferenceInput,
  ZoteroSyncPreference,
  ZoteroWebSettingsPublic
} from '../domain/models'
import type { CorrectMemoryInput, ForgetMemoryInput, GetMemoryFactInput, MemoryActivityItem, MemoryBackfillPreview, MemoryBackfillPreviewInput, MemoryBackfillRun, MemoryBackfillStartInput, MemoryDiagnosticsReport, MemoryEntityInput, MemoryEntityResult, MemoryFact, MemoryJobState, MemoryMutationResult, MemoryRecallInput, MemoryRecallResult, MemoryRebuildResult, MemorySettings, MemoryStatusResult, MemorySourceLocator, MemorySynthesizeInput, MemorySynthesizeResult, PurgeMemoryInput, RememberMemoryInput, UpdateMemoryNotabilityInput } from '../domain/memory'
import type { AskAIInput, AskAIResult, CancelAIRequestInput, DeleteAIConnectionInput, DetectLocalToolsInput, DiscoverAIModelsInput, SaveAIConnectionInput, SaveAISettingsInput, SetActiveAIConnectionInput, TestAIConnectionInput, TestLocalToolInput, VerifyAIImageCapabilityInput, VerifyAITextCapabilityInput } from './schemas/ai'
import type { RecognizeImageInput, RecognizeImageResult } from './schemas/ai'
import type { AgentCancelInput, AgentCancelResult, AgentIPCEvent, AgentStartInput, AgentStartResult } from './schemas/agent'
import type { CreateMarkupInput, CreateRegionInput, UpdateRegionInput } from './schemas/annotation'
import type { GetExaContentInput, OpenExaSourceInput, SaveExaSettingsInput, SearchExaInput } from './schemas/exa'
import type { GetUserGuideInput } from './schemas/help'
import type { SaveZoteroSettingsInput } from './schemas/zotero'
import type { SaveAppSettingsInput } from './schemas/settings'
import type { SaveVideoConversationInput, AskVideoInput, CaptureVideoFrameInput, CompleteVideoAgentAskInput, ImportTranscriptInput, OpenVideoInput, UpdateVideoKnowledgeInput, UpdateVideoPositionInput, VideoAgentAskInput } from './schemas/video'

import type { LocalFolder, LocalFolderListing } from '../domain/document'
import type { LocalFolderLocationInput } from './schemas/library-folders'
import type { SkillDetail, SkillImportPreview, SkillSummary, SkillRunResult, LiteratureSearchResult } from '../domain/skills'
import type { SkillImportInput, SkillRunInput } from './schemas/skills'
import type { ResearchSearchInput } from './schemas/research'

import type { TranslateSelectionInput } from './schemas/translation'
import type { LibraryFolder, LibraryMutation } from '../domain/library'

export interface KnowexApi {
  window: {
    control(command: 'minimize' | 'maximize' | 'close'): Promise<void>
    openDocument(documentId: string, onlyIfOutside?: boolean): Promise<boolean>
  }
  library: {
    list(): Promise<LibraryFolder[]>
    mutate(input: LibraryMutation): Promise<LibraryFolder[]>
  }
  research: {
    search(input: ResearchSearchInput): Promise<LiteratureSearchResult & { originalQuery: string }>
    cancel(requestId: string): Promise<{ cancelled: boolean }>
  }
  skills: {
    list(): Promise<SkillSummary[]>
    detail(id: string): Promise<SkillDetail>
    preview(input: SkillImportInput): Promise<SkillImportPreview | null>
    install(input: { token: string; names: string[] }): Promise<SkillSummary[]>
    setEnabled(input: { id: string; enabled: boolean }): Promise<SkillSummary[]>
    remove(id: string): Promise<SkillSummary[]>
    run(input: SkillRunInput): Promise<SkillRunResult>
    cancel(requestId: string): Promise<{ cancelled: boolean }>
    search(query: string): Promise<LiteratureSearchResult & { token: string }>
    save(input: { runId: string; content: string }): Promise<string>
    history(): Promise<Array<{ id: string; title: string }>>
    readSaved(id: string): Promise<string>
  }
  folders: {
    list(): Promise<LocalFolder[]>
    add(): Promise<LocalFolder[]>
    remove(folderId: string): Promise<LocalFolder[]>
    browse(input: LocalFolderLocationInput): Promise<LocalFolderListing>
    open(input: LocalFolderLocationInput): Promise<OpenDocumentResult>
  }
  workspace: {
    get(): Promise<WorkspaceStatus>
    choose(): Promise<WorkspaceStatus>
    paths(documentId?: string): Promise<WorkspacePaths>
    open(): Promise<void>
    revealNote(documentId: string): Promise<void>
  }
  document: {
    open(): Promise<OpenDocumentResult | null>
    openRecent(documentId: string): Promise<OpenDocumentResult>
    list(): Promise<DocumentRecord[]>
  }
  region: {
    create(input: CreateRegionInput): Promise<RegionRecord>
    createMarkup(input: CreateMarkupInput): Promise<RegionRecord>
    update(input: UpdateRegionInput): Promise<RegionRecord>
    delete(regionId: string): Promise<void>
    list(documentId: string): Promise<RegionRecord[]>
    listTrash(documentId?: string): Promise<TrashedRegionRecord[]>
    restore(regionId: string): Promise<RegionRecord>
    purge(regionId: string): Promise<void>
  }
  memory: {
    getSettings(): Promise<MemorySettings>
    saveSettings(input: MemorySettings): Promise<MemorySettings>
    getStatus(): Promise<MemoryStatusResult>
    remember(input: RememberMemoryInput): Promise<MemoryMutationResult>
    getFact(input: GetMemoryFactInput): Promise<MemoryFact | undefined>
    listFacts(): Promise<MemoryFact[]>
    recall(input: MemoryRecallInput): Promise<MemoryRecallResult>
    entity(input: MemoryEntityInput): Promise<MemoryEntityResult>
    correct(input: CorrectMemoryInput): Promise<MemoryMutationResult>
    updateNotability(input: UpdateMemoryNotabilityInput): Promise<MemoryMutationResult>
    forget(input: ForgetMemoryInput): Promise<MemoryMutationResult>
    purge(input: PurgeMemoryInput): Promise<MemoryMutationResult>
    checkConsistency(): Promise<unknown>
    rebuildIndex(input?: { reason?: string }): Promise<MemoryRebuildResult>
    deleteDerivedIndex(): Promise<{ deleted: boolean }>
    revealSource(input: GetMemoryFactInput): Promise<MemorySourceLocator>
    listActivity(): Promise<MemoryActivityItem[]>
    activitySummary(): Promise<Partial<Record<MemoryJobState, number>>>
    retryActivity(jobId: string): Promise<MemoryActivityItem | undefined>
    clearActivity(): Promise<{ cleared: number }>
    synthesize(input: MemorySynthesizeInput): Promise<MemorySynthesizeResult>
    previewBackfill(input?: MemoryBackfillPreviewInput): Promise<MemoryBackfillPreview>
    startBackfill(input: MemoryBackfillStartInput): Promise<MemoryBackfillRun>
    getBackfillStatus(): Promise<MemoryBackfillRun>
    pauseBackfill(runId: string): Promise<MemoryBackfillRun>
    resumeBackfill(runId: string): Promise<MemoryBackfillRun>
    cancelBackfill(runId: string): Promise<MemoryBackfillRun>
    diagnostics(): Promise<MemoryDiagnosticsReport>
    onChanged(listener: () => void): () => void
    onActivityChanged(listener: () => void): () => void
  }
  video: {
    open(input: OpenVideoInput): Promise<VideoRecord>
    openLocal(): Promise<VideoRecord | null>
    openRecent(videoId: string): Promise<VideoRecord>
    list(): Promise<VideoRecord[]>
    updatePosition(input: UpdateVideoPositionInput): Promise<VideoRecord>
    captureFrame(input: CaptureVideoFrameInput): Promise<CapturedFrame>
    ask(input: AskVideoInput): Promise<AskVideoResult>
    startAgentAsk(input: VideoAgentAskInput): Promise<AgentStartResult>
    completeAgentAsk(input: CompleteVideoAgentAskInput): Promise<AskVideoResult>
    cancel(requestId: CancelAIRequestInput['requestId']): Promise<{ cancelled: boolean }>
    listKnowledge(videoId: string): Promise<VideoKnowledgeItem[]>
    saveConversation(input: SaveVideoConversationInput): Promise<void>
    updateKnowledge(input: UpdateVideoKnowledgeInput): Promise<VideoKnowledgeItem>
    importTranscript(input: ImportTranscriptInput): Promise<number>
    transcriptWindow(input: { videoId: string; timestampSeconds: number }): Promise<TranscriptSegment[]>
  }
  ai: {
    translate(input: TranslateSelectionInput): Promise<AskAIResult>
    getSettings(): Promise<AISettingsPublic>
    listConnections(): Promise<AIConnectionPublic[]>
    getProviderPresets(): Promise<AIProviderPresetPublic[]>
    saveSettings(input: SaveAISettingsInput): Promise<AISettingsPublic>
    saveConnection(input: SaveAIConnectionInput): Promise<AISettingsPublic>
    setActiveConnection(connectionId: SetActiveAIConnectionInput['connectionId']): Promise<AISettingsPublic>
    deleteConnection(connectionId: DeleteAIConnectionInput['connectionId']): Promise<AISettingsPublic>
    testConnection(input: TestAIConnectionInput): Promise<AIConnectionTestPublic>
    discoverModels(input: DiscoverAIModelsInput): Promise<ModelDiscoveryResult>
    verifyTextCapability(input: VerifyAITextCapabilityInput): Promise<CapabilityVerificationPublic>
    verifyImageCapability(input: VerifyAIImageCapabilityInput): Promise<CapabilityVerificationPublic>
    detectLocalTools(input?: DetectLocalToolsInput): Promise<LocalToolDetectionPublic[]>
    testLocalTool(input: TestLocalToolInput): Promise<LocalToolTestPublic>
    ask(input: AskAIInput): Promise<AskAIResult>
    recognizeImage(input: RecognizeImageInput): Promise<RecognizeImageResult>
    cancel(requestId: CancelAIRequestInput['requestId']): Promise<{ cancelled: boolean }>
    agent: {
      start(input: AgentStartInput): Promise<AgentStartResult>
      cancel(requestId: AgentCancelInput['requestId']): Promise<AgentCancelResult>
      subscribe(listener: (event: AgentIPCEvent) => void): () => void
    }
  }
  exa: {
    getSettings(): Promise<ExaSettingsPublic>
    saveSettings(input: SaveExaSettingsInput): Promise<ExaSettingsPublic>
    testConnection(): Promise<ExaConnectionTestPublic>
    search(input: SearchExaInput): Promise<ExaSearchPublic>
    getContent(input: GetExaContentInput): Promise<ExaContentPublic>
    openSource(url: OpenExaSourceInput['url']): Promise<void>
  }
  preferences: {
    get(): Promise<AppSettingsPublic>
    save(input: SaveAppSettingsInput): Promise<AppSettingsPublic>
  }
  zotero: {
    check(): Promise<ZoteroConnectionStatus>
    list(): Promise<ZoteroAttachment[]>
    open(attachmentKey: string, options: ZoteroOpenOptions): Promise<ZoteroOpenResult>
    getSyncPreference(attachmentKey: string): Promise<ZoteroSyncPreference>
    saveSyncPreference(input: SaveZoteroSyncPreferenceInput): Promise<ZoteroSyncPreference>
    getSettings(): Promise<ZoteroWebSettingsPublic>
    saveSettings(input: SaveZoteroSettingsInput): Promise<ZoteroWebSettingsPublic>
    export(documentId: string): Promise<number>
  }
  onboarding: {
    get(): Promise<OnboardingStatus>
    complete(): Promise<OnboardingStatus>
  }
  help: {
    getUserGuide(language: GetUserGuideInput['language']): Promise<string>
    showAbout(): Promise<void>
  }
  language: {
    get(): Promise<AppLanguage>
    set(language: AppLanguage): Promise<AppLanguage>
    onChanged(listener: (language: AppLanguage) => void): () => void
  }
  clipboard: {
    onImage(listener: (dataUrl: string) => void): () => void
  }
  menu: {
    open(input: OpenMenuInput): Promise<void>
    onCommand(listener: (command: MenuCommand) => void): () => void
  }
}
