/** Versioned app configuration store; secrets remain encrypted while additive migrations preserve AI, Exa-adjacent, Zotero, and Memory fields. */
import { app, safeStorage } from 'electron'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import type { SaveAppSettingsInput, SaveZoteroSettingsInput } from '../../shared/contracts/ipc'
import { memorySettingsSchema } from '../../shared/contracts/schemas/memory'
import { normalizeAppearance } from '../../shared/domain/appearance'
import { DEFAULT_MEMORY_SETTINGS, isBrainId, requiresMemoryExtractionConnection, type MemorySettings } from '../../shared/domain/memory'
import type { AICapabilities, AIConnectionTestPublic, AIProvider, AISettingsPublic, AITransport, AppLanguage, AppSettingsPublic, CapabilityVerificationPublic, LocalToolStatus, SaveZoteroSyncPreferenceInput, ZoteroOpenOptions, ZoteroSyncPreference, ZoteroWebSettingsPublic } from '../../shared/domain/models'
import type { CredentialDestinationFingerprint } from '../ai/credential-destination'
import type { AIReasoningEffort } from '../../shared/domain/ai-inference'
import { serializeFileOperation } from './file-operation-queue'

interface AppConfig {
  workspacePath?: string
  language?: AppLanguage
  onboardingCompleted?: boolean
  onboardingVersion?: number
  app?: AppSettingsPublic
  memory: MemorySettings
  memoryIdentity: {
    brainId: string
  }
  ai: StoredAIConfigV2
  zotero: {
    userId: string
    encryptedApiKey?: string
    updatedAt?: string
    syncDefault?: ZoteroOpenOptions
    syncItems?: Record<string, ZoteroOpenOptions>
  }
}

export interface StoredAIConnection {
  id: string
  name: string
  provider: AIProvider
  transport: AITransport
  baseUrl?: string
  endpointMode?: 'base-url' | 'full-endpoint'
  providerRegion?: string
  modelDiscovery?: 'openai-models' | 'anthropic-models' | 'custom-models-endpoint' | 'unsupported'
  modelListEndpoint?: string
  model?: string
  reasoningEffort?: AIReasoningEffort
  secretRevision?: number
  executablePath?: string
  localToolVersion?: string
  /** Version 1 replaces pre-0.7.2's hard-coded Codex text-only capability. */
  localImageInputVersion?: number
  localToolStatus?: LocalToolStatus
  capabilities: AICapabilities
  lastTest?: AIConnectionTestPublic
  verification?: CapabilityVerificationPublic
  verificationFingerprint?: string
  timeoutMs: number
  createdAt: string
  updatedAt: string
}

export interface StoredAIConfigV2 {
  version: 2
  activeConnectionId?: string
  connections: StoredAIConnection[]
  encryptedSecrets: Record<string, string>
  credentialFingerprints?: Record<string, CredentialDestinationFingerprint>
}

const LEGACY_OPENAI_CONNECTION_ID = 'legacy-openai'

const DEFAULT_AI_SETTINGS = {
  baseUrl: 'https://api.openai.com/v1/responses',
  model: 'gpt-5.4-mini'
}

const OPENAI_RESPONSES_CAPABILITIES: AICapabilities = {
  text: true,
  vision: true,
  streaming: false
}

const DEFAULT_APP: AppSettingsPublic = {
  captureShortcut: 'CommandOrControl+Alt+K',
  cleanupTempOnExit: true,
  zoteroAutoSync: true,
  confirmAnnotationDelete: true
}

const CURRENT_ONBOARDING_VERSION = 3

export class ConfigStore {
  // Multiple service instances share this file. Include initial migrations in
  // the same queue as updates so no reader invents a second Memory identity.

  private get configPath(): string {
    return join(app.getPath('userData'), 'config.json')
  }

  async getWorkspacePath(): Promise<string | null> {
    return (await this.read()).workspacePath ?? null
  }

  async setWorkspacePath(workspacePath: string): Promise<void> {
    await this.update(config => { config.workspacePath = workspacePath })
  }

  async getLanguage(): Promise<AppLanguage> {
    return (await this.read()).language ?? 'zh-CN'
  }

  async setLanguage(language: AppLanguage): Promise<void> {
    await this.update(config => { config.language = language })
  }

