/** Main-process dependency composition; services are constructed once and do not register IPC here. */
import { app } from 'electron'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { MEMORY_EXTRACTION_SIGNAL_KINDS } from '../shared/domain/memory'
import { AIConnectionService } from './ai/ai-connection-service'
import { AIService } from './ai/ai-service'
import { ClaudeStreamJsonBackend } from './agent/claude/claude-stream-json-backend'
import { CodexAppServerBackend } from './agent/codex/codex-app-server-backend'
import { AgentSessionManager } from './agent/ipc/agent-session-manager'
import { LocalAgentRuntime } from './agent/runtime/local-agent-runtime'
import { NodeLocalProcessRuntime } from './agent/runtime/local-process-runtime'
import { AnthropicMessagesConnector } from './ai/connectors/anthropic-messages-connector'
import { AgentBackedAIConnector } from './ai/connectors/agent-backed-ai-connector'
import { OpenAIChatConnector } from './ai/connectors/openai-chat-connector'
import { OpenAIResponsesConnector } from './ai/connectors/openai-responses-connector'
import { LocalToolDetectionService } from './ai/local-tool-detection-service'
import { PromptBuilder } from './ai/prompt-builder'
import { ProviderRegistry } from './ai/provider-registry'
import { SecureProcessRunner } from './ai/secure-process-runner'
import { LocalAssetStore } from './assets/local-asset-store'
import { RegionService } from './assets/region-service'
import { DocumentService } from './document/document-service'
import { LocalFoldersService } from './document/local-folders-service'
import { PresentationConverter } from './document/presentation-converter'
import { ExaClient } from './exa/exa-client'
import { ExaService } from './exa/exa-service'
import { ResearchService } from './research/research-service'
import { ExaSettingsStore } from './exa/exa-settings-store'
import { AtomicMarkdownEditor } from './memory/atomic-markdown-editor'
import { MemoryActivityService } from './memory/memory-activity-service'
import { MemoryChangeEvents } from './memory/memory-change-events'
import { MemoryBackfillService } from './memory/memory-backfill-service'
import { MemoryContextAssembler } from './memory/memory-context-assembler'
import { MemoryDiagnosticsService } from './memory/memory-diagnostics-service'
import { MemoryEntityService } from './memory/memory-entity-service'
import { MemoryExtractionService } from './memory/memory-extraction-service'
import { MemoryExtractionJobProcessor } from './memory/memory-job-processor'
import { MemoryJobRunner, MemoryProviderUnavailableError } from './memory/memory-job-runner'
import { MemoryJobStore } from './memory/memory-job-store'
import { MemoryMarkdownStore } from './memory/memory-markdown-store'
import { MemoryProtocolService } from './memory/memory-protocol-service'
import { MemoryRebuildService } from './memory/memory-rebuild-service'
import { MemoryRecallService } from './memory/memory-recall-service'
import { MemoryReconciler } from './memory/memory-reconciler'
import { MemoryScopeRouter } from './memory/memory-scope-router'
import { MemorySettingsService } from './memory/memory-settings-service'
import { MemorySignalService, shouldQueueMemorySignal } from './memory/memory-signal-service'
import { MemorySourceDiscoveryService } from './memory/memory-source-discovery'
import { MemorySourceRegistry } from './memory/memory-source-registry'
import { MemorySynthesisService } from './memory/memory-synthesis-service'
import { MemoryWriteCoordinator } from './memory/memory-write-coordinator'
import { PgliteMemoryIndex } from './memory/pglite-memory-index'
import { MarkdownNoteService } from './notes/markdown-note-service'
import { ConfigStore } from './storage/config-store'
import { CredentialStore } from './storage/credential-store'
import { WorkspaceMaintenance } from './storage/workspace-maintenance'
import { WorkspaceRepository } from './storage/workspace-repository'
import { VideoService } from './video/video-service'
import { ZoteroLocalApi } from './zotero/zotero-local-api'
import { ZoteroWebApi } from './zotero/zotero-web-api'
import { SkillLibrary } from './skills/skill-library'
import { SkillRunService } from './skills/skill-run-service'
import { LiteratureSearch } from './skills/literature-search'

