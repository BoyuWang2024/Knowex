/** Assembles optional AI Memory context from recalled facts; failures must degrade open so ordinary annotation chat still works. */
import type { MemoryUseTrace } from '../../shared/domain/memory'
import { MEMORY_LIMITS } from '../../shared/domain/memory'
import type { MemoryRecallService } from './memory-recall-service'
import type { MemorySettingsService } from './memory-settings-service'

export interface MemoryContextAssemblyInput {
  query: string
  tokenBudget?: number
}

export interface MemoryContextAssemblyResult {
  memoryText?: string
  trace: MemoryUseTrace
}

export class MemoryContextAssembler {
  constructor(
    private readonly settings: MemorySettingsService,
    private readonly recall: Pick<MemoryRecallService, 'recall'>
  ) {}

  async assemble(input: MemoryContextAssemblyInput): Promise<MemoryContextAssemblyResult> {
    try {
      const settings = await this.settings.getSettings()
      if (!settings.enabled || !settings.injectIntoAI) return notUsed()
      const tokenBudget = Math.min(
        settings.maxTokenBudget,
        Math.max(0, input.tokenBudget ?? settings.defaultTokenBudget ?? MEMORY_LIMITS.defaultMemoryTokenBudget)
      )
      const result = await this.recall.recall({ query: input.query, tokenBudget })
      if (!result.packedText.trim() || result.items.length === 0) return notUsed()
      return {
        memoryText: result.packedText,
        trace: {
          status: result.searchMode === 'markdown_fallback' ? 'degraded' : 'used',
          degradedReason: result.searchMode === 'markdown_fallback' ? 'derived_index_unavailable' : undefined,
          items: result.items.map((item) => ({
            factId: item.fact.id,
            label: item.marker,
            sourceId: item.fact.sourceId,
            documentId: item.fact.documentId
          }))
        }
      }
    } catch (error) {
      return {
        trace: {
          status: 'degraded',
          items: [],
          degradedReason: error instanceof Error ? error.message.slice(0, 200) : 'memory_context_failed'
        }
      }
    }
  }
}

function notUsed(): MemoryContextAssemblyResult {
  return { trace: { status: 'not_used', items: [] } }
}