  async getOnboardingStatus(): Promise<{ completed: boolean; version: number; isUpdate: boolean }> {
    const config = await this.read()
    const version = config.onboardingVersion ?? (config.onboardingCompleted ? 1 : 0)
    return { completed: version >= CURRENT_ONBOARDING_VERSION, version, isUpdate: version > 0 && version < CURRENT_ONBOARDING_VERSION }
  }

  async completeOnboarding(): Promise<{ completed: true; version: number; isUpdate: false }> {
    await this.update(config => {
      config.onboardingCompleted = true
      config.onboardingVersion = CURRENT_ONBOARDING_VERSION
    })
    return { completed: true, version: CURRENT_ONBOARDING_VERSION, isUpdate: false }
  }

  async getAppSettings(): Promise<AppSettingsPublic> {
    const stored = (await this.read()).app
    return { ...DEFAULT_APP, ...stored, appearance: normalizeAppearance(stored?.appearance) }
  }

  async saveAppSettings(input: SaveAppSettingsInput): Promise<AppSettingsPublic> {
    await this.update(config => {
      // Legacy callers omit appearance. Preserve their newer preferences.
      const previous = config.app
      const appearance = normalizeAppearance(input.appearance ?? previous?.appearance)
      const changed = input.appearance && JSON.stringify(appearance) !== JSON.stringify(normalizeAppearance(previous?.appearance))
      config.app = {
        ...DEFAULT_APP, ...previous, ...input, captureShortcut: input.captureShortcut.trim(), appearance,
        appearanceUpdatedAt: changed || (input.appearance && !previous?.appearanceUpdatedAt)
          ? new Date().toISOString() : previous?.appearanceUpdatedAt
      }
    })
    return this.getAppSettings()
  }

  async getMemorySettings(): Promise<MemorySettings> {
    return cloneMemorySettings((await this.read()).memory)
  }

  async saveMemorySettings(input: MemorySettings): Promise<MemorySettings> {
    let saved!: MemorySettings
    await this.update(config => {
      saved = normalizeMemorySettings(input).settings
      // Validation shares the AI/Memory write transaction. An earlier snapshot
      // could accept a deleted provider or reorder enable after a later pause.
      if (requiresMemoryExtractionConnection(saved)) {
        const connection = aiConfigToPublic(config.ai).connections.find(item => item.id === saved.extractionConnectionId)
        if (!connection?.configured) throw new Error('Automatic extraction requires a configured extraction connection.')
      }
      config.memory = saved
    })
    // Return this operation's receipt, not a following writer's settings.
    return cloneMemorySettings(saved)
  }

  async onMemoryExtractionConnectionDeleted(connectionId: string): Promise<MemorySettings> {
    await this.update(config => { config.memory = withoutExtractionConnection(config.memory, connectionId) })
    return this.getMemorySettings()
  }

  async getMemoryIdentity(): Promise<{ brainId: string }> {
    // read() persists missing or invalid identities, so repeated calls remain stable across restarts.
    return { ...(await this.read()).memoryIdentity }
  }

  async getAISettings(): Promise<AISettingsPublic> {
    return aiConfigToPublic(await this.getAIConfig())
  }

  async getAIConfig(): Promise<StoredAIConfigV2> {
    return cloneAIConfig((await this.read()).ai)
  }

  async saveAIConfig(ai: StoredAIConfigV2): Promise<StoredAIConfigV2> {
    await this.updateAIConfig(current => Object.assign(current, cloneAIConfig(ai)))
    return this.getAIConfig()
  }

  /** Mutators must not call store getters: they already hold the file queue. */
  async updateAIConfig(change: (ai: StoredAIConfigV2) => void): Promise<void> {
    await this.update(config => {
      const previousIds = new Set(config.ai.connections.map(connection => connection.id))
      change(config.ai)
      const selected = config.memory.extractionConnectionId
      if (selected && previousIds.has(selected) && !config.ai.connections.some(connection => connection.id === selected)) {
        config.memory = withoutExtractionConnection(config.memory, selected)
      }
    })
  }

  async getZoteroSettings(): Promise<ZoteroWebSettingsPublic> {
    const config = await this.read()
    return {
      configured: Boolean(config.zotero.userId && config.zotero.encryptedApiKey),
      userId: config.zotero.userId,
      updatedAt: config.zotero.updatedAt
    }
  }

