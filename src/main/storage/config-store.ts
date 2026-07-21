import { app, safeStorage } from 'electron'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import type { AISettingsPublic, AppLanguage, ZoteroWebSettingsPublic } from '../../shared/domain/models'
import type { SaveAISettingsInput, SaveZoteroSettingsInput } from '../../shared/contracts/ipc'

interface AppConfig {
  workspacePath?: string
  language?: AppLanguage
  onboardingCompleted?: boolean
  ai: {
    baseUrl: string
    model: string
    encryptedApiKey?: string
  }
  zotero: {
    userId: string
    encryptedApiKey?: string
  }
}

const DEFAULT_AI = {
  baseUrl: 'https://api.openai.com/v1/responses',
  model: 'gpt-5.4-mini'
}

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

  async getOnboardingStatus(): Promise<{ completed: boolean }> {
    return { completed: Boolean((await this.read()).onboardingCompleted) }
  }

  async completeOnboarding(): Promise<{ completed: true }> {
    const config = await this.read()
    config.onboardingCompleted = true
    await this.write(config)
    return { completed: true }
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
        ai: {
          ...DEFAULT_AI,
          ...value.ai
        },
        zotero: { userId: value.zotero?.userId ?? '', encryptedApiKey: value.zotero?.encryptedApiKey }
      }
    } catch (error) {
      if (isMissingFile(error)) {
        return { language: 'zh-CN', ai: { ...DEFAULT_AI }, zotero: { userId: '' } }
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
