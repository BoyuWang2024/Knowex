import type {
  AISettingsPublic,
  AppLanguage,
  AppSettingsPublic,
  DocumentRecord,
  MenuCommand,
  OnboardingStatus,
  OpenDocumentResult,
  RegionRecord,
  TrashedRegionRecord,
  WorkspacePaths,
  WorkspaceStatus,
  ZoteroAttachment,
  ZoteroConnectionStatus,
  ZoteroOpenOptions,
  ZoteroOpenResult,
  SaveZoteroSyncPreferenceInput,
  ZoteroSyncPreference,
  ZoteroWebSettingsPublic
} from '../domain/models'
import type { AskAIInput, SaveAISettingsInput } from './schemas/ai'
import type { CreateMarkupInput, CreateRegionInput, UpdateRegionInput } from './schemas/annotation'
import type { SaveZoteroSettingsInput } from './schemas/zotero'
import type { SaveAppSettingsInput } from './schemas/settings'

export interface KnowexApi {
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
  ai: {
    getSettings(): Promise<AISettingsPublic>
    saveSettings(input: SaveAISettingsInput): Promise<AISettingsPublic>
    ask(input: AskAIInput): Promise<string>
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
  language: {
    get(): Promise<AppLanguage>
    set(language: AppLanguage): Promise<AppLanguage>
    onChanged(listener: (language: AppLanguage) => void): () => void
  }
  clipboard: {
    onImage(listener: (dataUrl: string) => void): () => void
  }
  menu: {
    onCommand(listener: (command: MenuCommand) => void): () => void
  }
}
