/** Backend diagnostics assembler for Memory; all values are redacted summaries so future UI can display health without leaking facts or secrets. */
import { MEMORY_INDEX_SCHEMA_VERSION } from './memory-index-schema'
import type { MemoryActivityService } from './memory-activity-service'
import type { MemoryProtocolService } from './memory-protocol-service'
import type { MemorySettingsService } from './memory-settings-service'
import type { MemoryDiagnosticsReport } from '../../shared/domain/memory'

export class MemoryDiagnosticsService {
  constructor(
    private readonly memory: MemoryProtocolService,
    private readonly settings: MemorySettingsService,
    private readonly activity: MemoryActivityService,
    private readonly appVersion: string
  ) {}

  async report(): Promise<MemoryDiagnosticsReport> {
    const [status, settings, activitySummary, activity] = await Promise.all([
      this.memory.getStatus(),
      this.settings.getSettings(),
      this.activity.summary(),
      this.activity.list()
    ])
    const warningsByCode = new Map<string, { code: string; reasonCode: string; count: number }>()
    for (const item of activity) {
      const state = String(item.metadata.state ?? '')
      if (state !== 'blocked' && state !== 'dead') continue
      const key = `${state}:${item.reasonCode}`
      const existing = warningsByCode.get(key) ?? { code: state, reasonCode: item.reasonCode, count: 0 }
      existing.count += 1
      warningsByCode.set(key, existing)
    }
    return {
      status,
      settings: {
        enabled: settings.enabled,
        injectIntoAI: settings.injectIntoAI,
        backgroundExtraction: settings.backgroundExtraction,
        extractionConnectionSelected: Boolean(settings.extractionConnectionId),
        defaultTokenBudget: settings.defaultTokenBudget,
        maxTokenBudget: settings.maxTokenBudget
      },
      activitySummary,
      warnings: [...warningsByCode.values()],
      versions: { memorySchema: MEMORY_INDEX_SCHEMA_VERSION, app: this.appVersion },
      redacted: true
    }
  }
}