  async getZoteroSyncPreference(attachmentKey: string): Promise<ZoteroSyncPreference> {
    const zotero = (await this.read()).zotero
    const options = zotero.syncItems?.[attachmentKey] ?? zotero.syncDefault
    return { configured: Boolean(options), options: options ?? { importAnnotations: true, exportKnowex: false } }
  }

  async saveZoteroSyncPreference(input: SaveZoteroSyncPreferenceInput): Promise<ZoteroSyncPreference> {
    await this.update(config => {
      if (input.scope === 'default') config.zotero.syncDefault = input.options
      else config.zotero.syncItems = { ...config.zotero.syncItems, [input.attachmentKey]: input.options }
    })
    return this.getZoteroSyncPreference(input.attachmentKey)
  }

  async saveZoteroSettings(input: SaveZoteroSettingsInput): Promise<ZoteroWebSettingsPublic> {
    await this.update(config => {
      config.zotero.userId = input.userId.trim()
      if (input.apiKey?.trim()) {
        if (!safeStorage.isEncryptionAvailable()) throw new Error('The operating system credential encryption service is unavailable.')
        config.zotero.encryptedApiKey = safeStorage.encryptString(input.apiKey.trim()).toString('base64')
      }
      config.zotero.updatedAt = new Date().toISOString()
    })
    return this.getZoteroSettings()
  }

  async getZoteroCredentials(): Promise<{ userId: string; apiKey: string }> {
    const config = await this.read()
    if (!config.zotero.userId || !config.zotero.encryptedApiKey) throw new Error('请先在设置中配置具有写权限的 Zotero Web API Key 和用户 ID。')
    if (!safeStorage.isEncryptionAvailable()) throw new Error('The operating system credential encryption service is unavailable.')
    return {
      userId: config.zotero.userId,
      apiKey: safeStorage.decryptString(Buffer.from(config.zotero.encryptedApiKey, 'base64'))
    }
  }

  private async read(): Promise<AppConfig> {
    const path = this.configPath
    return this.enqueue(path, () => this.readUnlocked(path))
  }

  private async update(change: (config: AppConfig) => void): Promise<void> {
    const path = this.configPath
    return this.enqueue(path, async () => {
      const config = await this.readUnlocked(path)
      change(config)
      await this.write(config, path)
    })
  }

  private enqueue<T>(path: string, operation: () => Promise<T>): Promise<T> {
    return serializeFileOperation(path, operation)
  }

  private async readUnlocked(path: string): Promise<AppConfig> {
    try {
      const raw = await readFile(path, 'utf8')
      const value = JSON.parse(raw) as Partial<AppConfig>
      const ai = normalizeAIConfig(value.ai)
      const memory = normalizeMemorySettings(value.memory)
      const memoryIdentity = normalizeMemoryIdentity(value.memoryIdentity)
      const config: AppConfig = {
        workspacePath: value.workspacePath,
        language: value.language === 'en-US' ? 'en-US' : 'zh-CN',
        onboardingCompleted: Boolean(value.onboardingCompleted),
        onboardingVersion: typeof value.onboardingVersion === 'number' ? value.onboardingVersion : undefined,
        app: { ...DEFAULT_APP, ...value.app },
        memory: memory.settings,
        memoryIdentity: memoryIdentity.identity,
        ai: ai.config,
        zotero: {
          userId: value.zotero?.userId ?? '',
          encryptedApiKey: value.zotero?.encryptedApiKey,
          updatedAt: typeof value.zotero?.updatedAt === 'string' ? value.zotero.updatedAt : undefined,
          syncDefault: value.zotero?.syncDefault,
          syncItems: value.zotero?.syncItems
        }
      }
      if (ai.migrated || memory.migrated || memoryIdentity.migrated) await this.write(config, path)
      return config
    } catch (error) {
      if (isMissingFile(error)) {
        const config = createDefaultAppConfig()
        await this.write(config, path)
        return config
      }
      throw new Error('Knowex settings could not be read.', { cause: error })
    }
  }

  private async write(config: AppConfig, path: string): Promise<void> {
    await mkdir(dirname(path), { recursive: true })
    const temporaryPath = `${path}.tmp`
    await writeFile(temporaryPath, `${JSON.stringify(config, null, 2)}\n`, 'utf8')
    await rename(temporaryPath, path)
  }
}