export interface AppServices {
  research: ResearchService
  skills: SkillLibrary
  skillRuns: SkillRunService
  literatureSearch: LiteratureSearch
  config: ConfigStore
  repository: WorkspaceRepository
  documents: DocumentService
  folders: LocalFoldersService
  assets: LocalAssetStore
  regions: RegionService
  credentials: CredentialStore
  aiConnections: AIConnectionService
  ai: AIService
  agentSessions: AgentSessionManager
  video: VideoService
  exa: ExaService
  localTools: LocalToolDetectionService
  memory: MemoryProtocolService
  memorySettings: MemorySettingsService
  memoryEvents: MemoryChangeEvents
  memoryJobRunner: MemoryJobRunner
  memoryActivity: MemoryActivityService
  memoryBackfill: MemoryBackfillService
  memorySynthesis: MemorySynthesisService
  memoryDiagnostics: MemoryDiagnosticsService
  zotero: ZoteroLocalApi
  zoteroWeb: ZoteroWebApi
  maintenance: WorkspaceMaintenance
  dispose(): Promise<void>
}

export function createAppServices(config: ConfigStore): AppServices {
  const repository = new WorkspaceRepository(config)
  const documents = new DocumentService(repository, new PresentationConverter(), config)
  const assets = new LocalAssetStore(repository)
  const editors = new Map<string, AtomicMarkdownEditor>()
  const editorForRoot = (root: string): AtomicMarkdownEditor => {
    let editor = editors.get(root)
    if (!editor) {
      editor = new AtomicMarkdownEditor(new MemoryWriteCoordinator({ root }))
      editors.set(root, editor)
    }
    return editor
  }
  const notes = new MarkdownNoteService(repository, editorForRoot)
  const memoryEvents = new MemoryChangeEvents()
  const memorySettings = new MemorySettingsService(config, memoryEvents)
  const memoryDataDir = join(app.getPath('userData'), 'memory', 'pglite')
  const memoryIndex = new PgliteMemoryIndex({ dataDir: memoryDataDir, brainId: async () => (await config.getMemoryIdentity()).brainId })
  const memoryJobStore = new MemoryJobStore({ dataDir: memoryDataDir, brainId: async () => (await config.getMemoryIdentity()).brainId, changes: memoryEvents })
  const memorySourceRegistry = new MemorySourceRegistry()
  const discoverMemorySources = new MemorySourceDiscoveryService({
    registry: memorySourceRegistry,
    repository,
    profileRoot: app.getPath('userData'),
    brainId: async () => (await config.getMemoryIdentity()).brainId
  })
  const memoryRouter = new MemoryScopeRouter({
    repository,
    profileRoot: app.getPath('userData'),
    brainId: async () => (await config.getMemoryIdentity()).brainId
  })
  const memoryStore = new MemoryMarkdownStore({
    router: memoryRouter,
    editorFactory: editorForRoot,
    index: memoryIndex,
    sourceRegistry: memorySourceRegistry
  })
  const refreshMemorySources = async (): Promise<void> => {
    await discoverMemorySources.discover()
  }
  const memoryReconciler = new MemoryReconciler({ registry: memorySourceRegistry, index: memoryIndex, beforeRead: refreshMemorySources })
  const memoryRebuild = new MemoryRebuildService({ registry: memorySourceRegistry, index: memoryIndex, beforeRead: refreshMemorySources })
  const memoryRecall = new MemoryRecallService({
    index: memoryIndex,
    scope: async () => {
      const profileSourceId = (await config.getMemoryIdentity()).brainId
      const currentWorkspaceId = await repository.getWorkspaceIdentity().then((identity) => identity.workspaceId).catch(() => undefined)
      return { profileSourceId, currentWorkspaceId }
    },
    isFresh: (candidate) => memoryReconciler.isFresh({ factId: candidate.fact.id }),
    markdownFallback: () => memoryStore.scan()
  })
  const memoryEntity = new MemoryEntityService({ listFacts: () => memoryStore.scan() })
  const memory = new MemoryProtocolService(memoryStore, memorySettings, memoryRecall, memoryEntity, memoryRebuild, memoryReconciler, memoryIndex, refreshMemorySources, memoryEvents)
  const credentials = new CredentialStore(config)
  const registry = new ProviderRegistry()
  const processRunner = new SecureProcessRunner()
  const localProcessRuntime = new NodeLocalProcessRuntime()
  const localAgentRuntime = new LocalAgentRuntime()
  localAgentRuntime.register('codex', new CodexAppServerBackend(localProcessRuntime, processRunner))
  localAgentRuntime.register('claude-code', new ClaudeStreamJsonBackend(localProcessRuntime, processRunner))
  registry.register(new OpenAIResponsesConnector())
  registry.register(new OpenAIChatConnector())
  registry.register(new AnthropicMessagesConnector())
  registry.register(new AgentBackedAIConnector('codex-cli', 'codex', localAgentRuntime))
  registry.register(new AgentBackedAIConnector('claude-code-cli', 'claude-code', localAgentRuntime))
  const aiConnections = new AIConnectionService(config, credentials, registry)
  const extraction = new MemoryExtractionService(aiConnections, {
    ask: async (request, context) => {
      const transport = context.connection.transport
      const local = transport === 'codex-cli' || transport === 'claude-code-cli'
      const apiKey = local ? undefined : await credentials.getAIKey(context.connection.id).catch((error) => {
        throw new MemoryProviderUnavailableError(error instanceof Error ? error.message : 'Extraction provider is unavailable.')
      })
      return await registry.get(transport).ask(request, { connection: context.connection, apiKey, signal: context.signal })
    }
  })
  const memoryJobRunner = new MemoryJobRunner({
    store: memoryJobStore,
    sourceId: async () => repository.getWorkspaceIdentity().then(identity => identity.workspaceId).catch(() => undefined),
    beforeResume: async () => {
      const identity = await repository.getWorkspaceIdentity().catch(() => undefined)
      if (!identity) return
      const settings = await memorySettings.getSettings()
      await memoryJobStore.resumeBlocked(identity.workspaceId, MEMORY_EXTRACTION_SIGNAL_KINDS.filter(kind => shouldQueueMemorySignal(settings, kind)))
    },
    processor: new MemoryExtractionJobProcessor(repository, extraction, memory, memorySettings)
  })
  const currentWorkspaceSourceId = async (): Promise<string> => (await repository.getWorkspaceIdentity()).workspaceId
  const memoryActivity = new MemoryActivityService(memoryJobStore, () => memoryJobRunner.wake())
  const memoryBackfill = new MemoryBackfillService(repository, memorySettings, memoryJobStore, memoryJobRunner, currentWorkspaceSourceId)
  const memorySynthesis = new MemorySynthesisService(memory)
  const memorySignals = new MemorySignalService({
    sink: {
      publish: async (signal, originalSourceId) => {
        const settings = await memorySettings.getSettings()
        if (!shouldQueueMemorySignal(settings, signal.kind)) return
        const sourceId = originalSourceId ?? await currentWorkspaceSourceId()
        await memoryJobStore.enqueue({ signal, sourceId, promptVersion: 'memory-extract-v1' })
        await memoryJobRunner.wake()
      }
    }
  })
  const regions = new RegionService(repository, assets, notes, memorySignals)
  const localTools = new LocalToolDetectionService(processRunner)
  const exa = new ExaService(new ExaSettingsStore(), new ExaClient())
  const ai = new AIService(aiConnections, credentials, new PromptBuilder(repository, assets), registry, new MemoryContextAssembler(memorySettings, memory))
  const agentSessions = new AgentSessionManager(ai, localAgentRuntime)
  // Resolve relative to the main module, not Electron's entry script: test and
  // custom launchers can set app.getAppPath() to a directory outside the app.
  const skillsRoot = app.isPackaged ? join(process.resourcesPath, 'resources', 'skills') : join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'resources', 'skills')
  const skills = new SkillLibrary(skillsRoot, join(app.getPath('userData'), 'skills'))
  const literatureSearch = new LiteratureSearch()
  const research = new ResearchService(ai, literatureSearch)
  const skillRuns = new SkillRunService(skills, ai, repository, literatureSearch)
  const appVersion = (app as { getVersion?: () => string }).getVersion?.() ?? 'unknown'
  const memoryDiagnostics = new MemoryDiagnosticsService(memory, memorySettings, memoryActivity, appVersion)
  return {
    research,
    skills,
    skillRuns,
    literatureSearch,
    config,
    repository,
    documents,
    folders: new LocalFoldersService(repository, documents, config),
    assets,
    regions,
    credentials,
    aiConnections,
    localTools,
    ai,
    agentSessions,
    video: new VideoService(repository, ai),
    exa,
    memory,
    memorySettings,
    memoryEvents,
    memoryJobRunner,
    memoryActivity,
    memoryBackfill,
    memorySynthesis,
    memoryDiagnostics,
    zotero: new ZoteroLocalApi(documents),
    zoteroWeb: new ZoteroWebApi(config, repository),
    maintenance: new WorkspaceMaintenance(config, regions, assets),
    dispose: async () => {
      research.dispose()
      skillRuns.dispose()
      memoryEvents.dispose()
      await agentSessions.dispose()
      await memoryJobRunner.dispose()
      await memoryJobStore.close()
      await memoryIndex.close()
    }
  }
}
