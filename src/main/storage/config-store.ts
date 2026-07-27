import { app, safeStorage } from 'electron'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import type { AISettingsPublic, AppLanguage, AppSettingsPublic, SaveZoteroSyncPreferenceInput, ZoteroOpenOptions, ZoteroSyncPreference, ZoteroWebSettingsPublic } from '../../shared/domain/models'
import type { SaveAISettingsInput, SaveAppSettingsInput, SaveZoteroSettingsInput } from '../../shared/contracts/ipc'

interface AppConfig {
  workspacePath?: string
  language?: AppLanguage
  onboardingCompleted?: boolean
  onboardingVersion?: number
  app?: AppSettingsPublic
  ai: {
    baseUrl: string
    model: string
    encryptedApiKey?: string
  }
  zotero: {
    userId: string
    encryptedApiKey?: string
    syncDefault?: ZoteroOpenOptions
    syncItems?: Record<string, ZoteroOpenOptions>
  }
}

const DEFAULT_AI = {
  baseUrl: 'https://api.openai.com/v1/responses',
  model: 'gpt-5.4-mini'
}

const DEFAULT_APP: AppSettingsPublic = {
  captureShortcut: 'CommandOrControl+Alt+K',
  cleanupTempOnExit: true,
  zoteroAutoSync: true,
  confirmAnnotationDelete: true
}

const CURRENT_ONBOARDING_VERSION = 2

export class ConfigStore {
  private get configPath(): string {
    return join(app.getPath('userData'), 'config.json')
  }

  async getWorkspacePath(): Promise<string | null> {
    return (await this.read()).workspacePath ?? null
  }

  async setWorkspacePath(workspacePath: string): Promise<void> {
    const config = await this.read()
    config.workspacePath = workspacePath
    await this.write(config)
  }

  async getLanguage(): Promise<AppLanguage> {
    return (await this.read()).language ?? 'zh-CN'
  }

  async setLanguage(language: AppLanguage): Promise<void> {
    const config = await this.read()
    config.language = language
    await this.write(config)
  }

  async getOnboardingStatus(): Promise<{ completed: boolean; version: number; isUpdate: boolean }> {
    const config = await this.read()
    const version = config.onboardingVersion ?? (config.onboardingCompleted ? 1 : 0)
    return { completed: version >= CURRENT_ONBOARDING_VERSION, version, isUpdate: version > 0 && version < CURRENT_ONBOARDING_VERSION }
  }

  async completeOnboarding(): Promise<{ completed: true; version: number; isUpdate: false }> {
    const config = await this.read()
    config.onboardingCompleted = true
    config.onboardingVersion = CURRENT_ONBOARDING_VERSION
    await this.write(config)
    return { completed: true, version: CURRENT_ONBOARDING_VERSION, isUpdate: false }
  }

  async getAppSettings(): Promise<AppSettingsPublic> {
    return { ...DEFAULT_APP, ...(await this.read()).app }
  }

  async saveAppSettings(input: SaveAppSettingsInput): Promise<AppSettingsPublic> {
    const config = await this.read()
    config.app = { ...input, captureShortcut: input.captureShortcut.trim() }
    await this.write(config)
    return this.getAppSettings()
  }

  async getAISettings(): Promise<AISettingsPublic> {
    const config = await this.read()
    return {
      configured: Boolean(config.ai.encryptedApiKey),
      baseUrl: config.ai.baseUrl,
      model: config.ai.model
    }
  }

  async saveAISettings(input: SaveAISettingsInput): Promise<AISettingsPublic> {
    const config = await this.read()
    config.ai.baseUrl = input.baseUrl.replace(/\/$/, '')
    config.ai.model = input.model

    if (input.apiKey?.trim()) {
      if (!safeStorage.isEncryptionAvailable()) {
        throw new Error('The operating system credential encryption service is unavailable.')
      }
      config.ai.encryptedApiKey = safeStorage.encryptString(input.apiKey.trim()).toString('base64')
    }

    await this.write(config)
    return this.getAISettings()
  }

  async getAICredentials(): Promise<{ apiKey: string; baseUrl: string; model: string }> {
    const config = await this.read()
    if (!config.ai.encryptedApiKey) {
      throw new Error('Configure an AI API key in Settings before asking a question.')
    }
    if (!safeStorage.isEncryptionAvailable()) {
      throw new Error('The operating system credential encryption service is unavailable.')
    }

    return {
      apiKey: safeStorage.decryptString(Buffer.from(config.ai.encryptedApiKey, 'base64')),
      baseUrl: config.ai.baseUrl,
      model: config.ai.model
    }
  }

  async getZoteroSettings(): Promise<ZoteroWebSettingsPublic> {
    const config = await this.read()
    return { configured: Boolean(config.zotero.userId && config.zotero.encryptedApiKey), userId: config.zotero.userId }
  }

  async getZoteroSyncPreference(attachmentKey: string): Promise<ZoteroSyncPreference> {
    const zotero = (await this.read()).zotero
    const options = zotero.syncItems?.[attachmentKey] ?? zotero.syncDefault
    return { configured: Boolean(options), options: options ?? { importAnnotations: true, exportKnowex: false } }
  }

  async saveZoteroSyncPreference(input: SaveZoteroSyncPreferenceInput): Promise<ZoteroSyncPreference> {
    const config = await this.read()
    if (input.scope === 'default') config.zotero.syncDefault = input.options
    else config.zotero.syncItems = { ...config.zotero.syncItems, [input.attachmentKey]: input.options }
    await this.write(config)
    return this.getZoteroSyncPreference(input.attachmentKey)
  }

  async saveZoteroSettings(input: SaveZoteroSettingsInput): Promise<ZoteroWebSettingsPublic> {
    const config = await this.read()
    config.zotero.userId = input.userId.trim()
    if (input.apiKey?.trim()) {
      if (!safeStorage.isEncryptionAvailable()) throw new Error('The operating system credential encryption service is unavailable.')
      config.zotero.encryptedApiKey = safeStorage.encryptString(input.apiKey.trim()).toString('base64')
    }
    await this.write(config)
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
    try {
      const raw = await readFile(this.configPath, 'utf8')
      const value = JSON.parse(raw) as Partial<AppConfig>
      return {
        workspacePath: value.workspacePath,
        language: value.language === 'en-US' ? 'en-US' : 'zh-CN',
        onboardingCompleted: Boolean(value.onboardingCompleted),
        onboardingVersion: typeof value.onboardingVersion === 'number' ? value.onboardingVersion : undefined,
        app: { ...DEFAULT_APP, ...value.app },
        ai: {
          ...DEFAULT_AI,
          ...value.ai
        },
        zotero: {
          userId: value.zotero?.userId ?? '',
          encryptedApiKey: value.zotero?.encryptedApiKey,
          syncDefault: value.zotero?.syncDefault,
          syncItems: value.zotero?.syncItems
        }
      }
    } catch (error) {
      if (isMissingFile(error)) {
        return { language: 'zh-CN', app: { ...DEFAULT_APP }, ai: { ...DEFAULT_AI }, zotero: { userId: '' } }
      }
      throw new Error('Knowex settings could not be read.', { cause: error })
    }
  }

  private async write(config: AppConfig): Promise<void> {
    await mkdir(dirname(this.configPath), { recursive: true })
    const temporaryPath = `${this.configPath}.tmp`
    await writeFile(temporaryPath, `${JSON.stringify(config, null, 2)}\n`, 'utf8')
    await rename(temporaryPath, this.configPath)
  }
}

function isMissingFile(error: unknown): boolean {
  return error instanceof Error && 'code' in error && error.code === 'ENOENT'
}
