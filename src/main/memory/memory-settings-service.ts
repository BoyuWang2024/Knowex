/** Memory settings facade publishes only durable commits. ConfigStore owns
 * connection validation and Memory/AI updates inside one file transaction. */
import type { MemorySettings } from '../../shared/domain/memory'
import type { MemoryChangePublisher } from './memory-change-events'

export interface MemorySettingsConfigStore {
  getMemorySettings(): Promise<MemorySettings>
  /** Validate runnable extraction against current connections and save atomically. */
  saveMemorySettings(input: MemorySettings): Promise<MemorySettings>
}

export class MemorySettingsService {
  constructor(private readonly config: MemorySettingsConfigStore, private readonly changes?: MemoryChangePublisher) {}

  async getSettings(): Promise<MemorySettings> {
    return await this.config.getMemorySettings()
  }

  async saveSettings(input: MemorySettings): Promise<MemorySettings> {
    const saved = await this.config.saveMemorySettings(input)
    this.changes?.publish('memory')
    return saved
  }
}