function withoutExtractionConnection(settings: MemorySettings, connectionId: string): MemorySettings {
  return settings.extractionConnectionId === connectionId
    ? { ...settings, extractionConnectionId: undefined, backgroundExtraction: { ...settings.backgroundExtraction, paused: true } }
    : settings
}

function createDefaultAppConfig(): AppConfig {
  return {
    language: 'zh-CN',
    app: { ...DEFAULT_APP },
    memory: cloneMemorySettings(DEFAULT_MEMORY_SETTINGS),
    memoryIdentity: { brainId: `brain_${crypto.randomUUID()}` },
    ai: createDefaultAIConfig(),
    zotero: { userId: '' }
  }
}

function normalizeMemorySettings(value: unknown): { settings: MemorySettings; migrated: boolean } {
  const settings = memorySettingsSchema.parse(value && typeof value === 'object' ? value : {})
  return {
    settings: cloneMemorySettings(settings),
    migrated: !sameJson(value, settings)
  }
}

function normalizeMemoryIdentity(value: unknown): { identity: { brainId: string }; migrated: boolean } {
  const candidate = value && typeof value === 'object' && 'brainId' in value ? String((value as { brainId: unknown }).brainId) : ''
  if (isBrainId(candidate)) return { identity: { brainId: candidate }, migrated: false }
  return { identity: { brainId: `brain_${crypto.randomUUID()}` }, migrated: true }
}

function cloneMemorySettings(settings: MemorySettings): MemorySettings {
  return {
    ...settings,
    ...(settings.extractionInference ? { extractionInference: { ...settings.extractionInference } } : {}),
    backgroundExtraction: { ...settings.backgroundExtraction }
  }
}

function sameJson(left: unknown, right: unknown): boolean {
  return JSON.stringify(left ?? {}) === JSON.stringify(right)
}

function isMissingFile(error: unknown): boolean {
  return error instanceof Error && 'code' in error && error.code === 'ENOENT'
}

function createDefaultAIConfig(): StoredAIConfigV2 {
  const now = new Date().toISOString()
  return {
    version: 2,
    activeConnectionId: LEGACY_OPENAI_CONNECTION_ID,
    connections: [{
      id: LEGACY_OPENAI_CONNECTION_ID,
      name: 'OpenAI',
      provider: 'openai',
      transport: 'openai-responses',
      baseUrl: DEFAULT_AI_SETTINGS.baseUrl,
      model: DEFAULT_AI_SETTINGS.model,
      capabilities: { ...OPENAI_RESPONSES_CAPABILITIES },
      timeoutMs: 90_000,
      createdAt: now,
      updatedAt: now
    }],
    encryptedSecrets: {},
    credentialFingerprints: {}
  }
}

function normalizeAIConfig(value: unknown): { config: StoredAIConfigV2; migrated: boolean } {
  if (isStoredAIConfigV2(value)) {
    let migrated = false
    const normalizedAt = new Date().toISOString()
    const connections = value.connections.map((connection) => {
      // Early V2 builds did not expose these fields, so tolerate missing audit metadata in local files.
      const createdAt = typeof connection.createdAt === 'string' ? connection.createdAt : normalizedAt
      const upgradeCodexImages = connection.transport === 'codex-cli' && connection.localImageInputVersion === undefined
      if (upgradeCodexImages) migrated = true
      return {
        ...connection,
        ...(upgradeCodexImages ? { localImageInputVersion: 1 } : {}),
        capabilities: { ...connection.capabilities, ...(upgradeCodexImages ? { vision: true } : {}) },
        lastTest: connection.lastTest ? { ...connection.lastTest } : undefined,
        verification: connection.verification ? cloneVerification(connection.verification) : undefined,
        createdAt,
        updatedAt: typeof connection.updatedAt === 'string' ? connection.updatedAt : createdAt
      }
    })
    const activeConnectionId = connections.some((connection) => connection.id === value.activeConnectionId)
      ? value.activeConnectionId
      : connections[0]?.id
    return {
      config: {
        version: 2,
        activeConnectionId,
        connections,
        encryptedSecrets: { ...value.encryptedSecrets },
        credentialFingerprints: cloneCredentialFingerprints(value.credentialFingerprints)
      },
      migrated
    }
  }

  const legacy: { baseUrl: string; model: string; encryptedApiKey?: string } = isLegacyAIConfig(value) ? value : DEFAULT_AI_SETTINGS
  const now = new Date().toISOString()
  return {
    config: {
      version: 2,
      activeConnectionId: LEGACY_OPENAI_CONNECTION_ID,
      connections: [{
        id: LEGACY_OPENAI_CONNECTION_ID,
        name: 'OpenAI',
        provider: 'openai',
        transport: 'openai-responses',
        baseUrl: legacy.baseUrl || DEFAULT_AI_SETTINGS.baseUrl,
        model: legacy.model || DEFAULT_AI_SETTINGS.model,
        capabilities: { ...OPENAI_RESPONSES_CAPABILITIES },
        timeoutMs: 90_000,
        createdAt: now,
        updatedAt: now
      }],
      encryptedSecrets: legacy.encryptedApiKey ? { [LEGACY_OPENAI_CONNECTION_ID]: legacy.encryptedApiKey } : {},
      credentialFingerprints: {}
    },
    migrated: true
  }
}

