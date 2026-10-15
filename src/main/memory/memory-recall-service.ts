/** Recalls scoped Memory facts using the derived index or canonical Markdown.
 * Ranking and token packing may skip/reorder facts: citation identity must be
 * joined by source/fact ID, never by the original candidate array position. */
import type { MemoryFact, MemoryRecallInput, MemoryRecallResult } from '../../shared/domain/memory'
import type { MemoryIndexPort, MemoryIndexedSearchResult } from './memory-index'
import { buildLexicalTerms, scoreMemoryFact } from './memory-lexical'
import { rankMemoryCandidates } from './memory-ranking'
import { packMemoryContext, type PackableMemory } from './memory-token-packer'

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
    const allowedSourceIds = [scope.profileSourceId, scope.currentWorkspaceId].filter((id): id is string => Boolean(id))
    const sourceIds = input.sourceIds ? input.sourceIds.filter(id => allowedSourceIds.includes(id)) : allowedSourceIds
    const limit = Math.min(input.limit ?? 100, 100)
    if (!terms.length || !sourceIds.length) return packRecallResult([], input, 'keyword')
    try {
      const candidates = (await this.options.index.searchFacts?.(terms, { sourceIds, limit }) ?? [])
        .filter((candidate) => sourceIds.includes(candidate.fact.sourceId) && candidate.fact.state === 'active')
      const fresh = []
      for (const candidate of candidates) {
        if (await this.options.isFresh(candidate)) fresh.push(candidate)
      }
      if (fresh.length > 0 && fresh.length === candidates.length) {
        const ranked = rankMemoryCandidates(fresh.map((candidate, index) => ({ fact: candidate.fact, lexicalRank: index + 1 })), { sourceIds })
        return packRecallResult(ranked, input, 'keyword')
      }
    } catch {
      // An unavailable index cannot invalidate facts already committed to Markdown.
    }
    // Empty/deleted and stale indexes also need fallback; otherwise an external
    // edit or index reset silently makes valid canonical memories disappear.
    const fallback = (await this.options.markdownFallback(input))
      .filter((fact) => fact.state === 'active' && sourceIds.includes(fact.sourceId))
      .map((fact) => ({ fact, score: scoreMemoryFact(fact, terms) }))
      .filter((candidate) => candidate.score > 0)
      .sort((a, b) => b.score - a.score || a.fact.createdAt.localeCompare(b.fact.createdAt) || a.fact.id.localeCompare(b.fact.id))
      .slice(0, limit)
    const ranked = rankMemoryCandidates(fallback.map(({ fact }, index) => ({ fact, lexicalRank: index + 1 })), { sourceIds })
    return packRecallResult(ranked, input, 'markdown_fallback')
  }

  private async scope(): Promise<MemoryRecallScope> {
    return typeof this.options.scope === 'function' ? await this.options.scope() : this.options.scope
  }
}

function packRecallResult(candidates: PackableMemory[], input: MemoryRecallInput, searchMode: MemoryRecallResult['searchMode']): MemoryRecallResult {
  const packed = packMemoryContext(candidates, { tokenBudget: input.tokenBudget ?? 2000 })
  const byIdentity = new Map(candidates.map((candidate) => [`${candidate.fact.sourceId}:${candidate.fact.id}`, candidate]))
  return {
    searchMode,
    items: packed.items.map((item) => {
      const candidate = byIdentity.get(`${item.sourceId}:${item.factId}`)!
      return { fact: candidate.fact, marker: item.marker, score: candidate.score }
    }),
    packedText: packed.text,
    estimatedTokens: packed.estimatedTokens
  }
}
