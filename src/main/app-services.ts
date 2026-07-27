import { OpenAIResponsesProvider } from './ai/vision-chat-provider'
import { LocalAssetStore } from './assets/local-asset-store'
import { RegionService } from './assets/region-service'
import { DocumentService } from './document/document-service'
import { PresentationConverter } from './document/presentation-converter'
import { MarkdownNoteService } from './notes/markdown-note-service'
import { ConfigStore } from './storage/config-store'
import { WorkspaceMaintenance } from './storage/workspace-maintenance'
import { WorkspaceRepository } from './storage/workspace-repository'
import { ZoteroLocalApi } from './zotero/zotero-local-api'
import { ZoteroWebApi } from './zotero/zotero-web-api'

export interface AppServices {
  config: ConfigStore
  repository: WorkspaceRepository
  documents: DocumentService
  assets: LocalAssetStore
  regions: RegionService
  ai: OpenAIResponsesProvider
  zotero: ZoteroLocalApi
  zoteroWeb: ZoteroWebApi
  maintenance: WorkspaceMaintenance
}

export function createAppServices(config: ConfigStore): AppServices {
  const repository = new WorkspaceRepository(config)
  const documents = new DocumentService(repository, new PresentationConverter(), config)
  const assets = new LocalAssetStore(repository)
  const notes = new MarkdownNoteService(repository)
  const regions = new RegionService(repository, assets, notes)
  return {
    config,
    repository,
    documents,
    assets,
    regions,
    ai: new OpenAIResponsesProvider(config, repository, assets),
    zotero: new ZoteroLocalApi(documents),
    zoteroWeb: new ZoteroWebApi(config, repository),
    maintenance: new WorkspaceMaintenance(config, regions, assets)
  }
}