function isLegacyAIConfig(value: unknown): value is { baseUrl: string; model: string; encryptedApiKey?: string } {
  return Boolean(value && typeof value === 'object' && 'baseUrl' in value && 'model' in value)
}

function isStoredAIConfigV2(value: unknown): value is StoredAIConfigV2 {
  if (!value || typeof value !== 'object') return false
  const candidate = value as Partial<StoredAIConfigV2>
  return candidate.version === 2 && Array.isArray(candidate.connections) && isRecordOfStrings(candidate.encryptedSecrets)
}

function isRecordOfStrings(value: unknown): value is Record<string, string> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value) && Object.values(value).every((item) => typeof item === 'string'))
}

function cloneAIConfig(ai: StoredAIConfigV2): StoredAIConfigV2 {
  return {
    version: 2,
    activeConnectionId: ai.activeConnectionId,
    connections: ai.connections.map((connection) => ({
      ...connection,
      capabilities: { ...connection.capabilities },
      lastTest: connection.lastTest ? { ...connection.lastTest } : undefined,
      verification: connection.verification ? cloneVerification(connection.verification) : undefined
    })),
    encryptedSecrets: { ...ai.encryptedSecrets },
    credentialFingerprints: cloneCredentialFingerprints(ai.credentialFingerprints)
  }
}

function aiConfigToPublic(ai: StoredAIConfigV2): AISettingsPublic {
  return {
    activeConnectionId: ai.activeConnectionId,
    connections: ai.connections.map((connection) => ({
      id: connection.id,
      name: connection.name,
      provider: connection.provider,
      transport: connection.transport,
      baseUrl: connection.baseUrl,
      endpointMode: connection.endpointMode,
      providerRegion: connection.providerRegion,
      modelDiscovery: connection.modelDiscovery,
      modelListEndpoint: connection.modelListEndpoint,
      model: connection.model,
      reasoningEffort: connection.reasoningEffort,
      executablePath: connection.executablePath,
      localToolVersion: connection.localToolVersion,
      localToolStatus: connection.localToolStatus,
      configured: isLocalTransport(connection.transport) ? Boolean(connection.executablePath) : Boolean(ai.encryptedSecrets[connection.id]),
      hasSecret: isLocalTransport(connection.transport) ? false : Boolean(ai.encryptedSecrets[connection.id]),
      active: connection.id === ai.activeConnectionId,
      capabilities: { ...connection.capabilities },
      lastTest: connection.lastTest ? { ...connection.lastTest } : undefined,
      verification: connection.verification ? cloneVerification(connection.verification) : undefined,
      createdAt: connection.createdAt,
      updatedAt: connection.updatedAt
    }))
  }
}

function cloneVerification(verification: CapabilityVerificationPublic): CapabilityVerificationPublic {
  return {
    text: { ...verification.text },
    image: { ...verification.image }
  }
}

function isLocalTransport(transport: AITransport): boolean {
  return transport === 'codex-cli' || transport === 'claude-code-cli'
}

function cloneCredentialFingerprints(value: StoredAIConfigV2['credentialFingerprints']): Record<string, CredentialDestinationFingerprint> {
  const result: Record<string, CredentialDestinationFingerprint> = {}
  for (const [id, fingerprint] of Object.entries(value ?? {})) {
    result[id] = { ...fingerprint }
  }
  return result
}
