/** Owns Exa-only encrypted configuration in userData/exa.json; it never uses the AI config. */
import { app, safeStorage } from 'electron'
import { createHash, randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import type { ExaConnectionTestPublic, ExaSettingsPublic } from '../../shared/domain/models'
import type { SaveExaSettingsInput } from '../../shared/contracts/ipc'
import { serializeFileOperation } from '../storage/file-operation-queue'

interface StoredExaSettings {
  version: 1
  encryptedApiKey?: string
  updatedAt?: string
  /** Additive private revision; old version-1 files derive a credential digest. */
  credentialRevision?: string
  lastTest?: ExaConnectionTestPublic
}

const EMPTY_SETTINGS: StoredExaSettings = { version: 1 }

export class ExaSettingsStore {
  private get settingsPath(): string {
    return join(app.getPath('userData'), 'exa.json')
  }

  async getPublicSettings(): Promise<ExaSettingsPublic> {
    return publicSettings(await this.read())
  }

  async save(input: SaveExaSettingsInput): Promise<ExaSettingsPublic> {
    const settings = await this.update(settings => {
      if (input.clearApiKey) delete settings.encryptedApiKey
      if (input.apiKey?.trim()) {
        if (!isStrongEncryptionAvailable()) {
          throw new Error('The operating system credential encryption service is unavailable.')
        }
        settings.encryptedApiKey = safeStorage.encryptString(input.apiKey.trim()).toString('base64')
      }
      settings.updatedAt = new Date().toISOString()
      settings.credentialRevision = randomUUID()
      // A credential change invalidates the meaning of a previous connection result.
      delete settings.lastTest
    })
    return publicSettings(settings)
  }

  /** Persists sanitized test metadata only; provider responses and API keys are never recorded. */
  async saveTestResult(result: ExaConnectionTestPublic, expectedRevision: string): Promise<ExaSettingsPublic> {
    const settings = await this.update(settings => {
      if (credentialRevision(settings) !== expectedRevision) throw new Error('Exa settings changed during the connection test. Test the saved key again. / 连接测试期间 Exa 设置已更改，请重新测试已保存的 Key。')
      settings.lastTest = { ...result }
    })
    return publicSettings(settings)
  }

  async getApiKey(): Promise<string> {
    return (await this.getCredential()).apiKey
  }

  /** Main-process-only snapshot. The opaque revision never exposes the key in
   * public DTOs and binds the eventual connection receipt to this exact save. */
  async getCredential(): Promise<{ apiKey: string; revision: string }> {
    const settings = await this.read()
    if (!settings.encryptedApiKey) throw new Error('Configure an Exa API key in Settings before searching.')
    if (!isStrongEncryptionAvailable()) {
      throw new Error('The operating system credential encryption service is unavailable.')
    }
    try {
      return { apiKey: safeStorage.decryptString(Buffer.from(settings.encryptedApiKey, 'base64')), revision: credentialRevision(settings) }
    } catch (error) {
      throw new Error('The saved Exa API key could not be decrypted. Enter it again in Settings.', { cause: error })
    }
  }

  private async read(): Promise<StoredExaSettings> {
    const path = this.settingsPath
    return serializeFileOperation(path, () => this.readUnlocked(path))
  }

  private async update(change: (settings: StoredExaSettings) => void): Promise<StoredExaSettings> {
    const path = this.settingsPath
    return serializeFileOperation(path, async () => {
      const settings = await this.readUnlocked(path)
      change(settings)
      await this.write(settings, path)
      return settings
    })
  }

  private async readUnlocked(path: string): Promise<StoredExaSettings> {
    try {
      const raw = JSON.parse(await readFile(path, 'utf8')) as Partial<StoredExaSettings>
      if (!raw || raw.version !== 1 || (raw.encryptedApiKey !== undefined && typeof raw.encryptedApiKey !== 'string')) throw new Error('Unsupported Exa settings format. The original file has been preserved. / Exa 设置格式不受支持，原文件已保留。')
      return {
        ...raw,
        version: 1,
        encryptedApiKey: raw.encryptedApiKey,
        credentialRevision: typeof raw.credentialRevision === 'string' ? raw.credentialRevision : undefined,
        updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : undefined,
        lastTest: isConnectionTest(raw.lastTest) ? raw.lastTest : undefined
      }
    } catch (error) {
      if (isMissingFile(error)) return { ...EMPTY_SETTINGS }
      throw error
    }
  }

  private async write(settings: StoredExaSettings, path: string): Promise<void> {
    await mkdir(dirname(path), { recursive: true })
    const temporaryPath = `${path}.tmp`
    await writeFile(temporaryPath, JSON.stringify(settings, null, 2), 'utf8')
    await rename(temporaryPath, path)
  }
}

function publicSettings(settings: StoredExaSettings): ExaSettingsPublic {
  return { configured: Boolean(settings.encryptedApiKey), updatedAt: settings.updatedAt, lastTest: settings.lastTest ? { ...settings.lastTest } : undefined }
}

function credentialRevision(settings: StoredExaSettings): string {
  return settings.credentialRevision ?? createHash('sha256').update(settings.encryptedApiKey ?? 'unconfigured').digest('hex')
}

function isConnectionTest(value: unknown): value is ExaConnectionTestPublic {
  if (!value || typeof value !== 'object') return false
  const test = value as Partial<ExaConnectionTestPublic>
  return typeof test.success === 'boolean' && typeof test.message === 'string' && typeof test.checkedAt === 'string'
}

function isStrongEncryptionAvailable(): boolean {
  if (!safeStorage.isEncryptionAvailable()) return false
  if (process.platform !== 'linux') return true
  const backend = (safeStorage as unknown as { getSelectedStorageBackend?: () => string }).getSelectedStorageBackend?.()
  return backend !== 'basic_text'
}

function isMissingFile(error: unknown): boolean {
  return error instanceof Error && 'code' in error && error.code === 'ENOENT'
}
