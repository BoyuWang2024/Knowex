/** Memory Foundation module ported from the donor line; keep it independent from renderer, IPC, and AI wiring while Markdown remains canonical and PGLite remains derived. */
import type { MemoryFact, MemoryRecallInput, MemoryRecallResult } from '../../shared/domain/memory'
import type { MemoryIndexPort, MemoryIndexedSearchResult } from './memory-index'
import { buildLexicalTerms } from './memory-lexical'
import { rankMemoryCandidates } from './memory-ranking'
import { packMemoryContext } from './memory-token-packer'

export interface MemoryRecallScope {
  profileSourceId: string
  currentWorkspaceId?: string
  currentDocumentId?: string
}

export interface MemoryRecallServiceOptions {
  index: MemoryIndexPort
  scope: MemoryRecallScope | (() => Promise<MemoryRecallScope>)
  isFresh(candidate: MemoryIndexedSearchResult): Promise<boolean>
  markdownFallback(input: MemoryRecallInput): Promise<MemoryFact[]>
}

export class MemoryRecallService {
  constructor(private readonly options: MemoryRecallServiceOptions) {}

  async recall(input: MemoryRecallInput): Promise<MemoryRecallResult> {
    const terms = buildLexicalTerms(input.query)
    const scope = await this.scope()
    const sourceIds = input.sourceIds ?? [scope.profileSourceId, scope.currentWorkspaceId].filter(Boolean) as string[]
    try {
      const candidates = await this.options.index.searchFacts?.(terms, { sourceIds, limit: input.limit ?? 100 }) ?? []
      const fresh = []
      for (const candidate of candidates) {
        if (await this.options.isFresh(candidate)) fresh.push(candidate)
      }
      const ranked = rankMemoryCandidates(fresh.map((candidate, index) => ({ fact: candidate.fact, lexicalRank: index + 1 })), { sourceIds })
      const packed = packMemoryContext(ranked.map((item) => ({ fact: item.fact, score: item.score })), { tokenBudget: input.tokenBudget ?? 2000 })
      return {
        searchMode: 'keyword',
        items: packed.items.map((item, index) => ({ fact: ranked[index].fact, marker: item.marker, score: ranked[index].score })),
        packedText: packed.text,
        estimatedTokens: packed.estimatedTokens
      }
    } catch {
      const fallback = (await this.options.markdownFallback(input))
        .filter((fact) => fact.state === 'active')
        .filter((fact) => sourceIds.includes(fact.sourceId))
        .slice(0, Math.min(input.limit ?? 25, 100))
      const packed = packMemoryContext(fallback.map((fact) => ({ fact, score: 0.1 })), { tokenBudget: input.tokenBudget ?? 2000 })
      return {
        searchMode: 'markdown_fallback',
        items: packed.items.map((item, index) => ({ fact: fallback[index], marker: item.marker, score: 0.1 })),
        packedText: packed.text,
        estimatedTokens: packed.estimatedTokens
      }
    }
  }

  private async scope(): Promise<MemoryRecallScope> {
    return typeof this.options.scope === 'function' ? await this.options.scope() : this.options.scope
  }
}
