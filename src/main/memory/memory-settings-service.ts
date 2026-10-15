/** Main-process Memory settings facade; IPC callers can save only validated opt-in settings and never receive credentials. */
import { requiresMemoryExtractionConnection, type MemorySettings } from '../../shared/domain/memory'
import type { AISettingsPublic } from '../../shared/domain/models'
import type { MemoryChangePublisher } from './memory-change-events'

export interface MemorySettingsConfigStore {
  getMemorySettings(): Promise<MemorySettings>
  saveMemorySettings(input: MemorySettings): Promise<MemorySettings>
  getAISettings?(): Promise<Pick<AISettingsPublic, 'connections'>>
}

export class MemorySettingsService {
  constructor(private readonly config: MemorySettingsConfigStore, private readonly changes?: MemoryChangePublisher) {}

  async getSettings(): Promise<MemorySettings> {
    return await this.config.getMemorySettings()
  }

  async saveSettings(input: MemorySettings): Promise<MemorySettings> {
    await this.assertExtractionConnectionConfigured(input)
    const saved = await this.config.saveMemorySettings(input)
    this.changes?.publish('memory')
    return saved
  }

  async onConnectionDeleted(connectionId: string): Promise<MemorySettings> {
    const settings = await this.config.getMemorySettings()
    if (settings.extractionConnectionId !== connectionId) return settings
    const saved = await this.config.saveMemorySettings({
      ...settings,
      extractionConnectionId: undefined,
      backgroundExtraction: {
        ...settings.backgroundExtraction,
        paused: true
      }
    })
    this.changes?.publish('memory')
    return saved
  }

  private async assertExtractionConnectionConfigured(input: MemorySettings): Promise<void> {
    if (!requiresMemoryExtractionConnection(input)) return
    if (!input.extractionConnectionId) throw new Error('Automatic extraction requires a configured extraction connection.')
    const settings = await this.config.getAISettings?.()
    const connection = settings?.connections.find((item) => item.id === input.extractionConnectionId)
    if (!connection?.configured) throw new Error('Automatic extraction requires a configured extraction connection.')
  }
}
